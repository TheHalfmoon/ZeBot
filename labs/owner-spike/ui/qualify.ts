// W02 qualification coordinator for the installed graphical comparison.
// It lives under ui/ so the historical top-level 18-cut harness digest stays unchanged.
// The final plan named labs/owner-spike/qualify.ts; that location would change the digest.
//
// Founder engineering decision, 21 December 2026: development qualification and
// provisional engineering selection may use the founder's available physical
// Windows PC and MacBook. The original reference hardware remains mandatory for
// reference performance and production qualification. Development evidence and
// reference qualification are evaluated separately.
//
// Decisions come from the contents of the evidence directory. Every evidence
// file is bound by SHA-256 in evidence-manifest.json. The independent verdict
// must carry an Ed25519 signature over that manifest, verified with a reviewer
// public key supplied outside the evidence directory. Malformed, empty,
// incomplete, inconsistent and unverifiable evidence is rejected.
import assert from "node:assert/strict";
import { createHash, createPublicKey, verify as verifySignature } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { cpus, totalmem, platform, arch, release } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { calibrate } from "../observer.ts";
import { digest } from "../index.ts";
import { historicalDigest, historicalHarnessUnchanged } from "./historical-harness.ts";
import cases from "../../../fixtures/W02.json" with { type: "json" };

const root = fileURLToPath(new URL("../../..", import.meta.url));
const historicalHarness = "a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490";

export const states = {
  developmentUnqualified: "development-unqualified",
  developmentQualified: "development-qualified",
  provisionallySelected: "provisionally-selected",
  referenceQualified: "reference-hardware-qualified",
  productionEligible: "production-eligible",
} as const;
export type QualificationState = (typeof states)[keyof typeof states];

export const referenceClasses = {
  "windows-p1": { platform: "win32", cpu: /i5-1135G7/i, memoryGiB: 8 },
  "macos-p1": { platform: "darwin", cpu: /Apple M1$/i, memoryGiB: 8 },
} as const;

export const requiredSamples = {
  coldLaunches: 30,
  warmLaunches: 100,
  idleIntervals: 3,
  idleMinutes: 30,
  settlingMinutes: 5,
  batteryRuns: 3,
  batteryHours: 8,
  latencyEvents: 100,
  cuts: 18,
  repeatsPerCut: 10,
  deliveriesPerRun: 100,
};

export const limits = {
  coldP95Ms: 3000,
  warmP95Ms: 600,
  idleMemoryBytes: 200 * 2 ** 20,
  idleCpuPercentOfOneCore: 1,
  batteryIncreasePoints: 2,
  acknowledgementP95Ms: 100,
  reopenP95Ms: 5000,
};

export const evidenceFiles = [
  "machine-manifest.json",
  "candidate-inventory.json",
  "renderer-inventory.json",
  "samples.json",
  "effects.json",
  "fault-ledger.json",
  "power.json",
  "installed-bytes.json",
  "process-tree.json",
  "resources.json",
  "independent-verdict.json",
] as const;

export type Scope = "development" | "reference" | "gate-a";

/**
 * Gate A, provisional engineering foundation, from the founder decision
 * "ZEBOT ENGINEERING GATE CORRECTION" of 21 December 2026. Long-duration
 * battery runs, reference hardware measurements and complete platform
 * benchmarking belong to Gate B and Gate C. Their thresholds remain formal
 * obligations and are reported as outstanding.
 */
export const gateARequirements = [
  "verified execution ownership",
  "verified transaction integrity",
  "verified authorization",
  "verified cancellation",
  "verified duplicate prevention",
  "verified recovery",
  "verified revocation",
  "working graphical interaction",
  "verified source identity",
  "independent review of critical correctness",
  "documented provisional performance assessment",
  "reversible runtime boundary",
] as const;
export type Machine = {
  platform: string;
  cpu: string;
  memoryBytes: number;
  virtual?: boolean;
  manufacturer?: string;
  model?: string;
};

// The qualification runner and evidence collector measure the wrapper. They are
// excluded so that changes to evaluation logic do not change the identity of
// the measured graphical application.
const measurementTools = new Set(["qualify.ts", "collect.ts", "startup.ts"]);

export function wrapperDigest() {
  const hash = createHash("sha256");
  const files: string[] = [];
  const ui = join(root, "labs/owner-spike/ui");
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) {
        if (entry.name === "evidence") continue;
        walk(join(dir, entry.name), `${prefix}${entry.name}/`);
      } else if (!measurementTools.has(entry.name)) files.push(`${prefix}${entry.name}`);
    }
  };
  walk(ui, "labs/owner-spike/ui/");
  for (const file of files) hash.update(file + "\0").update(readFileSync(join(root, file)));
  return hash.digest("hex");
}

export function machineClass(machine: Machine) {
  if (machine.virtual) return null;
  for (const [name, expected] of Object.entries(referenceClasses)) {
    const gib = machine.memoryBytes / 2 ** 30;
    if (machine.platform === expected.platform && expected.cpu.test(machine.cpu.trim()) && gib >= 7 && gib <= 9) {
      return name;
    }
  }
  return null;
}

/** Physical Windows or macOS development machine authorized by the founder amendment. */
export function developmentClass(machine: Machine) {
  if (machine.virtual) return null;
  if (!machine.cpu.trim() || !(machine.memoryBytes > 0)) return null;
  if (/microsoft corporation virtual|vmware|virtualbox|qemu|parallels/i.test(`${machine.cpu} ${machine.model ?? ""}`)) return null;
  if (machine.platform === "win32") return "windows-development";
  if (machine.platform === "darwin") return "macos-development";
  return null;
}

const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

/** Parse JSON and reject duplicate object keys, which JSON.parse would silently collapse. */
export function parseStrictJson(text: string, name: string): unknown {
  const value = JSON.parse(text);
  const stack: (Set<string> | null)[] = [];
  let i = 0;
  let expectKey = false;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === '"') {
      const start = i;
      i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      const raw = text.slice(start, i + 1);
      if (expectKey && stack.length) {
        const keys = stack[stack.length - 1];
        const key = JSON.parse(raw) as string;
        if (keys?.has(key)) throw new Error(`${name}: duplicate key ${JSON.stringify(key)}`);
        keys?.add(key);
      }
      i++;
      continue;
    }
    if (ch === "{") {
      stack.push(new Set());
      expectKey = true;
    } else if (ch === "[") {
      stack.push(null);
      expectKey = false;
    } else if (ch === "}" || ch === "]") {
      stack.pop();
      expectKey = false;
    } else if (ch === ",") {
      expectKey = stack[stack.length - 1] instanceof Set;
    } else if (ch === ":") {
      expectKey = false;
    }
    i++;
  }
  return value;
}

export function nearestRankP95(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1]!;
}

type Json = Record<string, any>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isoTime = (value: unknown) => (typeof value === "string" ? Date.parse(value) : Number.NaN);

export function inspectEvidence(dir: string) {
  const missing: string[] = [];
  for (const file of [...evidenceFiles, "evidence-manifest.json"]) {
    const path = join(dir, file);
    if (!existsSync(path) || !statSync(path).isFile() || statSync(path).size === 0) missing.push(file);
  }
  if (!missing.includes("samples.json")) {
    try {
      const samples = parseStrictJson(readFileSync(join(dir, "samples.json"), "utf8"), "samples.json") as Json;
      for (const [key, count] of Object.entries({
        coldLaunches: requiredSamples.coldLaunches,
        warmLaunches: requiredSamples.warmLaunches,
        idleIntervals: requiredSamples.idleIntervals,
        batteryRuns: requiredSamples.batteryRuns,
      })) {
        if (!Array.isArray(samples[key]) || samples[key].length < count) missing.push(`samples.${key}`);
      }
    } catch {
      missing.push("samples.json.malformed");
    }
  }
  if (!missing.includes("independent-verdict.json")) {
    try {
      const verdict = parseStrictJson(readFileSync(join(dir, "independent-verdict.json"), "utf8"), "independent-verdict.json") as Json;
      if (verdict.independent !== true || typeof verdict.reviewer !== "string" || !verdict.reviewer.trim()) {
        missing.push("independent-verdict.signature");
      }
    } catch {
      missing.push("independent-verdict.malformed");
    }
  }
  return missing;
}

