# XBot V4 — Missing Capabilities & Genuine External Blockers

- **Branch**: `astra/xbot-v4-product-completion`
- **Verified Revision**: `33750ba08af948e6161d1e3950960d98f112e845`

## 1. Defects Resolved During Corrective Completion

The following product gaps identified in the baseline audit of `8284d5cc` have been **implemented, integrated, packaged, and verified**:
- Authoritative `Stop all` (`#xbotStopAll` and `#chatStopAll`) wired to W05 owner extension, Electron XBrowser, voice dictation, LLM streams, Council, Group Chat, Deep Research, Autopilot schedules, and Device Center (`V4.stop-all.test.mjs` + packaged `XBot.exe` `F1_stop_all` + `RESTART_RECOVERY`).
- Interactive 8-tab XBot V4 Workspace Deck + 6 persisted execution modes replacing inert `<span>` badges (`packages/report/browser.js`).
- Real partitioned Electron Chromium XBrowser (`packages/report/xbrowser-host.cjs`) with Personal/Work persistence, Private ephemeral scrubbing, SSRF + loopback port allowlist, zero bridge exposure, GL11 human takeover `LEASE_REVOKED`, download quarantine SHA-256, and research source capture.
- Separate `XBot.exe` branded desktop package preserving `ZeBot.exe` and ZeBot profile compatibility (`--brand xbot`, `brand.json`, `ZeBot.chat.v1` + `XBot.chat.v1` import compatibility).
- Real multi-format PDF extraction (`packages/report/pdf-reader.mjs` + `documents.mjs` bounded symlink-safe reader).
- Real Windows `System.Speech` TTS + WAV->STT roundtrip (`packages/voice/dictation.ps1` + `dictation.cjs`, refusing silent English fallback for Arabic when no Arabic TTS voice is installed).
- Independent Mobile AI chat, custom agents, attachments, endpoint validation, and SQLite persistence (`apps/mobile/App.tsx` + `index.ts`) compiled into Android and iOS Hermes `.hbc` bundles.
- Hosted GitHub Actions CI enabled and passing on `astra/**`.
- All critical/high findings from the 12-domain independent adversarial review resolved (see `INDEPENDENT-REVIEW.md`).

## 2. Genuine External & Platform Blockers (Not Bypassed)

| Capability / Gate | Current Classification | Exact Missing Prerequisite |
|---|---|---|
| **Hosted Cloud AI Providers** (OpenAI, Anthropic, Google, xAI, etc.) | Protocol-ready / local live verified (`0%` hosted qualified) | Live authorized cloud provider API keys & paid/entitled developer accounts (zero mandatory cost preserved). |
| **Live External OAuth Connectors** (LinkedIn, Gmail, Notion, GitHub, etc.) | Loopback OAuth2+PKCE verified (`0%` live third-party account) | Registered production OAuth client credentials, developer app approvals, and explicit user authorization on disposable live accounts. |
| **Android Signed APK on Windows Host** | Hermes bundle (`1.70 MB`) + 161/161 Gradle/Kotlin/AAPT2 tasks compiled | Windows `MAX_PATH` (260-char) Ninja C++ object-path limit in `:app:buildCMakeDebug[arm64-v8a]` (`react-native-safe-area-context` codegen path with `LongPathsEnabled=0`) — requires Windows `LongPathsEnabled=1` or Linux/macOS CI runner to finish C++ linking. |
| **iOS Signed IPA & Physical Device Qualification** | Hermes iOS bundle (`1.69 MB`) exported | macOS host with Xcode, Apple signing profile, and physical Android & iOS reference phones (`W35`, `X10`, `W21`). |
| **Arabic Speech Recognition / TTS Voice Pack on Host** | English `en-US` TTS->STT live verified; Arabic amendment logic verified | Windows Arabic speech pack (`ar-SA` SAPI voice + recognizer) is not installed on this Windows machine; `dictation.ps1` now honestly reports `voice_unavailable` instead of falling back to English. |
| **External Zain Build CLI Binary** | Versioned contract & quarantine verified (`inert_brief_only` mode) | External `zain-build` executable is not installed on `PATH`; XBot transparently degrades to writing an inert scoped engineering brief and quarantining out-of-scope edits when verified. |
| **Real Multi-Device Peer Network (LAN/Cloud)** | Local Windows host telemetry (`Abdulaziz win32/x64`) live; peer simulation labeled | Second enrolled physical device on authorized network transport + `W21` / `W27` qualification. |
| **Production Release Conjunction (`W29`, `X19`)** | `BLOCKED` | `W02` Gate B & Gate C, `W04-R10`, `W05-R12`, `W27`/`W28`/`W44` independent accessibility & platform qualification, and external third-party license/redistribution audit before any public distribution. |
