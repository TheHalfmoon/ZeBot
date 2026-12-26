# XBot V4 — Source Reuse & COPY-FIRST Audit

- **Branch**: `astra/xbot-v4-product-completion`
- **Verified Revision**: `33750ba08af948e6161d1e3950960d98f112e845`
- **Authorization Basis**: Standing founder authorization **AUTH-1** (internal development preview only; external redistribution remains held pending full third-party license and notice audit).

---

## 1. Live-Wired vs. Unit-Tested Reference Reuse Matrix

This audit strictly distinguishes components **wired into the live packaged desktop/mobile runtime** from **reference/contract modules** verified by unit/acceptance tests.

| Product Area | Approved Donor / Provenance | XBot File(s) | Reuse Mode | Live Packaged Runtime Status |
|---|---|---|---|---|
| **Desktop Shell & Composer** | OpenWorker `O01` (MIT) + ZeBot W05/W06 baseline | `packages/report/chat.js`, `packages/report/window.cjs`, `apps/shell/chat-worker.mjs`, `apps/shell/controller.mjs` | Direct evolution of existing ZeBot app (no rewrite) | **LIVE WIRED & PACKAGED** (`ZeBot.exe` + `XBot.exe`) |
| **XBrowser Partitioned Chromium** | Arcan browser isolation & takeover model + Electron Chromium | `packages/report/xbrowser-host.cjs` (`BrowserWindow` + `session.fromPartition`), `packages/report/browser.js`, `apps/shell/browser.ts` | Adapted into Electron `BrowserWindow` + `session.fromPartition` with SSRF/loopback guard, GL11 lease enforcement, and private scrub | **LIVE WIRED & PACKAGED** (`xbrowser-host.cjs` live in Electron; `apps/shell/browser.ts` policy helper imported by `v4-runtime.mjs`) |
| **Single Authoritative Owner & Stop Fence** | ZeBot W05 `claimOwner()` + W46 continuity witness | `apps/owner/v4.ts`, `apps/shell/v4-runtime.mjs` | Extended single W05 owner with companion `xbot-v4.sqlite` (`PRAGMA secure_delete=ON`), monotonic `stopGeneration`, and tombstones | **LIVE WIRED & PACKAGED** |
| **Multi-Model Discovery, Council & Group Chat** | Golam local runtime + Orca persistent room semantics + `zeVerify` | `packages/providers/{routes,probe,stream}.ts`, `packages/teams/{council,room-migration,role-drafts}.ts`, `apps/shell/v4-runtime.mjs` | `role-drafts.ts` and `v4-runtime.mjs` directly drive live Agent Studio, 2-model Council, Group Chat, and `zeVerify` overrides; `routes.ts`/`probe.ts`/`stream.ts`/`council.ts` also covered by `X01`–`X04` acceptance suites | **LIVE WIRED & PACKAGED** (`v4-runtime.mjs` + `role-drafts.ts` + `local.mjs` Ollama loopback) |
| **Conversational OAuth2+PKCE Connections** | Instinct handoff UX + Nod connector catalog | `apps/connections/{handoff,organization,local-oauth-fixture}.mjs/.ts`, `packages/catalog/{index,census}.ts`, `apps/shell/v4-runtime.mjs` | Live loopback OAuth2+PKCE provider (`POST /approve` + CSRF nonce + `oskey:` vaultRef) + `parseConnectIntent` + XBrowser Work partition handoff | **LIVE WIRED & PACKAGED** (loopback test provider live; external third-party OAuth requires live client IDs) |
| **Deep Research & PDF Extraction** | Gomri traceable citation model + pure-Node FlateDecode PDF parser | `packages/research/index.ts`, `packages/report/pdf-reader.mjs`, `packages/report/documents.mjs` | `researchWorkspace.captureEvidence` + bounded `inflateSync` PDF extraction (`O_NOFOLLOW`, `nlink===1`) wired live | **LIVE WIRED & PACKAGED** |
| **Autopilot Scheduling** | Orca/Addat civil-time schedule evaluation | `packages/schedules/v4-autopilot.ts`, `apps/shell/v4-runtime.mjs` | `createV4AutopilotScheduler` (`evaluateCivilSlot`) + SQLite ticker wired live | **LIVE WIRED & PACKAGED** |
| **Voice Dictation, TTS & Amendment** | Wispral barge-in & amendment safety + Windows `System.Speech` | `packages/voice/{v4-amend.ts,dictation.cjs,dictation.ps1}` | Live Windows `System.Speech` TTS/STT + `createVoiceAmendmentController` (`rearm()`, quiet window, EN/AR locked exceptions) | **LIVE WIRED & PACKAGED** |
| **Personal Memory & Privacy Center** | Hermes scoped memory + ZeBot DPAPI `facts.sqlite` | `packages/memory/{privacy-center.ts,desktop.mjs}`, `apps/shell/controller.mjs` | Live 6-tier scoped memory injection wrapped in `<local_user_memories untrusted_reference_only="true">` + `sensitiveText()` rejection + tombstones | **LIVE WIRED & PACKAGED** |
| **Device Center** | Addat device management + ZeBot W19 simulator | `packages/devices/board.ts`, `apps/shell/v4-runtime.mjs`, `packages/report/studio.js` | Live real local Windows host telemetry (`freemem`, `cpus`, `uptime`) + labeled simulation peers persisted in SQLite (`#xbotDevicesPanel`); legacy W19 simulator preserved in `#chatDevices` | **LIVE WIRED & PACKAGED** (local host live; peer devices explicitly labeled simulated) |
| **Zain Build Bridge** | Zain Build versioned contract | `packages/build-bridge/handoff.ts`, `apps/shell/v4-runtime.mjs` | Versioned protocol negotiation + path-traversal-hardened `normalizeRelPath` + out-of-scope quarantine wired live (`inert_brief_only` when CLI absent) | **LIVE WIRED & PACKAGED** |
| **Wallet Sandbox** | ZeBot ZeCard lab + tokenized issuer sandbox | `packages/issuer-sandbox/index.ts`, `apps/shell/v4-runtime.mjs` | Tokenized masked sandbox cards, persistent SQLite daily caps & preview hydration, equal-total swap rejection, atomic CAS settle & refund wired live (ZERO live payment rails) | **LIVE WIRED & PACKAGED** |
| **Independent Mobile App** | PocketPal AI `P01`–`P06` (MIT) + Nod `N04` search fold | `apps/mobile/App.tsx`, `apps/mobile/index.ts` | Independent mobile AI chat, custom agents, attachments, endpoint validation, and Expo SQLite persistence; Hermes `.hbc` bundles built for Android & iOS | **UI CONNECTED & HERMES BUNDLED** (awaiting physical phone / Linux-or-LongPaths APK link) |

---

## 2. Provenance, Notice & Redistribution Posture

- **Private donor source**: Zero private donor source repositories or secrets are exposed in this repository or in packaged builds.
- **Immutable intake pins preserved**: `tools/intake/rights.json`, `tools/intake/profile.json`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `apps/mobile/app.json`, `apps/mobile/tsconfig.json`, and `packages/contracts/{wire.ts,v1.schema.json,vectors.json}` remain completely unmodified (`node tools/intake/index.ts check --offline` passes with closure `4`).
- **About dialog notice**: Both `ZeBot.exe` and `XBot.exe` surface an explicit internal-development-preview notice and third-party attribution summary in the About dialog (`#aboutPanel`).
- **Redistribution hold**: External public distribution remains **held** until full third-party license compliance and legal sign-off (`W02` Gate B/C, `W29`, `X19`) are completed.
