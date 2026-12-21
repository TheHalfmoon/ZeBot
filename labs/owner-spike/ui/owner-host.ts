// Disposable W02 owner endpoint shared by candidates A and B.
// It calls the existing owner implementation from ../zain.ts and adds no
// transaction logic. The report shown to a view is read from the independent
// target directory and checked against the report-01 expectation.
import { fork, type ChildProcess } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync, lstatSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Client from "effect/sql/SqlClient";
import { layer } from "../sqlite.ts";
import { owner, proposal } from "../zain.ts";
import { claim } from "../guard.ts";
import fixture from "../../../fixtures/report-01.json" with { type: "json" };
import clock from "../../../fixtures/W02.json" with { type: "json" };

export type Candidate = "A" | "B";
export type Language = "ar" | "en";
export type Intent =
  | { action: "state" }
  | { action: "submit"; language: Language; text: string }
  | { action: "approve"; language: Language; text: string }
  | { action: "cancel" }
  | { action: "run" };

export type OwnerView = {
  state: string;
  decisions: number;
  receipts: number;
  submitted: boolean;
  lastResult: string | null;
  report: { effect: string; currency: string; total: number; net: number[] } | null;
  reportVerified: boolean;
  artifacts: number;
};

function readArtifacts(root: string) {
  const target = join(root, "target");
  const files = existsSync(target) ? readdirSync(target) : [];
  const reports: { effect: string; currency: string; total: number; net: number[] }[] = [];
  for (const name of files) {
    const file = join(target, name);
    if (!lstatSync(file).isFile()) continue;
    try {
      reports.push(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      reports.push({ effect: "unreadable", currency: "", total: Number.NaN, net: [] });
    }
  }
  const one = reports.length === 1 ? reports[0]! : null;
  const verified =
    one !== null &&
    one.effect === fixture.event.id &&
    one.currency === fixture.currency &&
    one.total === fixture.expected.total &&
    JSON.stringify(one.net) === JSON.stringify(fixture.expected.net);
  return { artifacts: files.length, report: one, verified };
}

export async function startOwner(root: string, candidate: Candidate) {
  mkdirSync(join(root, "target"), { recursive: true });
  if (!existsSync(join(root, "selected.json"))) {
    writeFileSync(join(root, "selected.json"), JSON.stringify(fixture.rows));
  }
  let release: () => void;
  try {
    release = claim(root);
  } catch (error) {
    if ((error as { errcode?: number }).errcode === 5) return { busy: true as const };
    throw error;
  }
  const submissions = new Map<Language, string>();
  let lastResult: string | null = null;
  let api!: ReturnType<typeof owner>;
  const store = layer({ filename: join(root, "owner.sqlite"), readerWorker: true, checkpointWorker: true });
  const ready = Promise.withResolvers<void>();
  const stop = new AbortController();
  const lifetime = Effect.gen(function* () {
    const sql = yield* Client.SqlClient;
    api = owner(sql, root, () => {});
    yield* api.initialize;
    ready.resolve();
    yield* Effect.promise(() => new Promise<void>((resolve) => stop.signal.addEventListener("abort", () => resolve())));
  });
  const running =
    candidate === "A"
      ? Effect.runPromiseExit(Layer.launch(Layer.effectDiscard(lifetime).pipe(Layer.provide(store))), {
          signal: stop.signal,
        })
      : Effect.runPromise(lifetime.pipe(Effect.provide(store)));
  running.catch((error) => ready.reject(error));
  await ready.promise;

  async function snapshot(): Promise<OwnerView> {
    const current = await Effect.runPromise(api.snapshot);
    const files = readArtifacts(root);
    return {
      state: String(current.state),
      decisions: current.decisions,
      receipts: current.receipts,
      submitted: submissions.size > 0,
      lastResult,
      report: current.state === "verified" ? files.report : null,
      reportVerified: current.state === "verified" && files.verified && current.receipts === 1,
      artifacts: files.artifacts,
    };
  }

  async function handle(intent: Intent): Promise<OwnerView> {
    if (intent.action === "submit") {
      if (typeof intent.text !== "string" || !intent.text.trim()) lastResult = "empty-input";
      else {
        submissions.set(intent.language, intent.text);
        lastResult = "submitted";
      }
    } else if (intent.action === "approve") {
      const text = submissions.get(intent.language) ?? intent.text;
      const request = { ...proposal(intent.language), command: text };
      lastResult = await Effect.runPromise(api.decide(request));
    } else if (intent.action === "cancel") {
      await Effect.runPromise(api.invalidate("cancelled"));
      // The existing owner records cancellation when the pending effect is consumed.
      await Effect.runPromise(api.settle(clock.now, true, false));
      lastResult = "cancel-requested";
    } else if (intent.action === "run") {
      await Effect.runPromise(api.settle(clock.now, true, false));
      lastResult = "run-finished";
    }
    return snapshot();
  }

  return {
    busy: false as const,
    handle,
    async close() {
      stop.abort();
      await running.catch(() => undefined);
      api.close();
      release();
    },
  };
}

// Candidate B runs this file as a separate per-user service process.
if (import.meta.main && process.send) {
  const [root] = process.argv.slice(2);
  if (!root) throw new Error("profile root required");
  const started = await startOwner(root, "B");
  if (started.busy) {
    process.send({ type: "busy" });
    process.disconnect();
  } else {
    process.send({ type: "ready" });
    let queue = Promise.resolve();
    process.on("message", (message: { id: number; intent: Intent } | "stop") => {
      if (message === "stop") {
        void started.close().then(() => process.disconnect());
        return;
      }
      queue = queue.then(async () => {
        try {
          process.send!({ id: message.id, view: await started.handle(message.intent) });
        } catch (error) {
          process.send!({ id: message.id, error: String(error) });
        }
      });
    });
  }
}

export function connectService(root: string, node: string) {
  // The service entry is its own bundle beside the launcher.
  const child: ChildProcess = fork(
    fileURLToPath(new URL("../service/labs/owner-spike/ui/owner-host.mjs", import.meta.url)),
    [root],
    {
    execPath: node,
    execArgv: [],
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
  });
  let next = 0;
  const waiting = new Map<number, { resolve: (view: OwnerView) => void; reject: (error: Error) => void }>();
  const ready = Promise.withResolvers<"ready" | "busy">();
  child.on("message", (message: { type?: "ready" | "busy"; id?: number; view?: OwnerView; error?: string }) => {
    if (message.type === "ready" || message.type === "busy") {
      ready.resolve(message.type);
      return;
    }
    if (message.id === undefined) return;
    const pending = waiting.get(message.id);
    waiting.delete(message.id);
    if (!pending) return;
    if (message.error) pending.reject(new Error(message.error));
    else pending.resolve(message.view!);
  });
  child.on("error", (error) => ready.reject(error));
  child.on("exit", (code) => {
    ready.reject(new Error(`owner service exited before it was ready (${code})`));
    for (const pending of waiting.values()) pending.reject(new Error("owner service exited"));
    waiting.clear();
  });
  return {
    child,
    ready: ready.promise,
    handle(intent: Intent) {
      const id = ++next;
      return new Promise<OwnerView>((resolve, reject) => {
        waiting.set(id, { resolve, reject });
        child.send({ id, intent });
      });
    },
    async close() {
      if (child.connected) child.send("stop");
      await new Promise<void>((resolve) => (child.exitCode !== null ? resolve() : child.once("exit", () => resolve())));
    },
  };
}