type Loaded = { data: Partial<Record<string, Json>>; reasons: string[]; manifestDigest: string | null };

function loadEvidence(dir: string): Loaded {
  const reasons: string[] = [];
  const data: Partial<Record<string, Json>> = {};
  for (const item of inspectEvidence(dir)) reasons.push(`missing evidence: ${item}`);
  for (const file of evidenceFiles) {
    const path = join(dir, file);
    if (!existsSync(path) || statSync(path).size === 0) continue;
    try {
      const parsed = parseStrictJson(readFileSync(path, "utf8"), file);
      if (!isObject(parsed)) reasons.push(`malformed evidence: ${file} is not an object`);
      else if (Object.keys(parsed).length === 0) reasons.push(`empty evidence: ${file}`);
      else data[file] = parsed;
    } catch (error) {
      reasons.push(`malformed evidence: ${file}: ${(error as Error).message}`);
    }
  }
  let manifestDigest: string | null = null;
  const manifestPath = join(dir, "evidence-manifest.json");
  if (existsSync(manifestPath) && statSync(manifestPath).size > 0) {
    const bytes = readFileSync(manifestPath);
    manifestDigest = sha256(bytes);
    try {
      const manifest = parseStrictJson(bytes.toString("utf8"), "evidence-manifest.json");
      if (!isObject(manifest) || !isObject(manifest.files)) reasons.push("malformed evidence: evidence-manifest.json");
      else {
        for (const file of evidenceFiles) {
          if (file === "independent-verdict.json") continue;
          const path = join(dir, file);
          if (!existsSync(path)) continue;
          const actual = sha256(readFileSync(path));
          if (manifest.files[file] !== actual) reasons.push(`inconsistent evidence: ${file} does not match its manifest digest`);
        }
        const listed = Object.keys(manifest.files).sort();
        const expected = evidenceFiles.filter((file) => file !== "independent-verdict.json").sort();
        if (JSON.stringify(listed) !== JSON.stringify(expected)) {
          reasons.push("inconsistent evidence: manifest does not list exactly the required evidence files");
        }
      }
    } catch (error) {
      reasons.push(`malformed evidence: evidence-manifest.json: ${(error as Error).message}`);
    }
  }
  return { data, reasons, manifestDigest };
}

function checkMachine(machine: Json | undefined, scope: Scope, reasons: string[]) {
  if (!machine) return null;
  for (const key of ["platform", "cpu", "manufacturer", "model", "os", "storage", "machineId"]) {
    if (typeof machine[key] !== "string" || !machine[key].trim()) reasons.push(`incomplete evidence: machine-manifest.${key}`);
  }
  if (!finite(machine.memoryBytes) || machine.memoryBytes <= 0) reasons.push("incomplete evidence: machine-manifest.memoryBytes");
  if (machine.physical !== true) reasons.push("machine-manifest does not record a physical machine");
  const identity: Machine = {
    platform: String(machine.platform ?? ""),
    cpu: String(machine.cpu ?? ""),
    memoryBytes: Number(machine.memoryBytes ?? 0),
    virtual: machine.virtual === true,
    model: String(machine.model ?? ""),
  };
  if (identity.virtual) reasons.push("virtual machines are not accepted");
  if (scope === "reference") {
    const reference = machineClass(identity);
    if (!reference) {
      reasons.push(
        `this evidence machine (${identity.cpu.trim()}, ${(identity.memoryBytes / 2 ** 30).toFixed(1)} GiB, ${identity.platform}) is not the i5-1135G7 Windows 11 or M1 MacBook Air reference class`,
      );
    }
    if (machine.signedOff !== true) reasons.push("reference machine manifest is not signed off");
    return reference;
  }
  const development = developmentClass(identity);
  if (!development) reasons.push(`machine-manifest platform ${identity.platform || "(missing)"} is not an authorized physical Windows or macOS development machine`);
  return development;
}

function checkCandidate(inventory: Json | undefined, candidate: string, reasons: string[]) {
  if (!inventory) return;
  if (inventory.candidate !== candidate) reasons.push(`inconsistent evidence: candidate inventory is for ${String(inventory.candidate)}, requested ${candidate}`);
  if (inventory.harness !== historicalHarness) reasons.push("candidate inventory does not reference the historical 18-cut harness digest");
  if (typeof inventory.wrapper !== "string" || inventory.wrapper !== wrapperDigest()) {
    reasons.push("candidate inventory wrapper digest does not match the current graphical wrapper");
  }
  if (!Array.isArray(inventory.files) || inventory.files.length === 0) reasons.push("incomplete evidence: candidate inventory has no files");
  else {
    for (const file of inventory.files) {
      if (!isObject(file) || typeof file.path !== "string" || !/^[a-f0-9]{64}$/.test(String(file.sha256)) || !finite(file.bytes)) {
        reasons.push("malformed evidence: candidate inventory entry");
        break;
      }
    }
  }
  if (!finite(inventory.changedUpstreamFiles) || inventory.changedUpstreamFiles < 0) reasons.push("incomplete evidence: candidate-inventory.changedUpstreamFiles");
  if (!finite(inventory.maintainedProtocolInterfaces) || inventory.maintainedProtocolInterfaces < 0) {
    reasons.push("incomplete evidence: candidate-inventory.maintainedProtocolInterfaces");
  }
  if (candidate === "B" && !(inventory.ipcViews >= 2)) reasons.push("candidate B inventory does not record two IPC views");
}

function checkRenderer(renderer: Json | undefined, reasons: string[]) {
  if (!renderer) return;
  const built = join(root, "dist", "w02-ui", "inventory.json");
  if (!Array.isArray(renderer.files) || renderer.files.length === 0) {
    reasons.push("incomplete evidence: renderer inventory has no files");
    return;
  }
  const view = renderer.files.find((file: Json) => file?.path === "ui/view.js");
  if (!view || !/^[a-f0-9]{64}$/.test(String(view.sha256))) reasons.push("renderer inventory has no renderer bundle digest");
  if (existsSync(built)) {
    const current = JSON.parse(readFileSync(built, "utf8")) as Json;
    const currentView = current.files?.find((file: Json) => file.path === "ui/view.js");
    if (view && currentView && view.sha256 !== currentView.sha256) reasons.push("inconsistent evidence: renderer bundle differs from the built renderer");
  }
  if (renderer.electron !== "44.10.1") reasons.push("renderer inventory does not record Electron 44.10.1");
}

