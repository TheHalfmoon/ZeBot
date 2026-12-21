// W02 qualification coordinator for the installed graphical comparison.
// It lives under ui/ so the historical top-level 18-cut harness digest stays unchanged.
// The final plan named labs/owner-spike/qualify.ts; that location would change the digest.
// It refuses virtual, development, partly instrumented or missing measurements.
// It never turns a development UI check into physical P1 evidence.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { cpus, totalmem, platform, arch, release } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { calibrate } from "../observer.ts";
import { digest } from "../index.ts";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const historicalHarness = "a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490";

export const referenceClasses = {
  "windows-p1": { platform: "win32", cpu: /i5-1135G7/i, memoryGiB: 8 },
  "macos-p1": { platform: "darwin", cpu: /Apple M1$/i, memoryGiB: 8 },
} as const;

export const requiredSamples = {
  coldLaunches: 30,
  warmLaunches: 100,
  idleIntervals: 3,
  idleMinutes: 30,
  batteryRuns: 3,
  batteryHours: 8,
  latencyEvents: 100,
  cuts: 18,
  repeatsPerCut: 10,
  deliveriesPerRun: 100,
};

export function wrapperDigest() {
  const hash = createHash("sha256");
  const files: string[] = [];
  const ui = join(root, "labs/owner-spike/ui");
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) walk(join(dir, entry.name), `${prefix}${entry.name}/`);
      else files.push(`${prefix}${entry.name}`);
    }
  };
  walk(ui, "labs/owner-spike/ui/");
  for (const file of files) hash.update(file + "\0").update(readFileSync(join(root, file)));
  return hash.digest("hex");
}

export function machineClass(machine: { platform: string; cpu: string; memoryBytes: number; virtual?: boolean }) {
  if (machine.virtual) return null;
  for (const [name, expected] of Object.entries(referenceClasses)) {
    const gib = machine.memoryBytes / 2 ** 30;
    if (machine.platform === expected.platform && expected.cpu.test(machine.cpu.trim()) && gib >= 7 && gib <= 9) {
      return name;
    }
  }
  return null;
}

export function inspectEvidence(dir: string) {
  const missing: string[] = [];
  const required = [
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
  ];
  for (const file of required) {
    const path = join(dir, file);
    if (!existsSync(path) || !statSync(path).isFile() || statSync(path).size === 0) missing.push(file);
  }
  if (!missing.includes("samples.json")) {
    const samples = JSON.parse(readFileSync(join(dir, "samples.json"), "utf8"));
    for (const [key, count] of Object.entries({
      coldLaunches: requiredSamples.coldLaunches,
      warmLaunches: requiredSamples.warmLaunches,
      idleIntervals: requiredSamples.idleIntervals,
      batteryRuns: requiredSamples.batteryRuns,
    })) {
      if (!Array.isArray(samples[key]) || samples[key].length < count) missing.push(`samples.${key}`);
    }
  }
  if (!missing.includes("independent-verdict.json")) {
    const verdict = JSON.parse(readFileSync(join(dir, "independent-verdict.json"), "utf8"));
    if (verdict.independent !== true || typeof verdict.reviewer !== "string" || !verdict.reviewer.trim()) {
      missing.push("independent-verdict.signature");
    }
  }
  return missing;
}

export function qualify(options: {
  candidate: string;
  installed: boolean;
  physical: boolean;
  offline: boolean;
  evidence?: string;
  machine: { platform: string; cpu: string; memoryBytes: number; virtual?: boolean };
}) {
  const reasons: string[] = [];
  if (options.candidate !== "A" && options.candidate !== "B") reasons.push("only candidates A and B remain eligible");
  if (!options.installed) reasons.push("--installed is required");
  if (!options.physical) reasons.push("--physical is required");
  if (!options.offline) reasons.push("--offline is required");
  const controls = calibrate();
  if (!controls.verified || controls.refused !== 5) reasons.push("observer controls failed");
  const harness = digest();
  if (harness !== historicalHarness) reasons.push("the historical 18-cut harness digest changed");
  const reference = machineClass(options.machine);
  if (!reference) {
    reasons.push(
      `this machine (${options.machine.cpu.trim()}, ${(options.machine.memoryBytes / 2 ** 30).toFixed(1)} GiB, ${options.machine.platform}) is not the i5-1135G7 Windows 11 or M1 MacBook Air reference class`,
    );
  }
  const renderer = join(root, "dist", "w02-ui", "inventory.json");
  if (!existsSync(renderer)) reasons.push("the disposable graphical package has not been built");
  if (!options.evidence) reasons.push("no evidence directory was supplied");
  else {
    for (const item of inspectEvidence(options.evidence)) reasons.push(`missing evidence: ${item}`);
  }
  return {
    candidate: options.candidate,
    qualified: false,
    selected: null,
    state: "unqualified",
    referenceClass: reference,
    historicalHarness: harness,
    wrapper: wrapperDigest(),
    controls,
    reasons,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const value = (flag: string) => {
    const index = args.indexOf(flag);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const candidate = value("--candidate");
  assert.ok(candidate, "--candidate is required");
  assert.equal(value("--profile"), "report-01");
  const result = qualify({
    candidate,
    installed: args.includes("--installed"),
    physical: args.includes("--physical"),
    offline: args.includes("--offline"),
    evidence: value("--evidence"),
    machine: {
      platform: platform(),
      cpu: cpus()[0]?.model ?? "",
      memoryBytes: totalmem(),
      virtual: /microsoft corporation virtual|vmware|virtualbox|qemu|parallels/i.test(cpus()[0]?.model ?? ""),
    },
  });
  console.log(JSON.stringify({ ...result, os: { arch: arch(), release: release() }, node: process.versions.node }, null, 2));
  process.exitCode = 2;
}
