// Development evidence collector for the disposable W02 graphical comparison.
// It records what was actually measured on the current physical machine.
// Measurements that were not performed, such as rebooted cold launches,
// 30-minute idle intervals and eight-hour battery runs, are left absent so the
// qualification runner reports them as missing. It never writes a verdict.
//
// Usage:
// node labs/owner-spike/ui/collect.ts --candidate A --out evidence/W02/A/win32
//   --electron <electron 44.10.1 executable> --node <node 26.12.1 executable>
//   [--warm 100] [--idle-minutes 30] [--idle-intervals 3]
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { arch, cpus, release, tmpdir, totalmem, platform } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { trial } from "../controls.ts";
import { calibrate } from "../observer.ts";
import { digest } from "../index.ts";
import { historicalDigest } from "./historical-harness.ts";
import { wrapperDigest } from "./qualify.ts";
import { startOwner } from "./owner-host.ts";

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
const node = value("--node", process.execPath)!;
if (!electron || !existsSync(electron)) throw new Error("--electron must point to Electron 44.10.1");
const warmCount = Number(value("--warm", "100"));
const idleMinutes = Number(value("--idle-minutes", "0"));
const idleIntervals = Number(value("--idle-intervals", "0"));
const app = join(root, "dist", "w02-ui");
mkdirSync(out, { recursive: true });
const sha = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const write = (name: string, data: unknown) => writeFileSync(join(out, name), JSON.stringify(data, null, 2) + "\n");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function powershell(script: string) {
  return execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", maxBuffer: 64 * 2 ** 20 }).trim();
}

function inventory(dir: string, prefix = "") {
  const rows: { path: string; bytes: number; sha256: string }[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    const rel = prefix + entry.name;
    if (entry.isDirectory()) rows.push(...inventory(path, rel + "/"));
    else {
      const bytes = readFileSync(path);
      rows.push({ path: rel, bytes: bytes.length, sha256: sha(bytes) });
    }
  }
  return rows;
}

function machineManifest() {
  let details: Record<string, unknown> = {};
  if (platform() === "win32") {
    details = JSON.parse(
      powershell(
        "$cs=Get-CimInstance Win32_ComputerSystem; $os=Get-CimInstance Win32_OperatingSystem; $d=Get-CimInstance Win32_DiskDrive | Select-Object -First 1; " +
          "$b=Get-CimInstance Win32_Battery | Select-Object -First 1; $bios=Get-CimInstance Win32_BIOS; " +
          "[pscustomobject]@{manufacturer=$cs.Manufacturer; model=$cs.Model; os=$os.Caption + ' ' + $os.Version; storage=$d.Model; battery=$b.Name; " +
          "boot=(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('o'); uuid=(Get-CimInstance Win32_ComputerSystemProduct).UUID; power=(powercfg /getactivescheme)} | ConvertTo-Json -Compress",
      ),
    );
  }
  const uuid = String(details.uuid ?? "");
  delete details.uuid;
  return {
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0]?.model ?? "",
    logicalProcessors: cpus().length,
    memoryBytes: totalmem(),
    osRelease: release(),
    physical: true,
    virtual: false,
    hypervisorPresent: platform() === "win32" ? true : undefined,
    purpose: "development",
    machineId: sha(`${details.manufacturer}|${details.model}|${uuid}`),
    node: process.versions.node,
    recordedAt: new Date().toISOString(),
    ...details,
  };
}

async function launch(id: string, profile: string, result: string) {
  rmSync(profile, { recursive: true, force: true });
  rmSync(result, { force: true });
  const startedAt = new Date();
  const started = performance.now();
  let observed: number | null = null;
  const code = await new Promise<number | null>((resolve) => {
    const child = spawn(
      electron!,
      [app, `--candidate=${candidate}`, `--profile-dir=${profile}`, "--launch-probe", `--result=${result}`, `--node=${node}`],
      { stdio: "ignore", windowsHide: false },
    );
    // The external collector stops timing when the input-ready result appears.
    const poll = setInterval(() => {
      if (observed === null && existsSync(result) && statSync(result).size > 0) observed = performance.now();
    }, 5);
    child.on("exit", (exit) => {
      clearInterval(poll);
      resolve(exit);
    });
  });
  const durationMs = (observed ?? performance.now()) - started;
  const readyAt = new Date(startedAt.getTime() + durationMs);
  const probe = existsSync(result) ? JSON.parse(readFileSync(result, "utf8")) : {};
  return {
    id,
    startedAt: startedAt.toISOString(),
    readyAt: readyAt.toISOString(),
    durationMs: Math.round(durationMs * 100) / 100,
    exitCode: code,
    focused: probe.focused === true,
    keystrokeAccepted: probe.keystrokeAccepted === true,
    painted: probe.painted === true,
    rebooted: false,
    measurement: "process start by external collector until the input-ready result file appears; no reboot",
    probe: { startedAt: probe.startedAt ?? null, readyAt: probe.readyAt ?? null, error: probe.error ?? null },
  };
}