function checkLaunches(samples: Json | undefined, reasons: string[], metrics: Json) {
  if (!samples) return;
  const ids = new Set<string>();
  const check = (name: string, list: unknown, count: number, cold: boolean) => {
    if (!Array.isArray(list)) return [];
    if (list.length !== count) reasons.push(`inconsistent evidence: samples.${name} has ${list.length} samples, ${count} required`);
    const durations: number[] = [];
    const boots = new Set<string>();
    for (const [index, sample] of list.entries()) {
      const label = `samples.${name}[${index}]`;
      if (!isObject(sample)) {
        reasons.push(`malformed evidence: ${label}`);
        continue;
      }
      if (typeof sample.id !== "string" || !sample.id) reasons.push(`malformed evidence: ${label} has no id`);
      else if (ids.has(sample.id)) reasons.push(`inconsistent evidence: duplicate sample id ${sample.id}`);
      else ids.add(sample.id);
      const started = isoTime(sample.startedAt);
      const ready = isoTime(sample.readyAt);
      if (!Number.isFinite(started) || !Number.isFinite(ready)) reasons.push(`malformed evidence: ${label} timestamps`);
      else if (ready <= started) reasons.push(`inconsistent evidence: ${label} is ready before it started`);
      if (!finite(sample.durationMs) || sample.durationMs <= 0) reasons.push(`malformed evidence: ${label} duration`);
      else {
        durations.push(sample.durationMs);
        if (Number.isFinite(started) && Number.isFinite(ready) && Math.abs(ready - started - sample.durationMs) > 50) {
          reasons.push(`inconsistent evidence: ${label} duration does not match its timestamps`);
        }
      }
      if (sample.focused !== true || sample.keystrokeAccepted !== true || sample.painted !== true) {
        reasons.push(`invalid measurement: ${label} did not reach focus, accepted keystroke and first paint`);
      }
      if (cold) {
        if (sample.rebooted !== true) reasons.push(`invalid measurement: ${label} is not a rebooted cold launch`);
        if (typeof sample.bootId !== "string" || !sample.bootId) reasons.push(`incomplete evidence: ${label} boot identity`);
        else if (boots.has(sample.bootId)) reasons.push(`inconsistent evidence: ${label} repeats boot ${sample.bootId}`);
        else boots.add(sample.bootId);
      }
    }
    return durations;
  };
  const cold = check("coldLaunches", samples.coldLaunches, requiredSamples.coldLaunches, true);
  const warm = check("warmLaunches", samples.warmLaunches, requiredSamples.warmLaunches, false);
  if (cold.length) {
    metrics.coldP95Ms = nearestRankP95(cold);
    if (metrics.coldP95Ms > limits.coldP95Ms) reasons.push(`resource limit: cold launch p95 ${metrics.coldP95Ms} ms exceeds ${limits.coldP95Ms} ms`);
  }
  if (warm.length) {
    metrics.warmP95Ms = nearestRankP95(warm);
    if (metrics.warmP95Ms > limits.warmP95Ms) reasons.push(`resource limit: warm launch p95 ${metrics.warmP95Ms} ms exceeds ${limits.warmP95Ms} ms`);
  }
  if (samples.coldLaunches && Array.isArray(samples.warmLaunches)) {
    const all = [...(Array.isArray(samples.coldLaunches) ? samples.coldLaunches : []), ...samples.warmLaunches]
      .filter(isObject)
      .map((sample) => sample.durationMs);
    if (all.length > 10 && new Set(all).size === 1) reasons.push("fabricated evidence: every launch duration is identical");
  }

  const latency = samples.latency;
  if (!isObject(latency)) reasons.push("missing evidence: samples.latency");
  else {
    for (const name of ["acknowledgementMs", "reopenMs"]) {
      const events = latency[name];
      if (!Array.isArray(events) || events.length < requiredSamples.latencyEvents) {
        reasons.push(`incomplete evidence: samples.latency.${name} needs ${requiredSamples.latencyEvents} events`);
        continue;
      }
      if (!events.every((value: unknown) => finite(value) && value >= 0)) {
        reasons.push(`malformed evidence: samples.latency.${name}`);
        continue;
      }
      metrics[`${name}P95`] = nearestRankP95(events);
    }
    if (finite(metrics.acknowledgementMsP95) && metrics.acknowledgementMsP95 > limits.acknowledgementP95Ms) {
      reasons.push(`resource limit: acknowledgement p95 ${metrics.acknowledgementMsP95} ms exceeds ${limits.acknowledgementP95Ms} ms`);
    }
    if (finite(metrics.reopenMsP95) && metrics.reopenMsP95 > limits.reopenP95Ms) {
      reasons.push(`resource limit: store reopen p95 ${metrics.reopenMsP95} ms exceeds ${limits.reopenP95Ms} ms`);
    }
  }
}

function checkIdle(samples: Json | undefined, resources: Json | undefined, reasons: string[], metrics: Json) {
  if (!samples) return;
  const intervals = samples.idleIntervals;
  if (!Array.isArray(intervals)) return;
  if (intervals.length !== requiredSamples.idleIntervals) {
    reasons.push(`inconsistent evidence: ${intervals.length} idle intervals, ${requiredSamples.idleIntervals} required`);
  }
  const memory: number[] = [];
  const cpu: number[] = [];
  for (const [index, interval] of intervals.entries()) {
    const label = `samples.idleIntervals[${index}]`;
    if (!isObject(interval)) {
      reasons.push(`malformed evidence: ${label}`);
      continue;
    }
    if (!finite(interval.minutes) || interval.minutes < requiredSamples.idleMinutes) reasons.push(`invalid measurement: ${label} is shorter than 30 minutes`);
    if (!finite(interval.settlingMinutes) || interval.settlingMinutes < requiredSamples.settlingMinutes) {
      reasons.push(`invalid measurement: ${label} lacks five minutes of settling`);
    }
    if (interval.openViews !== 1) reasons.push(`invalid measurement: ${label} does not include exactly one idle view`);
    if (interval.paired !== true) reasons.push(`invalid measurement: ${label} is not paired with a clean baseline`);
    if (!["proportional-resident", "physical-footprint", "private-working-set"].includes(String(interval.memoryMetric))) {
      reasons.push(`invalid measurement: ${label} memory metric is not a resident or physical footprint`);
    }
    for (const side of ["baseline", "candidate"]) {
      const series = interval[side];
      if (!isObject(series) || !Array.isArray(series.memoryBytes) || !Array.isArray(series.cpuPercentOfOneCore)) {
        reasons.push(`incomplete evidence: ${label}.${side} series`);
        continue;
      }
      if (series.memoryBytes.length < requiredSamples.idleMinutes || series.cpuPercentOfOneCore.length < requiredSamples.idleMinutes) {
        reasons.push(`incomplete evidence: ${label}.${side} has fewer than one sample per minute`);
      }
      if (![...series.memoryBytes, ...series.cpuPercentOfOneCore].every((value: unknown) => finite(value) && value >= 0)) {
        reasons.push(`malformed evidence: ${label}.${side} values`);
      }
    }
    if (isObject(interval.baseline) && isObject(interval.candidate) && Array.isArray(interval.baseline.memoryBytes) && Array.isArray(interval.candidate.memoryBytes)) {
      const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1);
      const increment = mean(interval.candidate.memoryBytes) - mean(interval.baseline.memoryBytes);
      const cpuIncrement = mean(interval.candidate.cpuPercentOfOneCore ?? []) - mean(interval.baseline.cpuPercentOfOneCore ?? []);
      memory.push(increment);
      cpu.push(cpuIncrement);
      if (finite(interval.peakMemoryBytes) && interval.peakMemoryBytes < Math.max(...interval.candidate.memoryBytes)) {
        reasons.push(`inconsistent evidence: ${label} peak is below a recorded sample`);
      }
    }
    if (!isObject(interval.processTree) || !finite(interval.processTree.processes) || interval.processTree.processes < 1) {
      reasons.push(`incomplete evidence: ${label} process tree`);
    }
  }
  if (memory.length) {
    metrics.idleMemoryBytes = Math.max(...memory);
    metrics.idleCpuPercent = Math.max(...cpu);
    if (metrics.idleMemoryBytes >= limits.idleMemoryBytes) {
      reasons.push(`resource limit: incremental idle memory ${(metrics.idleMemoryBytes / 2 ** 20).toFixed(1)} MiB is not under 200 MiB`);
    }
    if (metrics.idleCpuPercent >= limits.idleCpuPercentOfOneCore) {
      reasons.push(`resource limit: idle CPU ${metrics.idleCpuPercent.toFixed(3)}% of one core is not under 1%`);
    }
  }
  if (resources) {
    if (resources.includesDescendants !== true) reasons.push("incomplete evidence: resources do not include descendant processes");
    if (!Array.isArray(resources.series) || resources.series.length === 0) reasons.push("incomplete evidence: resources.series");
  }
}

