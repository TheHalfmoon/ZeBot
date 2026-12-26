# XBot V4 — XBrowser Qualification Report (Finding 3 & Journey 6)

- **Implementation**: `packages/report/xbrowser-host.cjs` (Electron main-process partitioned Chromium host) + `packages/report/browser.js` (renderer UI) + `apps/shell/browser.ts` (policy model)
- **Tested Binary**: Packaged `XBot.exe` (`33750ba08af948e6161d1e3950960d98f112e845`)
- **Evidence Receipt**: `docs/xbot/product-completion/e2e-receipt.json` (`J06_xbrowser`, `J05_connections`, `J07_deep_research`, `F1_stop_all`, `RESTART_RECOVERY`)

---

## 1. Architecture & Isolation Boundaries

- **Real Chromium Surfaces**: Each tab spawns a hardened Electron `BrowserWindow` (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, `devTools: false`, zero preload script, `setWindowOpenHandler(() => ({action: 'deny'}))`).
- **Default Session Airgap Preserved**: XBrowser NEVER uses `session.defaultSession`; every tab uses an explicit isolated Electron partition via `session.fromPartition(...)`:
  - `personal` -> `persist:xbrowser-personal` (durable cookies/storage/history/bookmarks)
  - `work` -> `persist:xbrowser-work` (durable, separate from `personal` — used for OAuth handoff)
  - `private` -> `xbrowser-private-<randomNonce>` (ephemeral in-memory only; zero SQLite persistence; `scrubPrivatePartition()` clears cache/storage/cookies AND deletes downloaded private files on both `closeTab`, native `win.on('closed')`, and app shutdown).
- **SSRF & Loopback Protection**: `webRequest.onBeforeRequest` enforces `isBlockedIpOrHost` across **all `resourceType`s** (blocking `file://`, `javascript:`, `data:`, RFC1918 private IPv4, link-local `169.254.0.0/16`, CGNAT `100.64.0.0/10`, IPv6 ULA/link-local/`::1`/`::ffff:*`, and arbitrary localhost ports). Loopback HTTP is strictly allowlisted by explicit port (`XBOT_TEST_WEB_URL` and dynamic local OAuth test port only — local Ollama `11434`/`11435` and LM Studio `1234` are **blocked**).

---

## 2. Verified Packaged Runtime Capabilities (All Passed on `XBot.exe` `33750ba0`)

| Requirement | Verification Result | Recorded Receipt Value |
|---|---|---|
| Open real approved web pages & navigate | **PASS** | Loaded `/page1` -> navigated to `/page2` (`title: "XBot Controlled Page Two"`). |
| Multi-tab + Back / Forward | **PASS** | `backUrl: ".../page1"`, `fwdUrl: ".../page2"`, 5 concurrent tabs managed & stopped cleanly. |
| Zero preload / bridge leakage into web pages | **PASS** | `personalHasBridge: false`, `privateHasBridge: false`. |
| Non-empty real Chromium rendering | **PASS** | `previewNonEmpty: true` via `webContents.capturePage()`. |
| Separate profile cookie & storage isolation | **PASS** | `privateSawPersonalCookie: false` (Personal partition storage invisible to Private partition). |
| Durable persistence across full restart | **PASS** | `personalStoragePersisted: true`, `durableHistoryCount: 11`, `durableBookmarkCount: 1`. |
| Private browsing zero residue across restart | **PASS** | `privateZeroResidue: true` (zero cookies/localStorage, zero history entries, private downloads scrubbed). |
| GL11 human takeover & agent lease revocation | **PASS** | `takeoverRevoked: true`, subsequent agent-initiated `navigate` (`actor: 'agent'`) rejected with `LEASE_REVOKED` (`leaseRevokedBlocked: true`). |
| Forbidden scheme & local SSRF rejection | **PASS** | `blockedFile: true` (`file:///C:/Windows/win.ini`), `blockedOllamaSsrf: true` (`http://127.0.0.1:11435/api/tags`). |
| Quarantined downloads with SHA-256 | **PASS** | Downloaded `xbot-sample.txt` to isolated quarantine folder with `status: "quarantined_ready"` and `sha256: "52ab4922488fc0d61e420aeb75387984e8e05205c92e829f12791332ce659560"`. |
| Research source capture | **PASS** | Both `/page1` and `/page2` captured with SHA-256 digests and synthesized into a cited Deep Research report (`J07_deep_research`). |
| Emergency `Stop all` cancellation | **PASS** | `Browser tabs stopped: 5`, all active leases revoked, active downloads cancelled. |