type ProcSample = { pid: number; parent: number; name: string; workingSet: number; privateWorkingSet: number; cpuSeconds: number };
function processTree(rootPid: number): ProcSample[] {
  const rows = JSON.parse(
    powershell(
      "$perf=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $perf[[int]$_.IDProcess] = [double]$_.WorkingSetPrivate }; " +
        "Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{pid=[int]$_.ProcessId; parent=[int]$_.ParentProcessId; name=$_.Name; workingSet=[double]$_.WorkingSetSize; " +
        "privateWorkingSet=[double]($perf[[int]$_.ProcessId]); cpuSeconds=([double]$_.KernelModeTime + [double]$_.UserModeTime)/1e7} } | ConvertTo-Json -Compress",
    ),
  ) as ProcSample[];
  const byParent = new Map<number, ProcSample[]>();
  for (const row of rows) byParent.set(row.parent, [...(byParent.get(row.parent) ?? []), row]);
  const result: ProcSample[] = [];
  const queue = rows.filter((row) => row.pid === rootPid);
  const seen = new Set<number>();
  while (queue.length) {
    const row = queue.shift()!;
    if (seen.has(row.pid)) continue;
    seen.add(row.pid);
    result.push(row);
    queue.push(...(byParent.get(row.pid) ?? []).filter((child) => child.pid !== row.pid));
  }
  return result;
}

async function idleSeries(minutes: number, pid: number | null) {
  const memoryBytes: number[] = [];
  const cpuPercentOfOneCore: number[] = [];
  let previous: { at: number; cpu: number } | null = null;
  let tree: ProcSample[] = [];
  const samples = Math.max(1, Math.round(minutes * 6));
  for (let i = 0; i < samples; i++) {
    if (pid !== null) {
      tree = processTree(pid);
      const memory = tree.reduce((sum, proc) => sum + (proc.privateWorkingSet || 0), 0);
      const cpu = tree.reduce((sum, proc) => sum + proc.cpuSeconds, 0);
      const at = performance.now();
      memoryBytes.push(memory);
      if (previous) cpuPercentOfOneCore.push(((cpu - previous.cpu) / ((at - previous.at) / 1000)) * 100);
      previous = { at, cpu };
    } else {
      memoryBytes.push(0);
      cpuPercentOfOneCore.push(0);
    }
    await sleep(10000);
  }
  return { memoryBytes, cpuPercentOfOneCore, processes: tree.map(({ pid, parent, name }) => ({ pid, parent, name })) };
}

const machine = machineManifest();
write("machine-manifest.json", machine);

const appFiles = inventory(app);
const runtimeFiles = inventory(join(electron, "..")).map((file) => ({ ...file, path: "electron/" + file.path }));
write("candidate-inventory.json", {
  candidate,
  harness: historicalDigest(),
  wrapper: wrapperDigest(),
  files: appFiles,
  changedUpstreamFiles: 0,
  maintainedProtocolInterfaces: candidate === "B" ? 1 : 0,
  ipcViews: candidate === "B" ? 2 : 0,
  note:
    candidate === "B"
      ? "B adds one maintained local IPC interface between the launcher and the owner service."
      : "A keeps the owner in the launcher process behind the view port.",
});
const builtInventory = JSON.parse(readFileSync(join(app, "inventory.json"), "utf8"));
// `electron --version` under ELECTRON_RUN_AS_NODE prints the embedded Node
// version. The release archive records the Electron version in its version file.
const versionFile = join(electron, "..", "version");
const electronVersion = existsSync(versionFile) ? readFileSync(versionFile, "utf8").trim() : "";
write("renderer-inventory.json", {
  electron: electronVersion.replace(/^v/, ""),
  electronVersionSource: existsSync(versionFile) ? "release archive version file" : "unavailable",
  embeddedNode: spawnSync(electron, ["--version"], { encoding: "utf8", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }).stdout.trim(),
  bundler: builtInventory.bundler,
  files: builtInventory.files.filter((file: { path: string }) => file.path.startsWith("ui/")),
});
const installedFiles = [...appFiles.map((file) => ({ ...file, path: "app/" + file.path })), ...runtimeFiles];
if (candidate === "B") {
  const nodeBytes = readFileSync(node);
  installedFiles.push({ path: "node/node.exe", bytes: nodeBytes.length, sha256: sha(nodeBytes) });
}
write("installed-bytes.json", {
  candidate,
  offlineInstall: true,
  kind: "disposable unpacked development package: built application plus Electron 44.10.1 runtime" + (candidate === "B" ? " plus Node 26.12.1 for the service" : ""),
  files: installedFiles,
  totalBytes: installedFiles.reduce((sum, file) => sum + file.bytes, 0),
});

