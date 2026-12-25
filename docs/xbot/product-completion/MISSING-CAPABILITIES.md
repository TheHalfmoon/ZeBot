# Missing & Unintegrated Capabilities (Baseline Audit of `8284d5cc`)

This document tracks every capability gap discovered during the independent audit of `astra/xbot-v4-implementation` (`8284d5cc46e9e5e4c4f2ea7227afff9f00d0b4c9`) and maps each to its corrective vertical implementation phase on `astra/xbot-v4-product-completion`.

| Gap ID | Capability | Audited Baseline Defect | Corrective Phase & Target |
|---|---|---|---|
| G01 | Emergency Stop All | `#xbotStopAll` updated `status.textContent` only without IPC or owner cancellation | Phase 2: `chat-host.cjs` + `xbrowser-host.cjs` + queue-bypassing `chat-worker.mjs` + `v4-runtime.mjs` |
| G02 | 6 Execution Modes UI | `#xbotModes` rendered inert `<span>` pills | Phase 2–3: Interactive `<button aria-pressed>` mode switcher persisted in `xbot-v4.sqlite` |
| G03 | Real XBrowser | `apps/shell/browser.ts` was in-memory policy code; no real Electron browser view | Phase 3: `packages/report/xbrowser-host.cjs` real `WebContentsView` + `session.fromPartition` |
| G04 | NL Agent Studio UI + Persistence | `packages/teams/role-drafts.ts` not wired into `chat-worker.mjs` or UI | Phase 2–3: NL draft -> editable inactive draft -> model route -> persistent `conversations.sqlite` bot |
| G05 | Multi-Provider Council & Group Rooms | `packages/teams/council.ts` & `packages/providers/stream.ts` not wired into UI/worker | Phase 2–3: Real 2-model live Ollama (`qwen2.5-coder:1.5b` + `llama3.2:3b`) & protocol routes, `@mention`, pause, replace, `zeVerify` |
| G06 | Conversational Application Connect | `apps/connections/handoff.ts` not wired into chat/UI | Phase 2–3: Conversational connect -> official loopback OAuth2+PKCE handoff in XBrowser -> auto-resume -> expiry/revocation |
| G07 | Deep Research & PDF Support | `packages/research/index.ts` unconnected; `documents.mjs` lacked `.pdf` reader | Phase 2–3: `packages/report/pdf-reader.mjs` + XBrowser source capture -> cited report + selective scope edit |
| G08 | Armed Autopilot Scheduler | `packages/schedules/v4-autopilot.ts` had no live worker ticker or GUI creator | Phase 2–3: SQLite-persisted GUI scheduler + live worker tick loop + restart dedupe + host-asleep state |
| G09 | Voice TTS & Interrupt/Amend | `dictation.cjs` had STT only (no spoken TTS output or `v4-amend.ts` wiring) | Phase 3: Windows `System.Speech` STT + `SpeechSynthesizer` TTS + WAV test harness + EN/AR interrupt & amend |
| G10 | Memory Effect in Conversations | `openDesktopMemories` existed in sidebar but was not injected into `controller.mjs` replies | Phase 2: Scoped opt-in memory context injection (`bot`-private vs `shared`) + Privacy Center UI |
| G11 | Device Center | `packages/devices/board.ts` unconnected; `studio.js` only exposed volatile `SimulatedDevices` | Phase 2–3: Persistent local workstation enrollment + `[SIMULATION]` peers + visible consent & receipts |
| G12 | Independent Mobile AI App & APK | `apps/mobile/App.tsx` was SAR invoice calculator only; no Android APK assembled | Phase 4: Multi-turn chat, custom agents, model/endpoint inference, attachments in `App.tsx` + Expo export + offline Gradle APK |
| G13 | Zain Build Handoff UI | `packages/build-bridge/handoff.ts` unconnected to UI/worker | Phase 2–3: Interactive versioned v1 Build handoff panel, artifact verification, quarantine & unavailable-service reporting |
| G14 | Wallet Sandbox UI | `packages/issuer-sandbox/index.ts` unconnected to UI/worker | Phase 2–3: Interactive sandbox checkout, tokenized cards, caps, basket digest, equal-total swap rejection, receipts |
| G15 | Separate XBot-Branded Package | `tools/portable/build.py` only packaged `ZeBot.exe`; no real `XBot.exe` build | Phase 4: `--brand xbot` producing standalone `XBot.exe` + isolated `XBot` profile + About + dual import/export + rollback |
| G16 | Hosted GitHub CI for Branch | `.github/workflows/plan-to-code.yml` excluded `astra/**` branches | Phase 1 & 5: Enabled `'astra/**'` trigger and verified green hosted GitHub Actions runs |
