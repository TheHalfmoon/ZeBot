// Startup measurements for the disposable W02 graphical comparison, separated
// by launch category. The earlier warm-launch series in collect.ts created a
// fresh profile for every launch; those results are preserved unchanged.
//
// Categories:
// - first-installation: a fresh copy of the application package and a new profile.
// - first-profile: the installed package with a new profile.
// - returning-user: the installed package with a profile that was used before.
// - background-owner-reopen: a new view opened while the owner is already running
//   and all of its views are closed.
// - cold-system: a launch after a system reboot. Not run here, because rebooting
//   the personal machine requires explicit permission.
//
// Usage:
// node labs/owner-spike/ui/startup.ts --candidate A --out <directory>
//   --electron <electron 44.10.1> --node <node 26.12.1> [--count 100]
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cpus, loadavg, tmpdir, totalmem, platform } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const args = process.argv.slice(2);
const value = (flag: string, fallback?: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : fallback;
};
const candidate = value("--candidate") as "A" | "B";
if (candidate !== "A" && candidate !== "B") throw new Error("--candidate must be A or B");
const out = value("--out");
if (!out) throw new Error("--out is required");
const electron = value("--electron");
if (!electron || !existsSync(electron)) throw new Error("--electron must point to Electron 44.10.1");
const node = value("--node", process.execPath)!;
const count = Number(value("--count", "100"));
const app = join(root, "dist", "w02-ui");
mkdirSync(out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), `zebot-startup-${candidate}-`));

function cpuLoad() {
  if (platform() !== "win32") return loadavg()[0];
  const result = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average"], { encoding: "utf8" });
  return Number(result.stdout.trim());
}

type Sample = {
  id: string;
  category: string;
  durationMs: number;
  exitCode: number | null;
  focused: boolean;
  keystrokeAccepted: boolean;
  painted: boolean;
  stages?: Record<string, number>;
  error?: string;
};

async function launch(category: string, id: string, application: string, profile: string, mode = "--launch-probe"): Promise<Sample & { raw: any }> {
  const result = join(work, `${id}.json`);
  rmSync(result, { force: true });
  const started = performance.now();
  let observed: number | null = null;
  const exitCode = await new Promise<number | null>((resolve) => {
    const child = spawn(electron!, [application, `--candidate=${candidate}`, `--profile-dir=${profile}`, mode, `--result=${result}`, `--node=${node}`], { stdio: "ignore" });
    const poll = setInterval(() => {
      if (observed === null && existsSync(result) && statSync(result).size > 0) observed = performance.now();
    }, 5);
    child.on("exit", (code) => {
      clearInterval(poll);
      resolve(code);
    });
  });
  const raw = existsSync(result) ? JSON.parse(readFileSync(result, "utf8")) : {};
  return {
    id,
    category,
    durationMs: Math.round(((observed ?? performance.now()) - started) * 100) / 100,
    exitCode,
    focused: raw.focused === true,
    keystrokeAccepted: raw.keystrokeAccepted === true,
    painted: raw.painted === true,
    stages: raw.stages,
    error: raw.error,
    raw,
  };
}

function summary(samples: { durationMs: number }[]) {
  const values = samples.map((sample) => sample.durationMs).sort((a, b) => a - b);
  if (!values.length) return null;
  return {
    n: values.length,
    min: values[0],
    median: values[Math.floor(values.length / 2)],
    p95: values[Math.ceil(0.95 * values.length) - 1],
    max: values[values.length - 1],
  };
}

const conditions = {
  startedAt: new Date().toISOString(),
  cpu: cpus()[0]?.model,
  memoryBytes: totalmem(),
  cpuLoadPercentAtStart: cpuLoad(),
  unrelatedApplicationsTerminated: false,
  rebooted: false,
};

const categories: Record<string, Sample[]> = {};
const strip = ({ raw, ...sample }: Sample & { raw: any }) => sample;