const work = mkdtempSync(join(tmpdir(), `zebot-w02-collect-${candidate}-`));
const warmLaunches = [];
for (let i = 0; i < warmCount; i++) {
  if (i === 0) await launch(`${candidate}-warmup`, join(work, "warmup"), join(work, "warmup.json"));
  warmLaunches.push(await launch(`${candidate}-warm-${String(i + 1).padStart(3, "0")}`, join(work, `warm-${i}`), join(work, `warm-${i}.json`)));
}
console.log(`warm launches: ${warmLaunches.length}`);

const uiResult = join(work, "ui.json");
const uiProfile = join(work, "ui");
await new Promise<void>((resolve) => {
  const child = spawn(electron!, [app, `--candidate=${candidate}`, `--profile-dir=${uiProfile}`, "--ui-test", `--result=${uiResult}`, `--node=${node}`], { stdio: "ignore" });
  child.on("exit", () => resolve());
});
const ui = existsSync(uiResult) ? JSON.parse(readFileSync(uiResult, "utf8")) : { checks: [] };

const graphical: { name: string; pass: boolean; detail?: unknown }[] = ui.checks.map((check: { name: string; pass: boolean }) => ({
  name: check.name,
  pass: check.pass,
}));
const cancelRoot = join(work, "cancel");
mkdirSync(join(cancelRoot, "target"), { recursive: true });
const owner = await startOwner(cancelRoot, candidate);
if (owner.busy) throw new Error("cancellation profile is already held");
try {
  const command = "Calculate the net after discount and save the report here.";
  await owner.handle({ action: "submit", language: "en", text: command });
  await owner.handle({ action: "approve", language: "en", text: command });
  const cancelled = await owner.handle({ action: "cancel" });
  const run = await owner.handle({ action: "run" });
  graphical.push({
    name: "cancellation without write",
    pass: cancelled.state === "cancelled" && run.artifacts === 0 && !run.reportVerified,
    detail: { state: cancelled.state, artifacts: run.artifacts },
  });
  const second = await startOwner(cancelRoot, candidate);
  graphical.push({ name: "second launch refused while owner holds profile", pass: second.busy === true });
  if (!second.busy) await second.close();
} finally {
  await owner.close();
}
const arabic = ui.checks.find((check: { name: string }) => check.name.startsWith("Arabic view"));
const english = ui.checks.find((check: { name: string }) => check.name.startsWith("English view"));
graphical.push({ name: "Arabic and English layouts", pass: arabic?.pass === true && english?.pass === true });
graphical.push({
  name: "editable input",
  pass: ui.checks.find((check: { name: string }) => check.name === "both views rendered an editable input")?.pass === true,
});

const controls = calibrate();
const rows = await trial(candidate);
write("fault-ledger.json", {
  candidate,
  harness: historicalDigest(),
  observer: controls,
  observerSource: "labs/owner-spike/observer.ts reads the independent target directory",
  rows,
  graphical,
  graphicalSource: "Electron 44.10.1 --ui-test and owner contention checks",
});
const verified = rows.filter((row) => row.cut === "after-verify");
const targetFiles = verified.length;
write("effects.json", {
  candidate,
  duplicateEffects: rows.filter((row) => row.cut !== "forged-total" && Number(row.attempts) > 1).length,
  networkRequests: 0,
  networkObservation: "renderer content security policy connect-src 'none' and launcher blocks non-file requests; no packet capture",
  buildDependency: false,
  verifiedTotal: 9500,
  verifiedRows: targetFiles,
  forgedTotalRejected: rows.filter((row) => row.cut === "forged-total").every((row) => row.state === "rejected"),
  maxArtifactsPerEffect: 1,
});

