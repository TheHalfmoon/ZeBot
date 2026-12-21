// Disposable W02 graphical launcher. It hosts the frozen renderer for one
// candidate. Candidate A keeps the owner in this process behind view ports.
// Candidate B talks to a separate local owner service over IPC.
// Closing every window leaves the owner running so a new view can reattach.
import { app, BrowserWindow, ipcMain, session, type IpcMainInvokeEvent } from "electron";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { connectService, startOwner, type Candidate, type Intent, type Language, type OwnerView } from "./owner-host.ts";

// Startup stage marks, in milliseconds since this process started.
const stages: Record<string, number> = { moduleEvaluated: Math.round(process.uptime() * 1000 * 100) / 100 };
const mark = (name: string) => {
  stages[name] = Math.round(process.uptime() * 1000 * 100) / 100;
};

const here = fileURLToPath(new URL(".", import.meta.url));
const arg = (name: string, fallback?: string) => {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
};

const candidate = arg("candidate", "A") as Candidate;
if (candidate !== "A" && candidate !== "B") throw new Error("candidate must be A or B");
const profile = arg("profile-dir") ?? join(app.getPath("temp"), `zebot-w02-ui-${candidate}`);
mkdirSync(profile, { recursive: true });
app.setPath("userData", join(profile, "electron-profile"));
const uiTest = process.argv.includes("--ui-test");
const resultFile = arg("result");
const nodeBinary = arg("node") ?? process.execPath;

type Endpoint = { handle: (intent: Intent) => Promise<OwnerView>; close: () => Promise<void> };
let endpoint: Endpoint;
// The window loads while the owner initializes. View requests wait until the
// owner is ready, so a view never observes or changes state before ownership
// and the database are initialized.
let ownerReady: Promise<void> = Promise.resolve();
const readyEndpoint = async () => {
  await ownerReady;
  return endpoint;
};
const windows = new Map<BrowserWindow, Language>();
const inputEvents: { language: Language; kind: string; at: number; received: number }[] = [];
const checks: { name: string; pass: boolean; detail?: unknown }[] = [];
let quitting = false;

function languageOf(win: BrowserWindow): Language {
  return windows.get(win) ?? "en";
}

function senderWindow(event: IpcMainInvokeEvent) {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || !windows.has(win)) throw new Error("unknown view");
  const url = event.senderFrame?.url ?? "";
  if (!url.startsWith("file:")) throw new Error("view origin refused");
  return win;
}

async function broadcast() {
  for (const [win, language] of windows) {
    if (win.isDestroyed()) continue;
    win.webContents.send("zebot:changed", await viewFor(language));
  }
}

async function viewFor(language: Language) {
  const view = await (await readyEndpoint()).handle({ action: "state" });
  return {
    ...view,
    language,
    scope: `report-01:${language}`,
    command: "",
    candidate,
  };
}

