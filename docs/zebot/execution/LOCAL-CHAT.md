# ZeBot 0.10.1-dev · Windows x64

[Packaged source 450879c](https://github.com/TheHalfmoon/ZeBot/commit/450879c5bfb2407da97c87da553d5b882392a49e) · [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51332112314) · [Build instructions](../../../tools/portable/README.md) · [Windows transcript](chat-evidence/windows.txt)

## Launch and scope

Run ZeBot.exe inside the complete portable folder. The Windows development builder verified 2,393 entries against the local manifest. No model weights, installer or provider credentials are shipped. Use disposable test content only. Chats, settings and drafts use local plaintext SQLite in the existing %APPDATA%\\ZeBot\\synthetic-reports development profile. Close ZeBot before removing a build folder. Removing the shared profile separately discards local conversations, settings and reports across builds. Removing ZeBot does not uninstall Ollama or its models.

In the chat composer, choose Ollama on port 11435 and select qwen2.5-coder:1.5b. The existing Ollama listener on 11434 listed no models. The second standalone server used the existing D:\\ollama\\models cache, loopback only and OLLAMA_NO_CLOUD=1. See the build instructions to relaunch it. Connect only to trusted services. Click the plus beside Bots to create a separate assistant with its own model and instructions. History keeps the previous configuration when a route changes.

## Evidence from the packaged executable

The driver operates the rendered controls in hidden Electron windows. It records actual model text. The smoke profile uses a generated identifier under the temporary directory. No real contacts, documents, hosted requests, purchases or credentials were used.

1. [First run](chat-evidence/chat-first.json) · [Configuration](chat-evidence/chat-first-ollama-local.png) · [Streaming](chat-evidence/chat-first-stream.png) · [English](chat-evidence/chat-first-english.png) · [Arabic](chat-evidence/chat-first-arabic.png). The test sampled a country and generated a six-digit code. Ze returned Rome and 651530 and recalled the code on the next turn. It switched languages, renamed the thread, started a new chat, returned, [stopped generation](chat-evidence/chat-first-stopped.png) and [retried in a branch](chat-evidence/chat-first-regenerated.png).
2. [Relaunch](chat-evidence/chat-reopen.json) · [Recovered conversation](chat-evidence/chat-reopen-reopened.png) · [Disconnected](chat-evidence/chat-reopen-disconnected.png) · [Second bot](chat-evidence/chat-reopen-atlas.png) · [Search](chat-evidence/chat-reopen-search.png). The original rendered transcript digest matched. The test disabled the bot route, confirmed sending was unavailable, reconnected by rediscovering the same model and tested an unavailable LM Studio listener. Ollama itself remained running. Ze recalled Italy. Atlas used llama3.2:3b. Returning to Ze restored Qwen. This demonstrates two models on one live provider. Separate providers were tested via protocol fixtures. It does not qualify hosted providers or multi-agent delegation.
3. [Connections](chat-evidence/chat-connections.json) · [Result](chat-evidence/chat-connections-result.png) · [Revocation](chat-evidence/chat-connections-revoked.png). A fixed local stdio server and client discovered report_net, calculated SAR 120.05 for report-02, cancelled a request, revoked, reconnected and revoked again. The owner independently checked the result. The UI cancellation check establishes local cancellation and rejection of late results. It does not prove cessation of work on a remote server.

## Observations and failures

Both models answered the Arabic clear-sky question incorrectly. Arabic UI and text rendering worked. Factual accuracy remains insufficient. Qwen also returned 15.00 for an invoice with a verified SAR 95.00 net. [The independent card](chat-evidence/chat-reopen-invoice.png) is computed separately from the model. The paperclip imports only the visible columns from approved samples. The sample card is scoped to matching rows, fixture identity and independent arithmetic. Arbitrary personal files are disabled.

The earlier [0.9.3 trial](chat-evidence/previous-invoice.json) returned 12.00 and prompted the independent card. [0.9.4 first run](chat-evidence/0.9.4-first.json) and [reopen](chat-evidence/0.9.4-reopen.json) preserve earlier outputs. Image filenames in those older JSON records refer to their own local capture directories. Screenshots published here come from 0.10.1.

Windows development machine, Intel Core i5-13420H, 16 GB class, CPU inference, Ollama 0.40.25, Electron 44.10.1 and Node 26.12.1. Local regression work overlapped testing. The eight distinct requests, including interruption and switching models, showed first visible text at 396, 593, 635, 693, 736, 957, 8832 and 10393 ms sorted. Median 714.5 ms and nearest-rank p95 10393 ms. These measure the first observed text in the rendered controls. There is no controlled cold versus warm launch series.

[Report-only smoke](chat-evidence/desktop.json) recorded 3020 ms for one startup, 377788 KiB sampled Electron working set, 78299136 bytes worker peak RSS and zero blocked renderer network attempts. The final 20 prepare/save IPC pairs measured median 666.5 ms and p95 1021 ms. This excludes chat startup and deliberate local inference traffic. Full machine network traces, idle and physical-device qualification remain open.

## Reproduce and recover

Use the pinned workspace, SDK stage and two local models above. Build and launch with the following commands. Pass the complete folder printed by the builder to chat.py. LM Studio port 1234 was intentionally unused for the unavailable-provider test.

```powershell
node --test --test-concurrency=1 "acceptance/W06*.test.mjs" "acceptance/W08*.test.mjs" "acceptance/W11*.test.mjs" "acceptance/W13*.test.mjs" "acceptance/W30*.test.mjs"
python -I tools/portable/build.py
python -I tools/portable/chat.py <build-folder>
```

All 83 targeted Windows cases passed with zero skips. Keep the existing 170-case historical record separate. The actual CI run passed historical, workspace and MCP jobs. Live models were tested locally. Use --connections after the folder to repeat only the MCP phase. If the worker restarts, reload before modifying the active thread. Keep a separate disposable profile for rollback. Use 761786c for the report-only baseline. A prior app does not understand chat tables.

## COPY-FIRST and remaining work

[Conversation](../../../apps/shell/README.md) · [Provider](../../../packages/teams/README.md) · [MCP](../../../packages/mcp/README.md) · [SDK stage](../../../tools/intake/mcp-sdk/README.md). AUTH-1 applies. The client and server use the pinned SDK source revision and isolated stage with a content digest in the builder. Runtime files and notices stay together. No production distribution approval is implied.

Independent review identified focus drift after worker restart, replay of interrupted prompts, invalid stream data, unbounded context, full draft reads and stale invoice metadata. Regression tests cover stale revisions, concurrent commands, malformed output, interrupted and recovered contexts, small draft responses and forged card metadata. Context now retains a bounded suffix of complete exchanges. The selected conversation still loads all turns when reopened. The app lacks full chat import/export, arbitrary attachments, protected personal storage, complete bot controls and provider billing. Direct local chat is separate from team reservations. The remaining W11, W12, W13, W19, W30 and W46 gates remain active. W14, W31 and W35 retain their prerequisites. All other core and supplemental product obligations remain in the ledger. NB12 remains deferred. No Gate B, Gate C or release claim.