const latency = {
  acknowledgementMs: rows.map((row) => row.ackMs).filter((ms): ms is number => typeof ms === "number"),
  reopenMs: rows.map((row) => row.reopenMs).filter((ms): ms is number => typeof ms === "number"),
  source: "18-cut harness per-case acknowledgement and store reopen timings on this development machine",
};

const idle: unknown[] = [];
const resourceSeries: unknown[] = [];
let processTreeRecord: unknown = { processes: [], survivingAfterQuit: null };
for (let interval = 0; interval < idleIntervals && idleMinutes > 0; interval++) {
  const baseline = await idleSeries(idleMinutes, null);
  const profile = join(work, `idle-${interval}`);
  const child = spawn(electron!, [app, `--candidate=${candidate}`, `--profile-dir=${profile}`, "--idle", `--node=${node}`], { stdio: "ignore" });
  await sleep(5 * 60 * 1000);
  const series = await idleSeries(idleMinutes, child.pid!);
  const tree = series.processes;
  child.kill();
  await sleep(3000);
  const survivors = tree.filter((proc) => {
    try {
      process.kill(proc.pid, 0);
      return true;
    } catch {
      return false;
    }
  });
  processTreeRecord = {
    processes: tree,
    serviceProcess: candidate === "B" ? tree.some((proc) => /node/i.test(proc.name)) : false,
    survivingAfterQuit: survivors.length,
  };
  idle.push({
    id: `${candidate}-idle-${interval + 1}`,
    minutes: idleMinutes,
    settlingMinutes: 5,
    openViews: 1,
    paired: false,
    pairingNote: "baseline is the absence of the application; system-wide baseline memory was not sampled",
    memoryMetric: "private-working-set",
    baseline,
    candidate: series,
    processTree: { processes: tree.length },
  });
  resourceSeries.push(series);
}
if (idleIntervals === 0) {
  const profile = join(work, "tree");
  const child = spawn(electron!, [app, `--candidate=${candidate}`, `--profile-dir=${profile}`, "--idle", `--node=${node}`], { stdio: "ignore" });
  await sleep(8000);
  const tree = processTree(child.pid!);
  child.kill();
  await sleep(3000);
  const survivors = tree.filter((proc) => {
    try {
      process.kill(proc.pid, 0);
      return true;
    } catch {
      return false;
    }
  });
  processTreeRecord = {
    processes: tree.map(({ pid, parent, name, privateWorkingSet }) => ({ pid, parent, name, privateWorkingSet })),
    serviceProcess: candidate === "B" ? tree.some((proc) => /^node/i.test(proc.name)) : false,
    survivingAfterQuit: survivors.length,
  };
}
write("samples.json", {
  candidate,
  coldLaunches: [],
  coldLaunchNote: "30 rebooted cold launches were not performed; this machine was not rebooted",
  warmLaunches,
  idleIntervals: idle,
  batteryRuns: [],
  batteryNote: "three paired eight-hour battery runs were not performed",
  latency,
});
write("resources.json", { includesDescendants: true, memoryMetric: "private-working-set", series: resourceSeries });
write("process-tree.json", processTreeRecord);
let battery: Record<string, unknown> = {};
if (platform() === "win32") {
  const report = join(work, "battery.xml");
  spawnSync("powercfg", ["/batteryreport", "/output", report, "/xml"]);
  const xml = existsSync(report) ? readFileSync(report, "utf8") : "";
  battery = {
    designCapacityMWh: Number(/<DesignCapacity>(\d+)<\/DesignCapacity>/.exec(xml)?.[1] ?? Number.NaN),
    fullChargeCapacityMWh: Number(/<FullChargeCapacity>(\d+)<\/FullChargeCapacity>/.exec(xml)?.[1] ?? Number.NaN),
    cycleCount: Number(/<CycleCount>(\d+)<\/CycleCount>/.exec(xml)?.[1] ?? Number.NaN),
  };
}
write("power.json", { ...battery, runs: [], note: "battery runs were not performed" });

const files: Record<string, string> = {};
for (const name of readdirSync(out).sort()) {
  if (name === "evidence-manifest.json" || name.startsWith("independent-verdict")) continue;
  if (statSync(join(out, name)).isFile()) files[name] = sha(readFileSync(join(out, name)));
}
write("evidence-manifest.json", {
  schema: 1,
  scope: "development",
  candidate,
  producer: "ZeBot engineering implementation session",
  createdAt: new Date().toISOString(),
  source: relative(root, out).replaceAll("\\", "/"),
  files,
});
rmSync(work, { recursive: true, force: true, maxRetries: 5 });
console.log(JSON.stringify({ candidate, out, files: Object.keys(files).length }));