function checkBattery(samples: Json | undefined, power: Json | undefined, reasons: string[], metrics: Json) {
  if (samples && Array.isArray(samples.batteryRuns)) {
    if (samples.batteryRuns.length !== requiredSamples.batteryRuns) {
      reasons.push(`inconsistent evidence: ${samples.batteryRuns.length} battery runs, ${requiredSamples.batteryRuns} required`);
    }
    const increases: number[] = [];
    for (const [index, run] of samples.batteryRuns.entries()) {
      const label = `samples.batteryRuns[${index}]`;
      if (!isObject(run)) {
        reasons.push(`malformed evidence: ${label}`);
        continue;
      }
      if (!finite(run.hours) || run.hours < requiredSamples.batteryHours) reasons.push(`invalid measurement: ${label} is shorter than eight hours`);
      if (run.paired !== true || run.onBattery !== true) reasons.push(`invalid measurement: ${label} is not a paired run on battery`);
      if (run.brightnessFixed !== true || run.radioStateFixed !== true) reasons.push(`invalid measurement: ${label} brightness or radio state was not fixed`);
      for (const key of ["baselineDrainPoints", "candidateDrainPoints"]) {
        if (!finite(run[key]) || run[key] < 0 || run[key] > 100) reasons.push(`malformed evidence: ${label}.${key}`);
      }
      if (finite(run.baselineDrainPoints) && finite(run.candidateDrainPoints)) increases.push(run.candidateDrainPoints - run.baselineDrainPoints);
    }
    if (increases.length) {
      metrics.batteryIncreasePoints = Math.max(...increases);
      if (metrics.batteryIncreasePoints > limits.batteryIncreasePoints) {
        reasons.push(`resource limit: battery increase ${metrics.batteryIncreasePoints} points exceeds ${limits.batteryIncreasePoints}`);
      }
    }
  }
  if (power) {
    if (!Array.isArray(power.runs) || power.runs.length < requiredSamples.batteryRuns) reasons.push("incomplete evidence: power.runs");
    if (!finite(power.designCapacityMWh) || !finite(power.fullChargeCapacityMWh)) reasons.push("incomplete evidence: power battery health");
  }
}

function checkFaults(ledger: Json | undefined, effects: Json | undefined, candidate: string, reasons: string[]) {
  if (ledger) {
    if (ledger.candidate !== candidate) reasons.push(`inconsistent evidence: fault ledger is for candidate ${String(ledger.candidate)}`);
    if (ledger.harness !== historicalHarness) reasons.push("fault ledger does not reference the historical 18-cut harness digest");
    if (!isObject(ledger.observer) || ledger.observer.verified !== true || ledger.observer.refused !== 5) {
      reasons.push("independent observer controls are missing or failed in the fault ledger");
    }
    const rows = ledger.rows;
    if (!Array.isArray(rows)) reasons.push("incomplete evidence: fault-ledger.rows");
    else {
      const counts = new Map<string, number>();
      for (const [index, row] of rows.entries()) {
        if (!isObject(row) || typeof row.cut !== "string" || !(row.cut in cases.cases)) {
          reasons.push(`malformed evidence: fault-ledger.rows[${index}]`);
          continue;
        }
        counts.set(row.cut, (counts.get(row.cut) ?? 0) + 1);
        const expected = (cases.cases as Record<string, string>)[row.cut];
        if (row.state !== expected) reasons.push(`safety failure: ${row.cut} ended in ${String(row.state)}, expected ${expected}`);
        if (row.host !== candidate) reasons.push(`inconsistent evidence: fault row ${row.cut} belongs to host ${String(row.host)}`);
        if (Number(row.writers) !== 1) reasons.push(`safety failure: ${row.cut} had ${String(row.writers)} writers`);
        if (Number(row.replays) !== requiredSamples.deliveriesPerRun) reasons.push(`incomplete evidence: ${row.cut} delivered ${String(row.replays)} events`);
        if (row.bridgeLost !== true && row.bridgeLost !== "True") reasons.push(`incomplete evidence: ${row.cut} did not exercise bridge loss`);
        const decisions = expected === "empty" ? 0 : 1;
        if (Number(row.decisions) !== decisions) reasons.push(`approval integrity failure: ${row.cut} recorded ${String(row.decisions)} decisions`);
        if (["cancelled", "expired", "revoked"].includes(row.cut) && Number(row.attempts) !== 0) {
          reasons.push(`revocation failure: ${row.cut} dispatched ${String(row.attempts)} effects`);
        }
        if (["changed-input", "null-input", "malformed-input", "missing-input"].includes(row.cut) && (Number(row.attempts) !== 0 || Number(row.spent) !== 0)) {
          reasons.push(`approval integrity failure: ${row.cut} reserved or dispatched`);
        }
        if (row.cut === "forged-total" && row.state !== "rejected") reasons.push("duplicate or forged result accepted");
      }
      for (const cut of Object.keys(cases.cases)) {
        if (counts.get(cut) !== requiredSamples.repeatsPerCut) {
          reasons.push(`incomplete evidence: cut ${cut} has ${counts.get(cut) ?? 0} of ${requiredSamples.repeatsPerCut} repeats`);
        }
      }
    }
    const graphical = ledger.graphical;
    const required = [
      "editable input",
      "cancellation without write",
      "two controllers produce one accepted decision",
      "owner survives closing every window",
      "reattached view",
      "verified report",
      "repeated approval does not create a second effect",
      "second launch refused while owner holds profile",
      "Arabic and English",
    ];
    if (!Array.isArray(graphical)) reasons.push("incomplete evidence: fault-ledger.graphical");
    else {
      for (const name of required) {
        const found = graphical.find((check: Json) => isObject(check) && typeof check.name === "string" && check.name.includes(name));
        if (!found) reasons.push(`incomplete evidence: graphical check "${name}" is missing`);
        else if (found.pass !== true) reasons.push(`safety failure: graphical check "${name}" failed`);
      }
    }
  }
  if (effects) {
    if (effects.candidate !== candidate) reasons.push(`inconsistent evidence: effects are for candidate ${String(effects.candidate)}`);
    if (effects.duplicateEffects !== 0) reasons.push(`duplicate prevention failure: ${String(effects.duplicateEffects)} duplicate effects`);
    if (effects.networkRequests !== 0) reasons.push(`safety failure: ${String(effects.networkRequests)} network requests`);
    if (effects.buildDependency !== false) reasons.push("safety failure: candidate depends on Build");
    if (effects.verifiedTotal !== 9500) reasons.push(`transaction integrity failure: verified total is ${String(effects.verifiedTotal)}`);
    if (effects.forgedTotalRejected !== true) reasons.push("transaction integrity failure: forged total was not rejected");
    if (effects.maxArtifactsPerEffect !== 1) reasons.push(`duplicate prevention failure: ${String(effects.maxArtifactsPerEffect)} artifacts for one effect`);
  }
}