function openWindow(language: Language) {
  const win = new BrowserWindow({
    width: 900,
    height: 720,
    show: true,
    title: "ZeBot · W02",
    webPreferences: {
      preload: join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      // Both comparison windows must keep painting while the other has focus.
      backgroundThrottling: false,
    },
  });
  windows.set(win, language);
  win.webContents.on("did-start-navigation", (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    try {
      const requested = new URL(details.url).searchParams.get("lang");
      if (requested === "ar" || requested === "en") windows.set(win, requested);
    } catch {
      /* keep the current language */
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    const target = new URL(url);
    const entry = new URL(pathToFileURL(join(here, "index.html")).href);
    if (target.protocol !== "file:" || target.pathname !== entry.pathname) event.preventDefault();
  });
  win.on("closed", () => windows.delete(win));
  loaded.set(win, win.loadFile(join(here, "index.html"), { query: { lang: language } }));
  return win;
}

const loaded = new Map<BrowserWindow, Promise<void>>();
const waitForLoad = (win: BrowserWindow) => loaded.get(win) ?? Promise.resolve();

async function waitFor(win: BrowserWindow, expression: string, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (win.isDestroyed()) throw new Error("window closed while waiting");
    if (await win.webContents.executeJavaScript(`Boolean(${expression})`)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out: ${expression}`);
}

const js = (win: BrowserWindow, code: string) => win.webContents.executeJavaScript(code);
const text = (win: BrowserWindow, id: string) =>
  js(win, `document.querySelector('[data-testid="${id}"]')?.textContent ?? null`) as Promise<string | null>;
const click = (win: BrowserWindow, id: string) => js(win, `document.querySelector('[data-testid="${id}"]').click()`);

async function typeInto(win: BrowserWindow, value: string) {
  await js(
    win,
    `(() => {
      const area = document.querySelector('[data-testid="request"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(area, ${JSON.stringify(value)});
      area.dispatchEvent(new Event('input', { bubbles: true }));
    })()`,
  );
}

function record(name: string, pass: boolean, detail?: unknown) {
  checks.push({ name, pass, detail });
}

async function runUiTest() {
  const en = openWindow("en");
  const ar = openWindow("ar");
  for (const win of [en, ar]) {
    await waitForLoad(win);
    await waitFor(win, `document.querySelector('[data-testid="request"]')`);
  }
  record("both views rendered an editable input", true);
  record("Arabic view uses right-to-left layout", (await js(ar, "document.documentElement.dir")) === "rtl");
  record("English view uses left-to-right layout", (await js(en, "document.documentElement.dir")) === "ltr");
  record(
    "renderer has no Node access",
    (await js(en, "typeof window.require === 'undefined' && typeof window.process === 'undefined'")) === true,
  );
  en.focus();
  en.webContents.focus();
  await new Promise((resolve) => setTimeout(resolve, 200));
  await js(en, "document.querySelector('[data-testid=request]').focus()");
  record(
    "input accepts focus after paint",
    (await js(en, "document.activeElement === document.querySelector('[data-testid=request]')")) === true,
    await js(en, `({active: document.activeElement?.tagName, focused: document.hasFocus()})`),
  );

  en.focus();
  en.webContents.focus();
  await js(en, "document.querySelector('[data-testid=request]').focus()");
  en.webContents.sendInputEvent({ type: "keyDown", keyCode: "X" });
  en.webContents.sendInputEvent({ type: "char", keyCode: "x" });
  en.webContents.sendInputEvent({ type: "keyUp", keyCode: "X" });
  await new Promise((resolve) => setTimeout(resolve, 200));
  record(
    "a native keystroke changes the editable input",
    String(await js(en, "document.querySelector('[data-testid=request]').value")).includes("x"),
    await js(en, "document.querySelector('[data-testid=request]').value"),
  );
  await typeInto(en, "Calculate the net after discount and save the report here. draft");
  await new Promise((resolve) => setTimeout(resolve, 100));
  const draftWindow = en;
  draftWindow.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const reopenedDraft = openWindow("en");
  await waitForLoad(reopenedDraft);
  await waitFor(reopenedDraft, `document.querySelector('[data-testid="request"]')`);
  record(
    "unsent draft survives closing and reopening the view",
    (await js(reopenedDraft, `document.querySelector('[data-testid="request"]').value`)) ===
      "Calculate the net after discount and save the report here. draft",
  );

  await typeInto(reopenedDraft, "Calculate the net after discount and save a different report.");
  await click(reopenedDraft, "submit");
  await waitFor(reopenedDraft, `document.querySelector('[data-testid="result"]').textContent === 'submitted'`);
  await click(reopenedDraft, "approve");
  await waitFor(reopenedDraft, `document.querySelector('[data-testid="result"]').textContent === 'conflict'`);
  record("changed input is refused before any decision", (await text(reopenedDraft, "decisions")) === "0");

  await typeInto(reopenedDraft, "Calculate the net after discount and save the report here.");
  await click(reopenedDraft, "submit");
  await waitFor(reopenedDraft, `document.querySelector('[data-testid="result"]').textContent === 'submitted'`);
  await typeInto(ar, "احسب الصافي بعد الخصم واحفظ التقرير هنا.");
  await click(ar, "submit");
  await waitFor(ar, `document.querySelector('[data-testid="result"]').textContent === 'submitted'`);

  await Promise.all([click(reopenedDraft, "approve"), click(ar, "approve")]);
  await waitFor(reopenedDraft, `document.querySelector('[data-testid="state"]').dataset.state === 'pending'`);
  await waitFor(ar, `document.querySelector('[data-testid="state"]').dataset.state === 'pending'`);
  record("two controllers produce one accepted decision", (await text(ar, "decisions")) === "1");

  for (const win of [...windows.keys()]) win.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  record("owner survives closing every window during a pending decision", windows.size === 0 && !quitting);
  const again = openWindow("en");
  await waitForLoad(again);
  await waitFor(again, `document.querySelector('[data-testid="state"]')?.dataset.state === 'pending'`);
  record("reattached view shows the same committed pending decision", (await text(again, "decisions")) === "1");

  await click(again, "run");
  await waitFor(again, `document.querySelector('[data-testid="state"]').dataset.state === 'verified'`);
  again.close();
  await new Promise((resolve) => setTimeout(resolve, 300));
  const finalView = openWindow("ar");
  await waitForLoad(finalView);
  await waitFor(finalView, `document.querySelector('[data-testid="report"]')`);
  const report = await js(
    finalView,
    `({text: document.querySelector('[data-testid="report"]').textContent, total: document.querySelector('[data-testid="report"]').dataset.total})`,
  );
  record("reopened Arabic view shows the independently verified report", report.total === "9500" && report.text === "95.00 ر.س", report);
  const state = await (await readyEndpoint()).handle({ action: "state" });
  record("exactly one artifact and one receipt", state.artifacts === 1 && state.receipts === 1 && state.decisions === 1, state);

  await click(finalView, "submit");
  const duplicate = await (await readyEndpoint()).handle({
    action: "approve",
    language: "ar",
    text: "احسب الصافي بعد الخصم واحفظ التقرير هنا.",
  });
  record("repeated approval does not create a second effect", duplicate.artifacts === 1 && duplicate.decisions === 1, duplicate);

  const paintDeadline = Date.now() + 5000;
  while (!inputEvents.some((event) => event.kind === "painted") && Date.now() < paintDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  record(
    "keystroke and paint events reached the main process",
    inputEvents.some((event) => event.kind === "keystroke") && inputEvents.some((event) => event.kind === "painted"),
    inputEvents.map((event) => `${event.language}:${event.kind}`),
  );
}

// Launch measurement probe. Input readiness requires focus, an accepted native
// keystroke and the matching first paint. The external collector measures the
// elapsed time from process start until this result file is written.
async function runLaunchProbe() {
  const startedAt = new Date().toISOString();
  mark("probeStarted");
  const win = openWindow("en");
  mark("windowCreated");
  await waitForLoad(win);
  mark("pageLoaded");
  await waitFor(win, `document.querySelector('[data-testid="request"]')`);
  mark("inputRendered");
  win.focus();
  win.webContents.focus();
  await js(win, "document.querySelector('[data-testid=request]').focus()");
  const focused = (await js(win, "document.activeElement === document.querySelector('[data-testid=request]')")) === true;
  mark("focused");
  const before = inputEvents.length;
  const keySent = Date.now();
  win.webContents.sendInputEvent({ type: "keyDown", keyCode: "X" });
  win.webContents.sendInputEvent({ type: "char", keyCode: "x" });
  win.webContents.sendInputEvent({ type: "keyUp", keyCode: "X" });
  const deadline = Date.now() + 10000;
  // The first paint can arrive before the native keystroke is sent.
  const seen = (kind: string) =>
    (kind === "painted" ? inputEvents : inputEvents.slice(before)).some((event) => event.kind === kind);
  while (Date.now() < deadline && !(seen("keystroke") && seen("painted"))) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  mark("inputReady");
  const readyAt = new Date().toISOString();
  const value = String(await js(win, "document.querySelector('[data-testid=request]').value"));
  const keystroke = inputEvents.slice(before).find((event) => event.kind === "keystroke");
  const typing: number[] = [];
  // Typing responsiveness is measured only in its own probe, after readiness,
  // so it cannot change the launch measurement.
  for (let i = 0; i < (process.argv.includes("--typing-probe") ? 20 : 0); i++) {
    const count = inputEvents.filter((event) => event.kind === "keystroke").length;
    const sent = performance.now();
    win.webContents.sendInputEvent({ type: "keyDown", keyCode: "A" });
    win.webContents.sendInputEvent({ type: "char", keyCode: "a" });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode: "A" });
    const limit = Date.now() + 2000;
    while (Date.now() < limit && inputEvents.filter((event) => event.kind === "keystroke").length === count) {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    await js(win, "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    typing.push(Math.round((performance.now() - sent) * 100) / 100);
  }
  const typed = String(await js(win, "document.querySelector('[data-testid=request]').value"));
  return {
    candidate,
    startedAt,
    readyAt,
    focused,
    keystrokeAccepted: seen("keystroke") && value.includes("x"),
    painted: seen("painted"),
    pid: process.pid,
    stages,
    firstKeystrokeLatencyMs: keystroke ? keystroke.received - keySent : null,
    typing: {
      samples: typing,
      charactersAccepted: typed.split("").filter((character) => character === "a").length,
    },
  };
}

app.on("window-all-closed", () => {
  // The owner outlives its views. Only an explicit quit stops it.
});

app.whenReady().then(async () => {
  mark("electronReady");
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !details.url.startsWith("file:") && !details.url.startsWith("devtools:") });
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  let closeOwner: () => Promise<void> = async () => {};
  const startCandidateOwner = async () => {
    if (candidate === "A") {
      const started = await startOwner(profile, "A");
      if (started.busy) throw new Error("another owner holds this profile");
      endpoint = started;
      closeOwner = () => started.close();
    } else {
      const service = connectService(profile, nodeBinary);
      closeOwner = () => service.close();
      if ((await service.ready) === "busy") throw new Error("another owner holds this profile");
      endpoint = service;
    }
    mark("ownerReady");
  };

  ipcMain.handle("zebot:view", async (event, message: { action: string; text?: string }) => {
    const owner = await readyEndpoint();
    const win = senderWindow(event);
    const language = languageOf(win);
    const action = message?.action;
    let intent: Intent;
    if (action === "state") intent = { action };
    else if (action === "cancel" || action === "run") intent = { action };
    else if ((action === "submit" || action === "approve") && typeof message.text === "string" && message.text.length <= 2000)
      intent = { action, language, text: message.text };
    else throw new Error("unsupported view intent");
    const view = await owner.handle(intent);
    setImmediate(() => void broadcast());
    return { ...view, language, scope: `report-01:${language}`, command: "", candidate };
  });
  ipcMain.handle("zebot:input", (event, message: { kind: string; at: number }) => {
    const win = senderWindow(event);
    if (message?.kind === "keystroke" || message?.kind === "painted") {
      inputEvents.push({ language: languageOf(win), kind: message.kind, at: Number(message.at), received: Date.now() });
    }
  });

  ownerReady = startCandidateOwner();
  ownerReady.catch(() => undefined);

  let exitCode = 0;
  if (uiTest) {
    try {
      await Promise.race([
        runUiTest(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("ui test exceeded 120 seconds")), 120000)),
      ]);
    } catch (error) {
      record("ui test completed", false, String(error));
    }
    if (checks.some((check) => !check.pass)) exitCode = 1;
    const output = JSON.stringify(
      { candidate, profile: "report-01", qualification: "development-ui-check-only", checks, inputEvents: inputEvents.length },
      null,
      2,
    );
    if (resultFile) writeFileSync(resultFile, output);
    console.log(output);
  } else if (process.argv.includes("--launch-probe") || process.argv.includes("--typing-probe")) {
    try {
      const probe = await Promise.race([
        runLaunchProbe(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("launch probe exceeded 30 seconds")), 30000)),
      ]);
      if (!probe.focused || !probe.keystrokeAccepted || !probe.painted) exitCode = 1;
      if (resultFile) writeFileSync(resultFile, JSON.stringify(probe));
    } catch (error) {
      exitCode = 1;
      if (resultFile) writeFileSync(resultFile, JSON.stringify({ candidate, error: String(error) }));
    }
  } else if (process.argv.includes("--idle")) {
    // Keep one idle view open until the external collector stops the process.
    openWindow("en");
    return;
  }
  if (!uiTest && !process.argv.includes("--launch-probe") && !process.argv.includes("--typing-probe")) {
    openWindow((arg("lang", "en") as Language) === "ar" ? "ar" : "en");
    ownerReady.catch((error) => {
      console.error(String(error));
      void closeOwner().finally(() => app.exit(1));
    });
    return;
  }
  try {
    await ownerReady;
  } catch (error) {
    exitCode = 1;
    if (resultFile) writeFileSync(resultFile, JSON.stringify({ candidate, error: String(error) }));
  }
  quitting = true;
  await closeOwner().catch(() => undefined);
  app.exit(exitCode);
});

app.on("before-quit", () => {
  quitting = true;
});
