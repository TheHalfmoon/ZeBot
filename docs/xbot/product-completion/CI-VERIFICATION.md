# XBot V4 — Hosted GitHub Actions CI Verification (Finding 5)

- **Workflow File**: `.github/workflows/plan-to-code.yml` (`ZeBot engineering gates`)
- **Finding 5 Root Cause**: On baseline `8284d5cc`, `on.push.branches` only listed `[main]`, so commits pushed to `astra/xbot-v4-implementation` never executed hosted GitHub Actions CI.
- **Resolution**: Updated `.github/workflows/plan-to-code.yml` push trigger to `branches: [main, 'astra/**']` (verified zero intake drift via `node tools/intake/index.ts check --offline`).

---

## 1. Hosted GitHub Actions Runs on `astra/xbot-v4-product-completion` (`ubuntu-24.04`)

| Run ID | Commit SHA | Trigger | Conclusion | Duration | Jobs (`ubuntu-24.04`) | Notes |
|---|---|---|---|---|---|---|
| `51855805392` | `415cdd4` | `push` | **SUCCESS** | `1m 10s` | `intake (mcp)` 37s · `intake (workspace)` 57s · `intake (historical)` 47s | First hosted CI proof after enabling `'astra/**'` |
| `51859078582` | `dc91857` | `push` | **SUCCESS** | `1m 16s` | All 3 matrix jobs passed | V4 runtime + XBrowser + Stop All integration |
| `51861414981` | `afd32a0` | `push` | **SUCCESS** | `1m 9s` | All 3 matrix jobs passed | UI polish + packaged E2E alignment |
| `51863167329` | `3316489` | `push` | **SUCCESS** | `9m 46s` | All 3 matrix jobs passed | Live Council `onToken` fix |
| `51866880940` | `f5ca028` | `push` | **FAILURE** (remediated) | `1m 15s` | `intake (workspace)` failed `W30.actions.test.mjs` (4 tests) | Caught `stopAllTop` closure reference in `actionList()` under `node:vm` |
| `51867517866` | `eadadef` | `push` | **SUCCESS** | `1m 1s` | All 3 matrix jobs passed (`0` failures) | Verified `$('chatStopAll')` fix immediately green |
| `51881718648` | `4a23292` | `push` | **SUCCESS** | `1m 23s` | `intake (mcp)` 40s · `intake (workspace)` 1m 23s · `intake (historical)` 57s | Full hardened code + all 17 evidence docs + screenshots ([Run 51881718648](https://github.com/TheHalfmoon/ZeBot/actions/runs/51881718648)) |

---

## 2. Distinction: Local Windows CI Parity vs. Hosted Linux CI

- **Local Windows (`win32/x64`)**: Runs all `937 / 937` acceptance tests (`0` skipped), Go/Rust native suites, Windows `System.Speech`, DPAPI memory encryption, and packaged `ZeBot.exe` / `XBot.exe` Electron Chromium E2E suites.
- **Hosted GitHub Actions (`ubuntu-24.04`)**: Independently verifies clean offline `pnpm install --frozen-lockfile`, `tsc --noEmit`, `intake check --offline`, `compose --check`, `parity --order W01/W02 --offline`, MCP SDK staging & `W13*`, `W02`, and all Linux-eligible acceptance tests (`854` workspace tests, `17` Windows-only skipped).