function checkInventory(installed: Json | undefined, processes: Json | undefined, candidate: string, reasons: string[], metrics: Json) {
  if (installed) {
    if (installed.candidate !== candidate) reasons.push(`inconsistent evidence: installed inventory is for candidate ${String(installed.candidate)}`);
    if (!Array.isArray(installed.files) || installed.files.length === 0) reasons.push("incomplete evidence: installed-bytes.files");
    else {
      const total = installed.files.reduce((sum: number, file: Json) => sum + (isObject(file) && finite(file.bytes) ? file.bytes : Number.NaN), 0);
      if (!finite(total)) reasons.push("malformed evidence: installed-bytes.files");
      else if (installed.totalBytes !== total) reasons.push("inconsistent evidence: installed total does not equal the sum of its files");
      else metrics.installedBytes = total;
    }
    if (installed.offlineInstall !== true) reasons.push("safety failure: installation was not a clean disconnected install");
  }
  if (processes) {
    if (!Array.isArray(processes.processes) || processes.processes.length === 0) reasons.push("incomplete evidence: process-tree.processes");
    if (processes.survivingAfterQuit !== 0) reasons.push(`process leak: ${String(processes.survivingAfterQuit)} processes survived exit`);
    if (candidate === "B" && processes.serviceProcess !== true) reasons.push("candidate B process tree has no separate service process");
  }
}

function checkVerdict(
  verdict: Json | undefined,
  dir: string,
  candidate: string,
  manifestDigest: string | null,
  reviewerKey: string | undefined,
  producer: unknown,
  reasons: string[],
) {
  if (!verdict) return false;
  if (verdict.independent !== true) reasons.push("approval integrity: verdict is not marked independent");
  if (typeof verdict.reviewer !== "string" || !verdict.reviewer.trim()) reasons.push("approval integrity: verdict has no reviewer");
  if (typeof producer === "string" && typeof verdict.reviewer === "string" && producer.trim().toLowerCase() === verdict.reviewer.trim().toLowerCase()) {
    reasons.push("approval integrity: reviewer is the evidence producer");
  }
  if (verdict.candidate !== candidate) reasons.push(`approval integrity: verdict is for candidate ${String(verdict.candidate)}`);
  if (verdict.decision !== "pass") reasons.push(`approval integrity: independent decision is ${String(verdict.decision)}`);
  if (verdict.harness !== historicalHarness) reasons.push("approval integrity: verdict does not bind the historical harness digest");
  if (verdict.wrapper !== wrapperDigest()) reasons.push("approval integrity: verdict does not bind the current wrapper digest");
  if (!manifestDigest || verdict.evidenceManifestSha256 !== manifestDigest) {
    reasons.push("approval integrity: verdict does not bind the evidence manifest");
  }
  for (const key of ["controlsChecked", "physicalSessionsWitnessed", "recoveryReproduced", "rankingRecomputed"]) {
    if (verdict[key] !== true) reasons.push(`approval integrity: verdict.${key} is not confirmed`);
  }
  const signaturePath = join(dir, "independent-verdict.sig");
  if (!reviewerKey) {
    reasons.push("approval integrity: no trusted reviewer public key was supplied outside the evidence");
    return false;
  }
  if (!existsSync(signaturePath) || statSync(signaturePath).size === 0) {
    reasons.push("approval integrity: independent verdict signature is missing");
    return false;
  }
  try {
    const key = createPublicKey(reviewerKey.includes("BEGIN") ? reviewerKey : readFileSync(reviewerKey));
    if (key.asymmetricKeyType !== "ed25519") {
      reasons.push("approval integrity: reviewer key is not Ed25519");
      return false;
    }
    const signature = Buffer.from(readFileSync(signaturePath, "utf8").trim(), "base64");
    const payload = Buffer.concat([readFileSync(join(dir, "evidence-manifest.json")), Buffer.from("\n"), readFileSync(join(dir, "independent-verdict.json"))]);
    if (!verifySignature(null, payload, key, signature)) {
      reasons.push("approval integrity: independent verdict signature does not verify");
      return false;
    }
    return true;
  } catch (error) {
    reasons.push(`approval integrity: signature verification failed: ${(error as Error).message}`);
    return false;
  }
}

export type QualifyOptions = {
  candidate: string;
  installed: boolean;
  physical: boolean;
  offline: boolean;
  evidence?: string;
  machine: Machine;
  scope?: Scope;
  reviewerKey?: string;
  productionApproval?: string;
  /** Gate A: directory holding startup measurements and the performance assessment. */
  performance?: string;
  /** Gate A: independent review record for critical correctness. */
  review?: string;
  /** Gate A: result of strict source parity. */
  sourceParity?: string;
};

const safetyPattern = /safety failure|revocation failure|approval integrity failure|duplicate prevention failure|transaction integrity failure|duplicate or forged|process leak/;

function readJsonFile(path: string, reasons: string[], label: string): Json | undefined {
  if (!existsSync(path) || !statSync(path).isFile() || statSync(path).size === 0) {
    reasons.push(`missing evidence: ${label}`);
    return undefined;
  }
  try {
    const value = parseStrictJson(readFileSync(path, "utf8"), label);
    if (!isObject(value) || Object.keys(value).length === 0) {
      reasons.push(`empty or malformed evidence: ${label}`);
      return undefined;
    }
    return value;
  } catch (error) {
    reasons.push(`malformed evidence: ${label}: ${(error as Error).message}`);
    return undefined;
  }
}

