# XBot V4 — Independent Product Reality Audit

- **Repository**: `https://github.com/TheHalfmoon/ZeBot`
- **Audited Implementation Tip**: `8284d5cc46e9e5e4c4f2ea7227afff9f00d0b4c9` (`astra/xbot-v4-implementation`)
- **Corrective Branch**: `astra/xbot-v4-product-completion`
- **Approved Planning Baseline**: `plan/xbot-master-v4` @ `f1ca3ed59e46f913cea61cb836d82682513fedfd`
- **Original Engineering Baseline**: `codex/zebot-engineering` @ `85ae19ed3c205497ad185086beaf1124c8f1fe05`
- **Coverage Denominators Preserved**: `69` work orders, `547` acceptance scenarios, `2,266` requirement links, `10,596` historical coverage records.

## Executive Verdict on Audited Commit `8284d5cc46e9e5e4c4f2ea7227afff9f00d0b4c9`

The previous claim that all eligible XBot V4 engineering work was complete is **REJECTED** by direct source, packaging, runtime, and GitHub CI inspection. Every one of the founder's five critical findings was independently reproduced:

### Finding 1 — Stop All (`packages/report/browser.js:34-38`) — CONFIRMED CRITICAL DEFECT
- Clicking `#xbotStopAll` solely sets `status.textContent = 'Local inhibition active: ...'` in the sandboxed renderer.
- It performs **zero IPC calls**, never reaches `chat-host.cjs`, `chat-worker.mjs`, `controller.mjs`, `openTeam`, `desktopConnection`, browser views, scheduled jobs, or `apps/owner/v4.ts`.
- **Reopened & Targeted in Phase 2**: Wire `op: 'stopAll'` through `preload.cjs` -> `chat-host.cjs` (cancelling voice + XBrowser views/downloads/leases) -> queue-bypassing `chat-worker.mjs` (`controller.mjs`, `openTeam`, `desktopConnection`, `devices`, and durable `v4-runtime.mjs` `V4OwnerExtension.emergencyStop`), returning honest categorized outcomes (`cancelled`, `cancellation_requested`, `already_completed`, `outcome_unknown`) and persisting monotonic `stopGeneration` across restart.

### Finding 2 — XBot Workspace Deck (`packages/report/browser.js:15-30`, `apps/shell/chat-worker.mjs`) — CONFIRMED CRITICAL DEFECT
- All six execution modes (`#xbotModes`) and all three browser partitions (`#xbotBrowserPartitions`) are rendered as inert `<span>` elements with zero click handlers.
- Static import-graph tracing from `packages/report/window.cjs`, `chat-host.cjs`, `apps/shell/chat-worker.mjs`, and `apps/mobile/App.tsx` confirms that **none** of the 18 new V4 implementation modules (`apps/owner/v4.ts`, `packages/providers/{routes,probe,stream}.ts`, `packages/teams/{role-drafts,room-migration,council}.ts`, `apps/connections/{handoff,organization}.ts`, `packages/catalog/index.ts`, `apps/shell/browser.ts`, `packages/devices/board.ts`, `packages/schedules/v4-autopilot.ts`, `packages/voice/v4-amend.ts`, `packages/memory/privacy-center.ts`, `packages/issuer-sandbox/index.ts`, `packages/build-bridge/handoff.ts`, `packages/teach/skills.ts`) were imported by the live desktop worker or mobile UI — they were packaged as unreachable dead files and exercised solely by standalone `acceptance/X*.test.mjs` unit tests.
- **Reopened & Targeted in Phases 2–3**: Unified `apps/shell/v4-runtime.mjs` SQLite-backed worker service wired into `chat-worker.mjs` and real interactive controls in `browser.js`, `studio.js`, `chat.js`, and `documents.js`.

### Finding 3 — XBrowser (`apps/shell/browser.ts`, `packages/report/window.cjs`) — CONFIRMED CRITICAL DEFECT
- `apps/shell/browser.ts` contains pure in-memory TypeScript structures and URL/partition policy helpers.
- The packaged Electron desktop application creates **zero** real browser surfaces (`WebContentsView` / `BrowserWindow` with `session.fromPartition(...)`).
- **Reopened & Targeted in Phase 3**: Implement `packages/report/xbrowser-host.cjs` using real Electron `WebContentsView` surfaces backed by isolated `session.fromPartition('persist:xbrowser-...')` named partitions and ephemeral non-persistent `xbrowser-private-<nonce>` partitions (preserving `session.defaultSession` airgap `blocked === 0`), supporting real web pages, multi-tab navigation, SQLite history/bookmarks/session restore, private zero-residue isolation, human takeover (`before-input-event`), download quarantine with SHA-256 receipts, and traceable research source capture.

### Finding 4 — Regression Evidence — CONFIRMED REPORTING DEFECT
- Historical session evidence combined an initial `929/933` serial run (with 4 contention-induced failures in `W04.test.mjs`, `W05.test.mjs`, and `W12.desktop.test.mjs`) with a targeted `80/80` rerun rather than reporting one clean unsplit serial run on the exact final SHA.
- **Targeted in Phase 5**: Run one single unsplit serial aggregate against the exact final commit SHA on an unloaded host and publish exact pass/fail/skip/duration data in `REGRESSION-RESULTS.md`.

### Finding 5 — GitHub CI (`.github/workflows/plan-to-code.yml`) — CONFIRMED GAP
- `.github/workflows/plan-to-code.yml` restricted `on.push.branches` to `[main]`, so GitHub Actions never executed on `astra/xbot-v4-implementation`.
- **Fixed in Phase 1**: Enabled `branches: [main, 'astra/**']` in `.github/workflows/plan-to-code.yml` (verified zero drift against `node tools/intake/index.ts check --offline`) and verified actual hosted GitHub Actions workflow execution on `origin/astra/xbot-v4-product-completion`.

## Append-Only Reopening Summary

All 19 V4 orders (`X01`–`X19`) plus `W35` and `S02` have been formally reopened in `REOPENED-ORDERS.json` and reclassified in `PRODUCT-STATUS.json` from premature `verified-v4-synthetic` labels to honest baseline states (`SYNTHETIC_ONLY`, `UNIT_TESTED`, `PARTIALLY_INTEGRATED`, `BLOCKED`) prior to corrective vertical integration.
