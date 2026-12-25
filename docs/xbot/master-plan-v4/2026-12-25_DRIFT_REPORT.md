# EGM drift audit · 2026-12-25

## docs/zebot/final-plan/W02.md

* **[High] Intentional deviation** The old suspension is no longer current.
  * Design: W02.md:3 suspends host qualification.
  * Code: docs/zebot/execution/engineering-gates.json:43–45 selects A provisionally.
  * Record: docs/zebot/execution/GATE-CORRECTION.md:48 permits W03 following Gate A.
  * Priority: Restarting W02 would invalidate the sequence for working consumers.
  * Proposed action: Accept deviation. Keep B and C qualification open.

## docs/zebot/final-plan/ARCHITECTURE.md

* **[High] Intentional deviation** The assumed B process layout cannot guide new adapters.
  * Design: ARCHITECTURE.md:27 assumes B for file planning.
  * Code: docs/zebot/execution/engineering-gates.json:45 records A. Both paths were evaluated against labs/owner-spike/zain.ts.
  * Record: docs/zebot/execution/W02-gate-a-selection.json and W02-CANDIDATE-A.md:5.
  * Priority: A second host could create a second writer.
  * Proposed action: Design correction. Keep W05 authoritative behind the existing boundary.

## docs/zebot/final-plan/PRODUCT.md

* **[High] Intentional deviation** The standalone phone path has a restricted sample surface.
  * Design: PRODUCT.md:9 and :24 describe the file picker and conversation experience.
  * Code: apps/mobile/App.tsx:86 limits use to sample data without model, accounts or sending. apps/mobile/index.ts:27 restricts invoice samples.
  * Record: docs/zebot/execution/SESSION.md:3 and :7 keep W35 active.
  * Priority: An export cannot prove ordinary personal data support or pairing.
  * Proposed action: Accept deviation for development only.

## docs/zebot/execution/NUBOBOT-PARITY.csv

* **[High] Missing implementation** A user cannot run the complete mixed-provider scenario through the local Teams dispatcher.
  * Design: NUBOBOT-PARITY.csv:11 and supplemental-orders.json:51–56 require different accounts even on the same provider, plus local execution.
  * Code: packages/teams/desktop.mjs:31 and apps/shell/chat.mjs:94 allow only three local route labels. packages/teams/providers.ts:468 has a separate authenticated contract.
  * Priority: Reading provider fixtures as production inference would invalidate the main product promise.
  * Proposed action: Code change after authorization. Join dispatch paths via X01–X04 without forwarding secrets to the renderer.