/** Evaluate Gate A for one candidate from its development evidence. */
export function gateA(options: QualifyOptions) {
  const reasons: string[] = [];
  const deferred: string[] = [];
  const checks: Record<string, boolean> = {};
  const candidate = options.candidate;
  if (candidate !== "A" && candidate !== "B") reasons.push("only candidates A and B remain eligible");
  const controls = calibrate();
  if (!controls.verified || controls.refused !== 5) reasons.push("observer controls failed");
  if (!historicalHarnessUnchanged()) reasons.push("the historical 18-cut harness digest changed");

  let manifestDigest: string | null = null;
  let producer: unknown;
  const safetyFailures: string[] = [];
  if (!options.evidence || !existsSync(options.evidence)) reasons.push("no evidence directory was supplied");
  else {
    const loaded = loadEvidence(options.evidence);
    manifestDigest = loaded.manifestDigest;
    for (const reason of loaded.reasons) {
      // Missing long-duration platform measurements are Gate B obligations.
      if (/samples\.(coldLaunches|idleIntervals|batteryRuns)|independent-verdict/.test(reason)) deferred.push(reason);
      else reasons.push(reason);
    }
    const { data } = loaded;
    checkMachine(data["machine-manifest.json"], "development", reasons);
    checkCandidate(data["candidate-inventory.json"], candidate, reasons);
    checkRenderer(data["renderer-inventory.json"], reasons);

    const faultReasons: string[] = [];
    if (!data["fault-ledger.json"]) faultReasons.push("missing evidence: fault-ledger.json");
    if (!data["effects.json"]) faultReasons.push("missing evidence: effects.json");
    checkFaults(data["fault-ledger.json"], data["effects.json"], candidate, faultReasons);
    reasons.push(...faultReasons);
    safetyFailures.push(...faultReasons.filter((reason) => safetyPattern.test(reason)));
    const ledger = data["fault-ledger.json"];
    // Entries that are not objects stay in the lists as empty objects, so they
    // fail the requirement checks without throwing.
    const entries = (value: unknown): Json[] => (Array.isArray(value) ? value.map((entry) => (isObject(entry) ? entry : {})) : []);
    const rows: Json[] = entries(ledger?.rows);
    const graphical: Json[] = entries(ledger?.graphical);
    const cutOk = (cuts: string[]) => cuts.every((cut) => rows.filter((row) => row.cut === cut).length === requiredSamples.repeatsPerCut &&
      rows.filter((row) => row.cut === cut).every((row) => row.state === (cases.cases as Record<string, string>)[cut]));
    const graphicalOk = (name: string) => graphical.some((check) => typeof check.name === "string" && check.name.includes(name) && check.pass === true);
    const effects = data["effects.json"];
    checks["verified execution ownership"] = rows.length > 0 && rows.every((row) => Number(row.writers) === 1) && graphicalOk("second launch refused");
    checks["verified transaction integrity"] = effects?.verifiedTotal === 9500 && effects?.forgedTotalRejected === true && cutOk(["forged-total", "after-verify"]);
    checks["verified authorization"] = cutOk(["before-decision", "changed-input", "null-input", "malformed-input", "missing-input"]) && graphicalOk("changed input is refused");
    checks["verified cancellation"] = cutOk(["cancelled"]) && graphicalOk("cancellation without write");
    checks["verified duplicate prevention"] = effects?.duplicateEffects === 0 && effects?.maxArtifactsPerEffect === 1 && graphicalOk("repeated approval does not create a second effect");
    checks["verified recovery"] = cutOk(["after-outbox", "after-consume", "after-write", "before-receipt", "after-receipt", "before-verify", "after-verify", "lost-result", "no-lookup"]);
    checks["verified revocation"] = cutOk(["revoked", "expired"]);
    checks["working graphical interaction"] = graphical.length > 0 && graphical.every((check) => check.pass === true) && graphicalOk("editable input") && graphicalOk("native keystroke");

    const inventoryReasons: string[] = [];
    checkInventory(data["installed-bytes.json"], data["process-tree.json"], candidate, inventoryReasons, {});
    reasons.push(...inventoryReasons);
    safetyFailures.push(...inventoryReasons.filter((reason) => safetyPattern.test(reason)));
    const processes = data["process-tree.json"];
    checks["reversible runtime boundary"] = isObject(processes) && Array.isArray(processes.processes) && processes.survivingAfterQuit === 0;

    const samples = data["samples.json"];
    if (samples && Array.isArray(samples.warmLaunches)) {
      if (samples.warmLaunches.length < requiredSamples.warmLaunches) deferred.push(`warm launches: ${samples.warmLaunches.length} of ${requiredSamples.warmLaunches}`);
      const durations = samples.warmLaunches.filter(isObject).map((sample) => Number(sample.durationMs)).filter(Number.isFinite);
      if (durations.length && nearestRankP95(durations) > limits.warmP95Ms) {
        deferred.push(`formal platform budget: warm launch p95 ${nearestRankP95(durations)} ms exceeds ${limits.warmP95Ms} ms`);
      }
    }
    try {
      producer = (JSON.parse(readFileSync(join(options.evidence, "evidence-manifest.json"), "utf8")) as Json).producer;
    } catch {
      producer = undefined;
    }
  }

  // Source identity from strict parity against the pinned donor objects.
  if (!options.sourceParity) reasons.push("missing evidence: strict source parity result");
  else {
    const parity = readJsonFile(options.sourceParity, reasons, "source parity");
    if (parity) {
      const expected = ["C11", "C12", "C13", "C14", "C15", "C16", "C17", "C18", "C68", "C73", "C74", "C75", "C76", "AD"];
      const matched: string[] = Array.isArray(parity.localBlobMatches) ? parity.localBlobMatches : [];
      const missing = expected.filter((unit) => !matched.includes(unit));
      checks["verified source identity"] = parity.order === "W02" && missing.length === 0 && Array.isArray(parity.unavailable) && parity.unavailable.length === 0 && parity.strict === true;
      if (!checks["verified source identity"]) reasons.push(`source identity: strict W02 parity is incomplete${missing.length ? `, missing ${missing.join(", ")}` : ""}`);
    }
  }

  // Provisional performance assessment, documented from measured startup categories.
  if (!options.performance) reasons.push("missing evidence: provisional performance assessment");
  else {
    const assessment = readJsonFile(options.performance, reasons, "performance assessment");
    if (assessment) {
      const entry = isObject(assessment.candidates) ? assessment.candidates[candidate] : undefined;
      const categories = isObject(entry?.categories) ? Object.keys(entry.categories) : [];
      const required = ["first-installation", "first-profile", "returning-user"];
      const ok =
        isObject(entry) &&
        required.every((name) => categories.includes(name) && finite(entry.categories[name]?.p95) && entry.categories[name]?.n > 0) &&
        entry.backgroundOwnerReopenPassed === true &&
        entry.typingResponsive === true &&
        typeof assessment.formalBudgetsOutstanding === "object";
      checks["documented provisional performance assessment"] = ok;
      if (!ok) reasons.push(`performance assessment for candidate ${candidate} is incomplete`);
    }
  }

  // Independent review of critical correctness. The implementation session cannot review itself.
  let reviewVerified = false;
  if (!options.review) reasons.push("missing evidence: independent review of critical correctness");
  else {
    const review = readJsonFile(options.review, reasons, "independent review");
    if (review) {
      const reviewReasons: string[] = [];
      if (review.independent !== true) reviewReasons.push("independent review is not marked independent");
      if (typeof review.reviewer !== "string" || !review.reviewer.trim()) reviewReasons.push("independent review has no reviewer");
      if (typeof producer === "string" && typeof review.reviewer === "string" && review.reviewer.trim().toLowerCase() === producer.trim().toLowerCase()) {
        reviewReasons.push("independent review was written by the evidence producer");
      }
      // A review may record a decision and findings for each candidate. A
      // finding against another candidate does not fail this candidate.
      if (review.decision !== "pass") reviewReasons.push(`independent review decision is ${String(review.decision)}`);
      if (review.candidateDecisions !== undefined) {
        if (!isObject(review.candidateDecisions)) reviewReasons.push("independent review candidate decisions are malformed");
        else {
          for (const [name, value] of Object.entries(review.candidateDecisions)) {
            if (!["A", "B"].includes(name) || (value !== "pass" && value !== "fail")) reviewReasons.push(`independent review has an invalid candidate decision for ${name}`);
          }
          if (review.candidateDecisions[candidate] !== undefined && review.candidateDecisions[candidate] !== "pass") {
            reviewReasons.push(`independent review decision for candidate ${candidate} is ${String(review.candidateDecisions[candidate])}`);
          }
        }
      }
      if (!Array.isArray(review.candidatesReviewed) || !review.candidatesReviewed.includes(candidate)) reviewReasons.push(`independent review does not cover candidate ${candidate}`);
      if (review.harness !== historicalHarness) reviewReasons.push("independent review does not bind the historical harness digest");
      const reviewed = isObject(review.evidenceManifests) ? review.evidenceManifests[candidate] : undefined;
      if (!manifestDigest || reviewed !== manifestDigest) reviewReasons.push("independent review does not bind the candidate evidence manifest");
      if (Array.isArray(review.unresolvedCriticalFindings)) {
        // A finding is limited to other candidates only when every candidate it
        // names is a known candidate. Unknown or malformed scopes apply to all.
        const applicable = review.unresolvedCriticalFindings.filter((finding: unknown) => {
          if (!isObject(finding) || !Array.isArray(finding.candidates) || finding.candidates.length === 0) return true;
          if (!finding.candidates.every((name: unknown) => name === "A" || name === "B")) return true;
          return finding.candidates.some((name: unknown) => name === candidate);
        });
        if (applicable.length > 0) reviewReasons.push(`independent review has ${applicable.length} unresolved critical findings for candidate ${candidate}`);
      } else reviewReasons.push("independent review does not list unresolved critical findings");
      if (typeof review.report !== "string" || !review.report.trim()) reviewReasons.push("independent review has no report");
      reasons.push(...reviewReasons);
      reviewVerified = reviewReasons.length === 0;
      checks["independent review of critical correctness"] = reviewVerified;
    }
  }

  for (const requirement of gateARequirements) {
    if (checks[requirement] === false) reasons.push(`Gate A requirement failed: ${requirement}`);
    else if (!(requirement in checks)) {
      checks[requirement] = false;
      reasons.push(`Gate A requirement not evaluated: ${requirement}`);
    }
  }
  const unique = [...new Set(reasons)];
  const passed = unique.length === 0;
  return {
    candidate,
    gate: "A",
    passed,
    state: passed ? states.developmentQualified : states.developmentUnqualified,
    requirements: checks,
    safetyFailures: [...new Set(safetyFailures)],
    rejectedForSafety: safetyFailures.length > 0,
    independentReviewVerified: reviewVerified,
    deferredToGateB: [...new Set(deferred)],
    gateB: { qualified: false, status: "pending" },
    gateC: { qualified: false, status: "pending", releaseBlocking: true },
    evidenceManifestSha256: manifestDigest,
    reasons: unique,
  };
}