// First installation: copy the package to a new location and use a new profile.
categories["first-installation"] = [];
for (let i = 0; i < Math.min(count, 10); i++) {
  const install = join(work, `install-${i}`);
  cpSync(app, install, { recursive: true });
  categories["first-installation"].push(strip(await launch("first-installation", `${candidate}-install-${i + 1}`, install, join(work, `install-profile-${i}`))));
}

categories["first-profile"] = [];
for (let i = 0; i < count; i++) {
  categories["first-profile"].push(strip(await launch("first-profile", `${candidate}-first-profile-${i + 1}`, app, join(work, `fresh-${i}`))));
}
console.log(`${candidate} first-profile done`);

const returning = join(work, "returning");
await launch("returning-user", `${candidate}-returning-prime`, app, returning);
categories["returning-user"] = [];
for (let i = 0; i < count; i++) {
  categories["returning-user"].push(strip(await launch("returning-user", `${candidate}-returning-${i + 1}`, app, returning)));
}
console.log(`${candidate} returning-user done`);

// Background owner reopening: the graphical test closes every window while the
// owner keeps running, then opens a new view and checks the committed state.
const reopen: { id: string; pass: boolean; checks: unknown }[] = [];
for (let i = 0; i < Math.min(count, 10); i++) {
  const result = join(work, `reopen-${i}.json`);
  const profile = join(work, `reopen-profile-${i}`);
  const exitCode = await new Promise<number | null>((resolve) => {
    const child = spawn(electron!, [app, `--candidate=${candidate}`, `--profile-dir=${profile}`, "--ui-test", `--result=${result}`, `--node=${node}`], { stdio: "ignore" });
    child.on("exit", (code) => resolve(code));
  });
  const checks = existsSync(result) ? (JSON.parse(readFileSync(result, "utf8")).checks as { name: string; pass: boolean }[]) : [];
  const relevant = checks.filter((check) => /owner survives closing every window|reattached view|reopened Arabic view/.test(check.name));
  reopen.push({ id: `${candidate}-reopen-${i + 1}`, pass: exitCode === 0 && relevant.length === 3 && relevant.every((check) => check.pass), checks: relevant });
}

const typing = [];
for (let i = 0; i < 5; i++) {
  const sample = await launch("typing", `${candidate}-typing-${i + 1}`, app, join(work, `typing-${i}`), "--typing-probe");
  typing.push({ id: sample.id, ...sample.raw.typing, firstKeystrokeLatencyMs: sample.raw.firstKeystrokeLatencyMs });
}

const stageNames = ["moduleEvaluated", "electronReady", "ownerReady", "windowCreated", "pageLoaded", "inputRendered", "focused", "inputReady"];
const stageSummary: Record<string, unknown> = {};
for (const name of stageNames) {
  const values = categories["returning-user"]!
    .map((sample) => sample.stages?.[name])
    .filter((value): value is number => typeof value === "number")
    .map((durationMs) => ({ durationMs }));
  stageSummary[name] = summary(values);
}

const report = {
  candidate,
  conditions: { ...conditions, finishedAt: new Date().toISOString(), cpuLoadPercentAtEnd: cpuLoad() },
  measurement: "external process start until the input-ready result file appears; readiness requires focus, an accepted native keystroke and first paint",
  categories,
  summary: Object.fromEntries(Object.entries(categories).map(([name, samples]) => [name, summary(samples)])),
  notReady: Object.fromEntries(
    Object.entries(categories).map(([name, samples]) => [name, samples.filter((sample) => !(sample.focused && sample.keystrokeAccepted && sample.painted) || sample.exitCode !== 0).length]),
  ),
  returningUserStagesMedianMs: stageSummary,
  backgroundOwnerReopen: reopen,
  typing,
  coldSystem: { performed: false, reason: "requires a system reboot, which needs explicit permission" },
};
writeFileSync(join(out, `startup-${candidate}.json`), JSON.stringify(report, null, 2) + "\n");
rmSync(work, { recursive: true, force: true, maxRetries: 5 });
console.log(JSON.stringify({ candidate, summary: report.summary, notReady: report.notReady, reopenPassed: reopen.filter((item) => item.pass).length }, null, 2));
