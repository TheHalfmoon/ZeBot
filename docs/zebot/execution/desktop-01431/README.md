# Windows desktop 0.14.31-dev

[f94fd846](https://github.com/TheHalfmoon/ZeBot/commit/f94fd8468bec83fee4c18ab1dd0e95f76dfa10e1) passed [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51559606987), TypeScript, composition, [67 W12 and W30 checks](memory.txt), report smoke, 2,424 hashes and a [packaged recovery launch](chat-partial-memory.json). The previous [full run](../desktop-01430/README.md) remains the five-launch baseline.

Use node --test --test-concurrency=1 "acceptance/W12*.test.mjs" "acceptance/W30*.test.mjs", python -I tools/portable/build.py and python -I tools/portable/chat.py <package-directory> --partial-memory on Windows.

## Repair missing memories

In Memory, expand Repair missing memories. Save a new encrypted repair file while the profile is healthy. Keep the file private. It contains sealed notes for every bot and visible record IDs and revisions. This does not back up keys or deletion records. Deleting a note does not remove files the user has saved.

If only older data rows were restored, keep the current deletion ledger, installation, DPAPI key envelope and independent head. [English](chat-partial-memory-partial-en.png) and [Arabic](chat-partial-memory-partial-ar.png) warnings expose the repair option. Choose the original repair file. Reuse the W12 sealed codec and reconciliation predicate, and W30 local-only JSON file checks and exclusive publication. Only a missing live row with the current revision and exact digest can return. The selection cannot update the deletion ledger from file contents. Routine expiry and clock reconciliation still apply. The native file limit is 4 MiB with at most 1,024 rows.

[Packaged result](chat-partial-memory-restored.png) recovered a missing correction, kept the untouched note, excluded the deleted note and saved two sealed rows. The Windows test exercises disconnected data copies, clock reversal, scope, search, export, summary, notification and failed authority checks. Repair files and prompts stay out of these receipts. The packaged chooser uses disposable fixture paths. Direct renderer commands cannot read repair data. The owner rechecks the frame before application and release.

This is same-installation repair only. It cannot recover a missing key, rolled-back authority or cross-device state. Retain W04-R10, W05-R12 and independent privacy qualification. An incomplete set cannot replace a backup. Never reset a mismatching ledger to make a file fit.