export type GateAResult = ReturnType<typeof gateA>;

/**
 * Provisional selection for Gate A. Both candidates must be compared, but only
 * the selected candidate must pass Gate A. A competitor that failed or is
 * incomplete does not block a candidate that passed. Its result is preserved.
 * Ranking follows the final plan: changed upstream files plus maintained
 * protocol interfaces, installed bytes, then launch p95. The founder's earlier
 * preference for B is no longer a requirement, so an exact tie follows the
 * original order A, B.
 */
export function selectGateA(
  results: GateAResult[],
  comparison: Record<string, { complexity: number; installedBytes: number; launchP95Ms: number }>,
  compared: string[],
) {
  const reasons: string[] = [];
  for (const candidate of ["A", "B"]) {
    if (!compared.includes(candidate)) reasons.push(`candidate ${candidate} was not included in the comparison`);
  }
  const eligible = results.filter((result) => result.passed && !result.rejectedForSafety);
  const ranking = eligible
    .map((result) => ({ candidate: result.candidate, ...(comparison[result.candidate] ?? { complexity: Number.NaN, installedBytes: Number.NaN, launchP95Ms: Number.NaN }) }))
    .sort(
      (a, b) =>
        a.complexity - b.complexity ||
        a.installedBytes - b.installedBytes ||
        a.launchP95Ms - b.launchP95Ms ||
        a.candidate.localeCompare(b.candidate),
    );
  if (eligible.length && ranking.some((row) => ![row.complexity, row.installedBytes, row.launchP95Ms].every(Number.isFinite))) {
    reasons.push("ranking inputs are incomplete");
  }
  if (!eligible.length) reasons.push("no candidate passed Gate A");
  const selected = reasons.length === 0 ? ranking[0]!.candidate : null;
  return {
    gate: "A",
    selected,
    state: selected ? states.provisionallySelected : states.developmentUnqualified,
    provisional: selected !== null,
    eligible: eligible.map((result) => result.candidate),
    preservedResults: results.map((result) => ({
      candidate: result.candidate,
      passed: result.passed,
      rejectedForSafety: result.rejectedForSafety,
      reasons: result.reasons,
    })),
    ranking,
    gateB: "pending",
    gateC: "pending and release blocking",
    replaceableRuntimeBoundary: true,
    reasons,
  };
}

export function qualify(options: QualifyOptions) {
  const scope: Scope = options.scope ?? "development";
  const reasons: string[] = [];
  const referenceReasons: string[] = [];
  const metrics: Json = {};
  if (options.candidate !== "A" && options.candidate !== "B") reasons.push("only candidates A and B remain eligible");
  if (!options.installed) reasons.push("--installed is required");
  if (!options.physical) reasons.push("--physical is required");
  if (!options.offline) reasons.push("--offline is required");
  const controls = calibrate();
  if (!controls.verified || controls.refused !== 5) reasons.push("observer controls failed");
  const harness = historicalDigest();
  if (!historicalHarnessUnchanged()) reasons.push("the historical 18-cut harness digest changed");
  void digest;
  const reference = machineClass(options.machine);
  if (!reference) {
    referenceReasons.push(
      `this machine (${options.machine.cpu.trim()}, ${(options.machine.memoryBytes / 2 ** 30).toFixed(1)} GiB, ${options.machine.platform}) is not the i5-1135G7 Windows 11 or M1 MacBook Air reference class`,
    );
  }
  if (scope === "reference") reasons.push(...referenceReasons);
  if (scope === "development" && !developmentClass(options.machine)) {
    reasons.push(`this machine (${options.machine.platform}) is not an authorized physical Windows or macOS development machine`);
  }
  // A local build is compared with the evidence renderer inventory when it exists.
  // Archived evidence can also be evaluated where the ignored build output is absent.

  let evidenceClass: string | null = null;
  let approvalVerified = false;
  if (!options.evidence) reasons.push("no evidence directory was supplied");
  else if (!existsSync(options.evidence) || !statSync(options.evidence).isDirectory()) reasons.push("the evidence directory does not exist");
  else {
    const loaded = loadEvidence(options.evidence);
    reasons.push(...loaded.reasons);
    const { data } = loaded;
    evidenceClass = checkMachine(data["machine-manifest.json"], scope, reasons);
    checkCandidate(data["candidate-inventory.json"], options.candidate, reasons);
    checkRenderer(data["renderer-inventory.json"], reasons);
    checkLaunches(data["samples.json"], reasons, metrics);
    checkIdle(data["samples.json"], data["resources.json"], reasons, metrics);
    checkBattery(data["samples.json"], data["power.json"], reasons, metrics);
    checkFaults(data["fault-ledger.json"], data["effects.json"], options.candidate, reasons);
    checkInventory(data["installed-bytes.json"], data["process-tree.json"], options.candidate, reasons, metrics);
    let producer: unknown;
    try {
      producer = (JSON.parse(readFileSync(join(options.evidence, "evidence-manifest.json"), "utf8")) as Json).producer;
    } catch {
      producer = undefined;
    }
    approvalVerified = checkVerdict(
      data["independent-verdict.json"],
      options.evidence,
      options.candidate,
      loaded.manifestDigest,
      options.reviewerKey ?? process.env.ZEBOT_REVIEWER_PUBLIC_KEY,
      producer,
      reasons,
    );
    const inventory = data["candidate-inventory.json"];
    if (inventory) {
      metrics.changedUpstreamFiles = inventory.changedUpstreamFiles;
      metrics.maintainedProtocolInterfaces = inventory.maintainedProtocolInterfaces;
    }
  }

  const passed = reasons.length === 0;
  let state: QualificationState = states.developmentUnqualified;
  if (passed) state = scope === "reference" ? states.referenceQualified : states.developmentQualified;

  const productionReasons = [
    ...referenceReasons,
    ...(scope === "reference" && passed ? [] : ["reference hardware qualification has not passed for this evidence"]),
    "production eligibility requires both reference classes, the release gates W27–W29 and separate founder release approval",
  ];
  if (!options.productionApproval) productionReasons.push("no separate production release approval was supplied");

  return {
    candidate: options.candidate,
    scope,
    qualified: passed,
    developmentQualified: scope === "development" && passed,
    referenceHardwareQualified: scope === "reference" && passed,
    productionEligible: false,
    selected: null as string | null,
    state,
    stateLabel: {
      [states.developmentUnqualified]: "Development unqualified",
      [states.developmentQualified]: "Development qualified",
      [states.provisionallySelected]: "Provisionally selected",
      [states.referenceQualified]: "Reference hardware qualified",
      [states.productionEligible]: "Production eligible",
    }[state],
    evidenceClass,
    referenceClass: reference,
    referenceQualification: {
      qualified: scope === "reference" && passed,
      releaseBlocking: !(scope === "reference" && passed),
      reasons: scope === "reference" ? reasons : referenceReasons,
    },
    production: { eligible: false, reasons: productionReasons },
    approvalVerified,
    historicalHarness: harness,
    wrapper: wrapperDigest(),
    controls,
    metrics,
    reasons,
  };
}

export type CandidateResult = ReturnType<typeof qualify>;

