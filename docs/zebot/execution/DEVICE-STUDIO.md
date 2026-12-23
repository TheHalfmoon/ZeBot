# Windows desktop 0.12.0-dev

[Application source](https://github.com/TheHalfmoon/ZeBot/commit/c90688c4ce2ce32722608a87a58a22c69d43d29f) · [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51350036506) · [Portable setup](../../../tools/portable/README.md) · [Earlier studio results](LOCAL-STUDIO.md)

Run ZeBot.exe from the complete local portable directory. Use disposable data only. The manifest records 2,414 hashed files. The executable SHA-256 is 1b351de25beb14676416a83b93a685dc52d2eb1a8f71e8290ebbecdb9e029778. This identifies the pinned Electron executable. Verify the full manifest and revision to identify the application. No release installer, credentials, production accounts, personal information or model weights are published.

## Using the build

- In Chat select Ollama on port 11435 and qwen2.5-coder:1.5b. The plus beside Bots offers blank instructions, seven editable role templates and instruction copying. Each new assistant has an independent ID. Select llama3.2:3b for Atlas. Copying instructions grants no private memory, account or permissions.
- In Teams select both contributors and explicitly select Atlas as lead. Start the assignment and inspect each response, reservation and combined answer. The app scrolls to the result. On short windows the sticky dialog heading can cover part of the task field when scrolled. Scroll back to edit it. Parallel scheduling does not imply simultaneous hardware inference.
- The composer accepts up to three text documents totaling 8 KiB. The app quotes numbered lines and matches question words to passages. Inspect those lines before relying on generated numbers. Only the invoice card and controlled MCP calculation independently compute the sample amount.
- In Memory choose bot or shared scope before saving. Entries default to 30 days. Edit, insert or delete explicitly. Windows DPAPI protects a key for stored fact text. Ordinary conversation, team, clipboard and draft copies remain outside this protection. Deleting a memory cannot remove copies already quoted elsewhere.
- In Chat options use Import or export chat. Export displays plain JSON containing title, draft and all turns up to 4 MiB and 10,000 messages. Choose Copy explicitly or select the text. Paste only trusted synthetic data into a connected bot. The import creates a separate conversation with labelled imported turns. Future user requests may send that context to the selected local service. Import itself never runs inference. No sender credentials or routing configuration are accepted. Secret-pattern filtering is incomplete.
- Open Device simulator. Register a test tablet. All tests start disabled. Enable only the desired scope, then select Test. Permission removal and device revocation are separate controls. Every simulated device has a visible ID and fingerprint. Session exit removes registrations. There is no physical transport.

## Reproduction and evidence

[Windows tests](desktop-012/windows.txt) · [Strict source matches](desktop-012/pins.jsonl) · [First launch](desktop-012/chat-first.json) · [Reopen](desktop-012/chat-reopen.json) · [Tool and recovery](desktop-012/chat-connections.json) · [Deletion and transfer](desktop-012/chat-deleted.json)

Use the pinned Windows Node 26.12.1 and the W13 isolated SDK stage from [LOCAL-CHAT](LOCAL-CHAT.md). Test source 0363b5b adds the abrupt exit test to the packaged application revision. The eight-order test command passed 120 tests, zero skips. TypeScript and generated composition checks passed. GitHub intake checks cover historical, workspace and MCP jobs. They do not substitute for platform qualification.

```powershell
$env:ZEBOT_MCP_STAGE = "$env:TEMP/ze-sdk-stage"
node node_modules/typescript/bin/tsc --noEmit
node tools/intake/compose.ts --check
node --test --test-concurrency=1 "acceptance/W06*.test.mjs" "acceptance/W08*.test.mjs" "acceptance/W11*.test.mjs" "acceptance/W12*.test.mjs" "acceptance/W13*.test.mjs" "acceptance/W30*.test.mjs" "acceptance/W19*.test.mjs" "acceptance/W46*.test.mjs"
python -I tools/portable/build.py
python -I tools/portable/chat.py <portable-directory>
```

The packaged driver operates hidden Electron controls, using one isolated synthetic profile over four launches. It supplies a generated Markdown path in place of the native chooser. No actual picker, assistive technology or touch hardware was automated. It checks the literal source quotation, transcript digest and actual model replies separately. It transfers the exported text through the rendered textarea, leaving system clipboard behavior unqualified.

- [Signed simulated preview](desktop-012/chat-first-device.png) yielded SAR 95.00. A worker-restart test shows no permission survives a reused numeric ID. This result is simulation only.
- [Team](desktop-012/chat-reopen-team.png) recorded Ze proposing Thoughts notebook and Atlas proposing Azure Diary. Atlas received both and returned Azure Diary. No external provider or research was used.
- [Document](desktop-012/chat-reopen-answer.png) returned 522449, matching the synthetic line. One earlier model response lost a digit. [Invoice](desktop-012/chat-reopen-invoice.png) shows model output 45.00 versus the controlled calculation of 95.00. The Arabic clear-sky answer was incorrectly violet. Preserve these failures when evaluating model quality.
- The first knowledge reply produced visible text in 1,665 ms and completed in 3,287 ms. This is one observation on this host. Caching, scheduling and model swaps affect it.
- The abrupt-exit test ends a disposable harness during its second synthetic generation. Two restarts preserve the first result, interrupt outstanding work, retain one uncertain hold and never replay the task. This is separate from the packaged orderly restart and W46 external-witness qualification.

## Reuse and verification

AUTH-1 and all prior notices continue. Use [W11 C02/C11/C12](../../../packages/teams/README.md), [W19 Addat and Orcel pins](../../../packages/devices/README.md), [W12 Nod provenance](../../../packages/memory/PROVENANCE.md) and [W30 OpenWorker and Zain adaptations](../../../apps/shell/README.md). The device view directly reuses SimulatedDevices, DeviceOwner and the read-only W06 preview. Template actions seed existing editable bot instructions. W30 transfer reuses the private SQLite transaction, bounded text validation and existing copy control. New transfer validation strips internal metadata on export, rejects routing and receipt fields on import and marks origin locally. Review also caught missing attribution, a page-boundary source warning, an unusable unconfigured import destination, a stale worker retry loop and ambiguous same-name device controls. Regression tests cover the worker and storage boundaries.

The previous parity tool rejected five active scopes. It now checks each declared input against rights.json and the pinned source blob. Supply ZEBOT_SOURCE_ZB, ZEBOT_SOURCE_OC and ZEBOT_SOURCE_AD as Git worktrees and ZEBOT_FILES_<key> as extracted file roots for R005, R011, R023, R024, R029, R032, R040, R074, R191 and R193. R023 must include tools/mcp/policy.py. The limited historical W01 extraction lacked it. Use the pinned Hermes scan instead. Set ZEBOT_REQUIRE_SOURCE=1 and run the following loop. A pin match measures source identity, never product coverage.

```powershell
foreach ($order in 'W11','W12','W13','W19','W30','W46') {
  node tools/intake/parity.ts --order $order --offline
  if ($LASTEXITCODE) { throw $order }
}
```

## Recovery

Resume from the remote engineering branch after verifying status and SESSION.md. Never reset the current checkout to the packaged hash. Preserve the portable folder and the previous evidence. If a build fails, close it and use the previous verified folder with a fresh synthetic profile. Retain memory.active, the referenced profile at its original path, the deletion ledger and budget holds. Never reprovision a missing key or automatically repeat a pending effect.

1. W11 needs credential-backed provider accounts, routing and reconciliation in the desktop owner. Start with packages/teams/providers.ts, preferences.ts and packages/policy/keyring.ts, using loopback contract services. Keep live dispatch and external billing separate. Test bot isolation, stale registry revisions, revocation during generation, usage and fallback disclosure.
2. W12 needs full-store protection, interrupted provisioning recovery and independent rollback evidence. W13 needs authenticated peer binding and separate connector tests. One controlled local peer is exercised here. Catalog numbers confer no implementation or live qualification.
3. W30 still needs file-backed transfer, broader attachment formats, accessibility, large rendered-history timing and independent mobile work. W19 and W46 require protected continuity and physical platform evidence. W14 depends on W11/W13/W30, W31 on W11/W30, W35 on W19/W30/W46. Preserve the complete remaining core and supplemental graph. Gate B and Gate C remain open. No merge or production distribution.
