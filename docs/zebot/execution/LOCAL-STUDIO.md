# ZeBot 0.11.1-dev on Windows x64

[Packaged revision](https://github.com/TheHalfmoon/ZeBot/commit/5182ac8c64dedabd1ef6e9459a87bc1f8bb0a595) · [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51344843733) · [Local setup](../../../tools/portable/README.md) · [Earlier evidence](LOCAL-CHAT.md)

This build uses disposable test data. Do not enter real personal information. Run ZeBot.exe from the complete portable directory. Keep the Node runtime, isolated SDK stage, provenance files and notices together.

## What the packaged workflow checks

1. Select Ollama on port 11435 with qwen2.5-coder:1.5b. Chat in English and Arabic, stop, branch and reopen. Create Atlas on llama3.2:3b. Return to Ze and check that its selection is unchanged.
2. In Teams select Ze and Atlas. Explicitly appoint Atlas as lead. Both receive the assignment independently. Atlas receives the two replies and returns one answer. The fixture produced BluBook and Azure Diary, then Azure Diary. The app recorded a running state, completion for each call and the result. This demonstrates local collaboration. It does not measure the quality of a review or simultaneous hardware inference.
3. Select a temporary Markdown file through the document controls. The hidden driver substitutes only the native chooser's file selection. It writes a fresh file and exercises the ordinary-file reader, preview, explicit draft insertion and real inference. The latest response and line 2 both contain 244826. Earlier build bde8957 returned 47714 for 477141. The UI now shows lexical matches and warns on missing numeric groups. These are user-editable message quotes. The comparison covers up to three lines and the first 8,192 response characters. There is no authenticity or comprehensive correctness guarantee.
4. Add a bot-specific memory, correct it and close. Verify the document transcript digest, team answer and correction after restart. Delete the entry, use the local MCP peer and verify removal after another restart. Consent is explicit. The packaged peer has one approved sample calculation. The catalog counts remain unchanged.
5. The model returned 25 for the invoice. The independent calculation produced SAR 95.00. Llama answered white for the clear-sky question in Arabic. Keep both failures in the record. Interface checks and inference accuracy are separate.

[First launch](studio-evidence/chat-first.json) · [Team and document](studio-evidence/chat-reopen.json) · [Recovery and MCP](studio-evidence/chat-connections.json) · [Deletion](studio-evidence/chat-deleted.json)

## Engineering evidence and constraints

The six-suite Windows command below produced 101 passes, no skips or failures in a development checkout while the final changes were being integrated. The document comparison tests also passed separately. TypeScript, composition and strict offline W30 donor checks passed. GitHub checks for the packaged revision cover workspace, MCP and historical intake. The hidden Windows workflow does not establish native picker accessibility, mobile behavior or physical-device qualification.

```powershell
# From repository root with the pinned toolchains and SDK stage from LOCAL-CHAT.md
$env:ZEBOT_MCP_STAGE = "$env:TEMP/ze-sdk-stage"
node node_modules/typescript/bin/tsc --noEmit
node tools/intake/compose.ts --check
node --test --test-concurrency=1 "acceptance/W06*.test.mjs" "acceptance/W08*.test.mjs" "acceptance/W11*.test.mjs" "acceptance/W12*.test.mjs" "acceptance/W13*.test.mjs" "acceptance/W30*.test.mjs"
python -I tools/portable/build.py
# Use the directory printed by build.py
python -I tools/portable/chat.py <build-folder>
```

The new W30 chat projection uses the last 50 turns, exclusive backward paging and absolute retry indices. It copies a branch prefix inside SQLite. A separate bounded query feeds model context. A 106-turn regression exercises cross-page branching. This is separate from the older 100k event projection benchmark. Measure large rendered conversations and thread lists separately.

Independent review found a lifetime lockout, ambiguous lead selection, disconnection during queued work and interrupted provisioning risks. Production local adapters now reserve after discovery, share daily usage, keep uncertain holds and reject clock reversal across days. Disconnect cancels an affected team. W05 binds storage to its absolute path, so moving a provisioned store failed the Windows memory tests. The corrected implementation uses a stable path and publishes the active pointer atomically under the exclusive chat owner. W12 tests cover stale revisions, key loss, bot boundaries and deletion. Full-profile rollback, lost pointers, orphaned first-use directories and secure erasure across backups remain open. Chat, team output and draft copies remain ordinary local SQLite data.

## Reuse and recovery

AUTH-1 continues. Reuse [W11 C02/C11/C12](../../../packages/teams/README.md) for the owner, local providers and reservations, [Nod memory](../../../packages/memory/PROVENANCE.md) for explicit facts and secret-shape screening, [OpenWorker and Zain composer](../../../apps/shell/README.md) for the UI and paging, W06 reader and bridge for document selection, and the [existing SDK stage](../../../packages/mcp/README.md). New glue handles owner-bound focus, team steps, explicit quotation and review. Keep existing licenses and notices. No redistribution or production approval.

Resume on codex/zebot-engineering. Preserve existing profiles and evidence. To roll back, close the app and launch the earlier verified folder with a separate disposable profile. Keep the entire memory directory, active pointer and deletion ledger at their original paths. Never move an owner database to bypass quarantine. Do not replay interrupted calls.

W11 still needs full role and account controls, hosted provider qualification, usage reconciliation and dependent delegation. W12 needs protected storage and independent rollback evidence. W13 needs identity, additional peers and per-connector tests. W30 needs controlled import/export, further document types and rendered accessibility qualification. W19 and W46 retain device consent, continuity and recovery gates. Keep W14 behind W11/W13/W30, W31 behind W11/W30, W35 behind W19/W30/W46. Continue the independent mobile chain. All remaining engineering and supplemental requirements remain active. Gate B, Gate C and production release are open.
