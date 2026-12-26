# XBot V4 — Clean Unsplit Serial Regression Results (Finding 4)

- **Exact Tested Commit SHA**: `33750ba08af948e6161d1e3950960d98f112e845`
- **Branch**: `astra/xbot-v4-product-completion`
- **Host Environment**: Windows 11 (`win32/x64`), Node `v26.12.1`, pnpm `12.14.0`, Go `1.27.5`, Rust/Cargo, Python `3.14` (unloaded host — zero competing builds).
- **Methodology**: **ONE SINGLE UNSPLIT SERIAL AGGREGATE** (`node --test --test-concurrency=1` over all `132` sorted `acceptance/*.test.mjs` files). No split reruns were combined.

---

## 1. Exact Single-Run Regression Summary (`33750ba08af948e6161d1e3950960d98f112e845`)

| Check / Gate | Command | Result | Exact Metrics |
|---|---|---|---|
| **Unsplit Serial Acceptance Suite** | `node --test --test-concurrency=1 <all 132 acceptance/*.test.mjs>` | **PASS (`exit 0`)** | **`937` tests · `937` pass · `0` fail · `0` cancelled · `0` skipped · `0` todo · `1,163,853.28 ms` (`19m 23.9s`)** |
| **Intake Supply-Chain Check** | `node tools/intake/index.ts check --offline` | **PASS (`exit 0`)** | `profile: "synthetic"`, `13` workspace packages, `closure: 4` |
| **TypeScript Typecheck** | `pnpm exec tsc --noEmit` | **PASS (`exit 0`)** | `0` errors across all workspace packages |
| **Composition Determinism** | `node tools/intake/compose.ts --check` | **PASS (`exit 0`)** | `ok: true`, zero startup side effects, digest pinned |
| **Intake Parity (`W01` & `W02`)** | `node tools/intake/parity.ts --order W01/W02 --offline` | **PASS (`exit 0`)** | Both `W01` and `W02` exited `0` |
| **Native Go Binding (`W03`)** | `native/binding`: `go test ./...` | **PASS (`exit 0`)** | `ok zebot/native/binding 2.713s` |
| **Native Rust Codec (`W03`)** | `native/codec`: `cargo test` | **PASS (`exit 0`)** | `2/2` vector tests passed (`lossless_integer_strings`, `shared_vectors_match_the_rust_decoder`, `0.21s`) |
| **Master Plan V2 Validator** | `python -I docs/zebot/master-plan-v2/validate.py` | **PASS (`exit 0`)** | `302` features, `46` orders, `410` scenarios, `76` units, `22,446` inventory rows |
| **Master Plan V4 Validator** | `python -I D:\ZeBot-XV4\docs\xbot\master-plan-v4\validate.py` | **PASS (`exit 0`)** | `69` orders, `547` cases, `2,266` requirement links, `214` source rows, `10,596` coverage records |

---

## 2. Reconciliation of Prior Baseline Claim (Finding 4)

- **Baseline claim (`8284d5cc`)**: Reported `933` passing tests by combining an earlier `929/933` serial run with targeted reruns.
- **Root cause identified & eliminated**: Earlier `929/933` failures were transient SQLite file-lock (`EPERM` on Windows `rmSync` before `close()`) and CPU-load timing timeouts during concurrent runs.
- **Current verified clean aggregate (`33750ba0`)**: Added `4` new end-to-end integration tests (`V4.stop-all.test.mjs`, `V4.runtime-integration.test.mjs` [3 tests], `V4.mobile-journey.test.mjs` -> `937` total tests across `132` files) and passed **937 / 937 (100.0%)** in one single uninterrupted serial pass with **0 failures and 0 skips**.
- **Linux Hosted CI Parity (`ubuntu-24.04`)**: Hosted GitHub Actions splits `acceptance/*.test.mjs` across 3 matrix jobs (`historical`, `mcp`, `workspace`) and skips `17` Windows-specific tests (DPAPI/Windows SAPI/portable `.exe` checks) explicitly guarded with `{skip: process.platform !== 'win32'}`. On Windows, all `937` run and pass (`0` skipped).