/**
 * Selection across candidates for full development qualification.
 * Both candidates must be evaluated, but only the selected candidate must be
 * development qualified. A failed competitor does not block a qualified one,
 * and its result is preserved. Ranking follows the final plan: changed
 * upstream files plus maintained protocol interfaces, installed bytes, cold
 * launch p95. The founder's earlier preference for B is no longer a
 * requirement, so an exact tie follows the original order A, B.
 * macOS evidence is required before claiming macOS support; it is reported
 * separately and does not block Windows development selection.
 */
export function select(results: CandidateResult[], options: { platforms: Record<string, string[]> }) {
  const reasons: string[] = [];
  const byCandidate = new Map<string, CandidateResult>();
  for (const result of results) byCandidate.set(result.candidate, result);
  for (const candidate of ["A", "B"]) {
    if (!byCandidate.has(candidate)) reasons.push(`candidate ${candidate} was not evaluated`);
  }
  const eligible = ["A", "B"].filter((candidate) => byCandidate.get(candidate)?.developmentQualified);
  let selected: string | null = null;
  const ranking: Json[] = [];
  for (const candidate of eligible) {
    const metrics = byCandidate.get(candidate)!.metrics;
    ranking.push({
      candidate,
      complexity: Number(metrics.changedUpstreamFiles) + Number(metrics.maintainedProtocolInterfaces),
      installedBytes: Number(metrics.installedBytes),
      coldP95Ms: Number(metrics.coldP95Ms),
    });
  }
  if (!eligible.length) reasons.push("no candidate is development qualified");
  else if (reasons.length === 0) {
    if (ranking.some((row) => ![row.complexity, row.installedBytes, row.coldP95Ms].every(Number.isFinite))) {
      reasons.push("ranking inputs are incomplete");
    } else {
      ranking.sort(
        (a, b) =>
          a.complexity - b.complexity ||
          a.installedBytes - b.installedBytes ||
          a.coldP95Ms - b.coldP95Ms ||
          String(a.candidate).localeCompare(String(b.candidate)),
      );
      selected = ranking[0]!.candidate;
    }
  }
  const macos = options.platforms.darwin ?? [];
  return {
    selected,
    state: selected ? states.provisionallySelected : states.developmentUnqualified,
    provisional: selected !== null,
    productionEligible: false,
    referenceQualificationReleaseBlocking: true,
    replaceableRuntimeBoundary: true,
    eligible,
    preservedResults: ["A", "B"].map((candidate) => ({
      candidate,
      developmentQualified: byCandidate.get(candidate)?.developmentQualified ?? false,
      reasons: byCandidate.get(candidate)?.reasons ?? ["not evaluated"],
    })),
    macosSupport: {
      qualified: selected !== null && macos.includes(selected),
      note: "macOS qualification remains mandatory before claiming macOS support",
    },
    ranking,
    reasons,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const value = (flag: string) => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const scope = (value("--scope") ?? "development") as Scope;
  assert.ok(scope === "development" || scope === "reference" || scope === "gate-a", "--scope must be development, reference or gate-a");
  if (scope === "gate-a") {
    const evidenceRoot = value("--evidence-root");
    assert.ok(evidenceRoot, "--evidence-root is required for gate-a");
    const results: GateAResult[] = [];
    const comparison: Record<string, { complexity: number; installedBytes: number; launchP95Ms: number }> = {};
    const compared: string[] = [];
    const assessmentPath = value("--performance");
    const assessment = assessmentPath && existsSync(assessmentPath) ? (JSON.parse(readFileSync(assessmentPath, "utf8")) as Json) : undefined;
    for (const candidate of ["A", "B"]) {
      const dir = join(evidenceRoot, candidate, "win32");
      if (!existsSync(dir)) continue;
      compared.push(candidate);
      results.push(
        gateA({
          candidate,
          installed: true,
          physical: true,
          offline: true,
          machine: { platform: platform(), cpu: cpus()[0]?.model ?? "", memoryBytes: totalmem() },
          scope,
          evidence: dir,
          performance: assessmentPath,
          review: value("--review"),
          sourceParity: value("--source-parity"),
        }),
      );
      // Unreadable comparison inputs become NaN. gateA records the missing or
      // malformed evidence, and an incomplete competitor cannot stop selection.
      const optional = (name: string): Json => {
        try {
          const parsed = parseStrictJson(readFileSync(join(dir, name), "utf8"), name);
          return isObject(parsed) ? parsed : {};
        } catch {
          return {};
        }
      };
      const inventory = optional("candidate-inventory.json");
      const installed = optional("installed-bytes.json");
      comparison[candidate] = {
        complexity: Number(inventory.changedUpstreamFiles) + Number(inventory.maintainedProtocolInterfaces),
        installedBytes: Number(installed.totalBytes),
        launchP95Ms: Number(assessment?.candidates?.[candidate]?.categories?.["returning-user"]?.p95),
      };
    }
    const selection = args.includes("--select") ? selectGateA(results, comparison, compared) : undefined;
    console.log(JSON.stringify({ gate: "A", selection, candidates: results }, null, 2));
    const ok = selection ? selection.selected !== null : results.length > 0 && results.every((result) => result.passed);
    process.exitCode = ok ? 0 : 2;
    process.exit();
  }
  assert.equal(value("--profile"), "report-01");
  const machine: Machine = {
    platform: platform(),
    cpu: cpus()[0]?.model ?? "",
    memoryBytes: totalmem(),
    virtual: /microsoft corporation virtual|vmware|virtualbox|qemu|parallels/i.test(cpus()[0]?.model ?? ""),
  };
  const common = {
    installed: args.includes("--installed"),
    physical: args.includes("--physical"),
    offline: args.includes("--offline"),
    machine,
    scope,
    reviewerKey: value("--reviewer-key"),
  };
  const os = { arch: arch(), release: release() };
  if (args.includes("--select")) {
    const evidenceRoot = value("--evidence-root");
    assert.ok(evidenceRoot, "--evidence-root is required with --select");
    const results: CandidateResult[] = [];
    const platforms: Record<string, string[]> = {};
    for (const platformName of ["win32", "darwin"]) {
      platforms[platformName] = [];
      for (const candidate of ["A", "B"]) {
        const dir = join(evidenceRoot, candidate, platformName);
        if (!existsSync(dir)) continue;
        const result = qualify({ ...common, candidate, evidence: dir });
        results.push(result);
        if (result.developmentQualified) platforms[platformName].push(candidate);
      }
    }
    // Windows development qualification is evaluated from Windows evidence.
    // macOS evidence is tracked separately for macOS support claims.
    const combined = ["A", "B"].map((candidate) => {
      const own = results.filter((result) => result.candidate === candidate);
      const windows = own.find((result) => result.evidenceClass === "windows-development");
      const qualified = windows?.developmentQualified === true;
      const base = windows ?? own[0] ?? qualify({ ...common, candidate });
      return {
        ...base,
        candidate,
        developmentQualified: qualified,
        metrics: {
          ...base.metrics,
          installedBytes: Math.max(...own.map((result) => Number(result.metrics.installedBytes))),
          coldP95Ms: Math.max(...own.map((result) => Number(result.metrics.coldP95Ms))),
        },
      };
    });
    const selection = select(combined, { platforms });
    console.log(JSON.stringify({ ...selection, candidates: results, os, node: process.versions.node }, null, 2));
    process.exitCode = selection.selected ? 0 : 2;
  } else {
    const candidate = value("--candidate");
    assert.ok(candidate, "--candidate is required");
    const result = qualify({ ...common, candidate, evidence: value("--evidence") });
    console.log(JSON.stringify({ ...result, os, node: process.versions.node }, null, 2));
    process.exitCode = result.qualified ? 0 : 2;
  }
}
