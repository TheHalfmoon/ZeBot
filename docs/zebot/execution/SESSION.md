# Synthetic feature checkpoint

These packages are excluded from production composition. AUTH-1 covers these adaptations. No new external dependencies. Retain the T3 Code license with Zain adaptations and the Nod license and notice with memory. Keep all distribution on hold pending component review.

- W19 C25 core/contract/registry.go at 0b4aef79e66d0433f2479ca5dbef3eeea121d561 blob 60438a6b82eaf2bc0c58f92b79ddea83007b883f → packages/devices/index.ts. Port single-workspace owner, active instance and tombstone checks. No persistent admission or peer proof.
- W46 C26 core/contract/lease.go at 0b4aef79e66d0433f2479ca5dbef3eeea121d561 blob df2e392f4503daa8d62cbc0c757c3b245ca9ede6 → packages/fencing/index.ts. Port sequence, uncertainty and deadline rules, additionally close on clock regression. No external witness.
- W06 C08 apps/web/src/components/chat/zeBot.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29 blob 0e52a2e298bd0743ecdc0d197344629a23be763f → packages/report/index.ts. Reuse the addressed command grammar with the W02 local calculator and bounded file reader.
- W11 C02 apps/server/src/zebot/BotTeam.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29 blob e916bdb02b99d73f0a0c581a411cce4ef8705a9f → packages/teams/roles.ts. Adapt team role separation and routing.
- W11 C11 apps/server/src/modelGateway/ModelRouteBudget.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29 blob f0607d22aab2a858cc37b9eb119a098f1358cf21 → packages/teams/reserve.ts. Move route budget reservation to the owner database.
- W11 C12 apps/server/src/provider/ProviderInstanceRegistry.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29 blob 8909410b571428186042af76563cc30bc6542911 → packages/teams/index.ts. Adapt provider lookup per assigned member.

- W12 uses Nod N03, N04, E06 and the linked redaction and card filters. [Source hashes and obligations](../../../packages/memory/PROVENANCE.md). Keep the Apache license and upstream notice intact. SQLite projections, deletion reconciliation and the separate retention ledger are local synthetic adaptations.
- W13 acquisition only. At SDK commit be37b5cdb5842d3ba256162956489f1fdc06ab3a, client C58 matches f8956c0efa98c2af40471a5b33693c1f1323472b and server C59 matches 05c977f017907ec5f5da59b94da4b0b7f2d97423. Point ZEBOT_FILES_R074 at the scan's files directory. With ZEBOT_SOURCE_AD and ZEBOT_SOURCE_ZB at the recovered checkouts, node tools/intake/parity.ts --order W01 --offline found all three W01 pins plus all listed adaptations. Preserve historical W01 results. No SDK shipped or operation qualified.

## Independent review

A fresh reviewer identified selected excerpts bypassing credential labels and artifact release checks preceding usage validation. Both have regression tests. Budget totals persist across calls within the same owner database. Keep explicit session scoping open. This review covers package logic only.

## Try the synthetic preview

Run `node packages/report/cli.ts en fixtures/report-01.json 2026-12-21` from the repository root on the pinned Node version. Expect a deterministic SAR 95.00 preview. Language code ar selects Arabic display. No network, owner write or external delivery is required.

## Recovery

Keep these packages out of the owner composition until each gate passes. Discard disposable test stores on rollback. Revert the feature commit with its workspace entries and digest changes together. W02 uses the original lock and harness hashes after removing only the recorded importer additions.

## Verification and continuity

Branch `codex/zebot-engineering`. Tested commit `742b7bbfe1de1c3b73419ecbf35c75eda52680f4`. The evidence commit is the first commit adding [session-tests.txt](session-tests.txt), resolvable with `git log -1 --diff-filter=A -- docs/zebot/execution/session-tests.txt`. Use `git show --stat 742b7bb` for the 37 changed files.

Windows, Node 26.12.1 and pnpm 12.14.0. Use the vetted pnpm store. From the repository root run

```sh
pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile
node tools/intake/index.ts check --offline
node tools/intake/compose.ts --check
python -I docs/zebot/execution/check-recovery.py
node node_modules/typescript/bin/tsc --noEmit
node --test "acceptance/*.test.mjs"
```

The final Windows run passed 140/140 with zero skipped. The new packages account for 19 tests. Source recovery validated 1,080 historical cases. No physical rerun. Initial missing-module tests were red. Frozen install restored missing workspace links. The first combined run passed 132/138 with W01 offline install, A and B crash trials and three digest-related checks failing. Restored the historical lock reconstruction in both verifiers. Isolated W01 passed 16/16 and W02 passed 27/27. A subsequent serial run passed 139/140 with candidate B ERR_IPC_CHANNEL_CLOSED at controls.ts line 86. Preserve that intermittent issue for investigation even though the final normal run passed. No clock or timeout threshold was relaxed.

## Next actions

1. Connect the W06 preview to the W05 owner transaction. Bind the source digest, date, language and cancellation to the receipt, reopen independently and exercise crash boundaries.
2. Connect W11 to authenticated workspace sessions with explicit budget lifetime. Verify provider isolation and concurrent reservation under scheduler load. Integrate W12 with the owner and qualify encryption and independent deletion recovery.
3. Review and admit the pinned SDK dependency closure for W13. Test stdio and Streamable HTTP peers with loss and pagination before counting any integrations.
4. Persist W19 enrollment epochs at the owner, verify peer proof, and enforce the binding at dispatch. W46 requires external non-rollback freshness evidence and irreversible owner release. Run dual-boot restore cuts before lifting W04 and W05 limitations.

All six orders remain open. No personal data, live providers, external actions, devices, desktop or mobile distribution, production qualification or release authorized by this evidence. No change to Gate A, B or C.
