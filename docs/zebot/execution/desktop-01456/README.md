# Worksheet export

[37 channel and worksheet checks](sheets.txt) and [three file checks](file.txt) passed with Node 26.12.1. The new regression first failed with Invalid sheet operation. Open Follow-ups, Worksheet and choose a saved version. Export creates a new SpreadsheetML XML file with amounts in halalas. The owner reopens the reviewed version, compares its digest and reproduces the preview before exclusive publication. Edited drafts disable export. No Office process is required or launched.

Build with python -I tools/portable/build.py then run python -I tools/portable/chat.py PACKAGE --follow-ups. Verify 3250 and -250 halalas and an Arabic currency heading in the older version, excluding the later 4000 and unrelated conversation draft.

## Verified revisions

The [detached Windows regression](qualified.txt) at 3afa82ae passed 845 tests with no skips. Follow desktop-01444 reproduction with ZEBOT_W36_P8=1. [CI passed](https://github.com/TheHalfmoon/ZeBot/actions/runs/51594741354). In the 100-offer W36 burst the 25-offer batches measured 72.2272 ms p95. Injected timeout reporting took 3.6817 and 36.4285 ms. W25 single submissions still varied above budget at 169.8522 ms. Batched W25 was 52.3878 ms. Keep the unbatched gap and all real-service holds.

The subsequent 8733727b portable package verified 2,460 files. [First launch](chat-task-save.json) saved mixed Arabic and Western digits. [Second launch](chat-task-resume.json) verified an [earlier worksheet version](chat-task-resume-sheet.png), read back its Arabic SpreadsheetML export and excluded the later edit and the unrelated chat draft. [CI passed](https://github.com/TheHalfmoon/ZeBot/actions/runs/51595426914).

[28 additional tests](shares.txt) exercise W38 and W43. Review exposed three problems. W38 now preserves observed expiry after a failed transaction. A hard exit between rollback and its clock write still needs qualification. W43 persists an unseen cancellation and rechecks listening permission at delivery. No message was sent. P4 local enqueue p95 was 8.109 ms on 100 signed fixtures.
