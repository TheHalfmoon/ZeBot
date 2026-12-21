// Builds the disposable W02 renderer and launcher with the pinned Vite alias
// @voidzero-dev/vite-plus-core 1.4.0. Dependencies are resolved from a separate
// directory supplied by ZEBOT_W02_RENDERER_DEPS so the frozen workspace lock
// and intake profile stay unchanged. Output goes to the ignored dist directory.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ui = fileURLToPath(new URL(".", import.meta.url));
const out = join(ui, "..", "..", "..", "dist", "w02-ui");
const deps = process.env.ZEBOT_W02_RENDERER_DEPS;
if (!deps || !existsSync(join(deps, "node_modules", "@voidzero-dev", "vite-plus-core", "package.json"))) {
  throw new Error("ZEBOT_W02_RENDERER_DEPS must point to the directory holding the pinned renderer dependencies");
}
const bundlerPackage = JSON.parse(
  readFileSync(join(deps, "node_modules", "@voidzero-dev", "vite-plus-core", "package.json"), "utf8"),
);
if (bundlerPackage.version !== "1.4.0") throw new Error("unexpected bundler version " + bundlerPackage.version);
for (const name of ["react", "react-dom"]) {
  const version = JSON.parse(readFileSync(join(deps, "node_modules", name, "package.json"), "utf8")).version;
  if (version !== "19.3.0") throw new Error(`unexpected ${name} version ${version}`);
}
const { build } = await import(
  pathToFileURL(join(deps, "node_modules", "@voidzero-dev", "vite-plus-core", "dist", "rolldown", "index.mjs")).href
);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "ui"), { recursive: true });

const moduleDirs = [join(deps, "node_modules"), join(ui, "..", "..", "..", "node_modules")];
const resolveFromDeps = {
  name: "zebot-pinned-deps",
  resolveId(source) {
    if (source.startsWith(".") || source.startsWith("/") || /^[a-z]:/i.test(source) || source.startsWith("node:")) return null;
    const parts = source.split("/");
    const pkg = source.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    const sub = source.slice(pkg.length);
    for (const dir of moduleDirs) {
      const base = join(dir, ...pkg.split("/"));
      if (!existsSync(join(base, "package.json"))) continue;
      if (sub) {
        const direct = join(base, sub);
        for (const candidate of [direct, direct + ".js", join(direct, "index.js")]) if (existsSync(candidate)) return candidate;
      }
      const manifest = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
      const entry = manifest.module ?? (typeof manifest.main === "string" ? manifest.main : "index.js");
      return join(base, entry);
    }
    return null;
  },
};

const common = {
  plugins: [resolveFromDeps],
  logLevel: "warn",
  transform: { define: { "process.env.NODE_ENV": '"production"' } },
};
// Minified output reduces the bytes parsed during startup. Source behavior is unchanged.
const minify = process.env.ZEBOT_W02_MINIFY !== "0";

await build({
  ...common,
  input: join(ui, "view.tsx"),
  platform: "browser",
  output: { file: join(out, "ui", "view.js"), format: "esm", minify },
});
await build({
  ...common,
  input: join(ui, "preload.ts"),
  platform: "node",
  external: ["electron"],
  output: { file: join(out, "ui", "preload.cjs"), format: "cjs", minify },
});
await build({
  ...common,
  input: join(ui, "main.ts"),
  platform: "node",
  external: ["electron", /^node:/],
  output: { file: join(out, "ui", "main.mjs"), format: "esm", minify },
});
// Keep one output module per source module. The existing guard only runs its
// command-line branch when it is the entry module, and a combined bundle would
// make that branch run inside the candidate B service.
await build({
  ...common,
  input: join(ui, "owner-host.ts"),
  platform: "node",
  external: [/^node:/],
  output: {
    dir: join(out, "service"),
    format: "esm",
    preserveModules: true,
    preserveModulesRoot: join(ui, "..", "..", ".."),
    entryFileNames: "[name].mjs",
    minify,
  },
});

for (const file of ["index.html", "view.css"]) cpSync(join(ui, file), join(out, "ui", file));
mkdirSync(join(out, "notices"), { recursive: true });
for (const [from, to] of [
  [join(ui, "notices", "OpenWorker-LICENSE.txt"), "OpenWorker-LICENSE.txt"],
  [join(deps, "node_modules", "react", "LICENSE"), "React-LICENSE.txt"],
  [join(deps, "node_modules", "react-dom", "LICENSE"), "React-DOM-LICENSE.txt"],
  [join(ui, "..", "notices", "Effect-LICENSE.txt"), "Effect-LICENSE.txt"],
  [join(ui, "..", "notices", "T3-Code-LICENSE.txt"), "T3-Code-LICENSE.txt"],
]) {
  if (existsSync(from)) cpSync(from, join(out, "notices", to));
}
writeFileSync(join(out, "package.json"), JSON.stringify({ name: "zebot-w02-ui", private: true, type: "module", main: "ui/main.mjs" }, null, 2));

function inventory(dir, prefix = "") {
  const rows = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    const rel = prefix + entry.name;
    if (entry.isDirectory()) rows.push(...inventory(path, rel + "/"));
    else if (rel !== "inventory.json") {
      const bytes = readFileSync(path);
      rows.push({ path: rel, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") });
    }
  }
  return rows;
}
const files = inventory(out);
writeFileSync(join(out, "inventory.json"), JSON.stringify({ bundler: "@voidzero-dev/vite-plus-core@1.4.0", files }, null, 2));
console.log(JSON.stringify({ output: resolve(out), files: files.length }));
