# ZeBot development build for Windows x64

This local, unsigned development folder opens a local conversation with Ze. Open **ZeBot.exe** only in a complete build folder with a successful `manifest.json`. Keep its runtime files and notices together. No separate Node installation, cloud account, administrator rights or installer is needed to run it. No external redistribution or production approval is implied.

See manifest.json for the exact build version and source revision. Select Choose model. Select the server and a discovered model, then save. Start with disposable messages only. ZeBot stores conversations, drafts and bot settings in local SQLite without personal-data protection. Use the plus beside Bots for an independent assistant. Model changes preserve previous chats on their original routes. Use Disconnect in model settings to disable a bot route. Ctrl+K searches messages and Ctrl+N starts a chat.

Use a trusted, already installed Ollama server on loopback port 11434 or 11435, or an LM Studio local server on port 1234. The local service is a separate prerequisite. There are no model weights or API keys in this folder. On a machine with the existing D:\ollama\models cache and Ollama installed, the following PowerShell command sequence starts a standalone service for this session. Skip this if it is already running.

```powershell
$env:OLLAMA_HOST = '127.0.0.1:11435'
$env:OLLAMA_MODELS = 'D:/ollama/models'
$env:OLLAMA_NO_CLOUD = '1'
ollama serve
```

Select Ollama on port 11435 in ZeBot. Stop your standalone terminal server with Ctrl+C when finished. A loopback connection alone does not guarantee the external runtime's own privacy configuration. Avoid remote model proxies.

The paperclip adds rows from one of the three approved invoice samples to the editable draft. No file path or expected answer is sent. Review before pressing Send. Model arithmetic is unverified. Open Invoice reports to use the separate verified workflow. Open Actions to filter commands. Choose English or Arabic and preview a controlled test report. Use Details to inspect the decision, pause, resume or approve once. Save and reopen it with the same report details. History lists the latest 50 local report actions. Filter by sample, report number, date, language or outcome. Reopening a verified save requires the same sample and a fresh receipt check. Use Pending reports with the same sample selected to review a paused report after restart. Cancel a pending preview or recover an interrupted operation. Use only bundled synthetic data. The portable folder includes Electron and Node. Conversations, saved reports and Electron profile data remain on the computer under `%APPDATA%\ZeBot\synthetic-reports`. They are shared by local W06 builds.

## Local MCP connection

Open Connections and allow the local invoice calculator. Check tools, select one sample, and calculate. Revoke access when finished. The bundled peer runs via stdio. Closing ZeBot ends its session. No personal files, hosted accounts or external MCP endpoints are supported here. The desktop build includes the isolated SDK runtime tree and licenses. Keep resources/mcp intact. Development use only.

## Live development verification

Run `python -I tools/portable/chat.py <complete-build-folder>` from this checkout. This local test expects qwen2.5-coder:1.5b and llama3.2:3b on port 11435 and the unavailable-service case on port 1234. It verifies hashes, starts the package twice in a fresh synthetic profile, and writes test-only screenshots and JSON to the printed directory. Inspect generated answers separately from workflow checks. Delete only that disposable test directory after closing the test. The default build test exercises reports without requiring inference.

## Reproduce from the repository

Use the commit in `manifest.json`. Set ZEBOT_MCP_STAGE to the source-verified SDK stage created by tools/intake/mcp-sdk/stage.py and emit.mjs. The builder checks all 2,235 runtime entries against the Windows tree digest before running the application. Build from a clean checkout in the Windows development environment with Python 3.11 or later, Git, the W02 release ZIP under `%TEMP%\zebot-w02-runtime\electron-win32-x64.zip` and the W01 Node directory specified in `tools/portable/build.py`. Run the following from the checkout.

```powershell
python -I tools/portable/build.py
```

Each build creates a fresh folder under `D:\ZeBot-Astra\builds`. The builder selects committed Git objects, verifies both pinned runtimes and starts the actual packaged application with `--smoke` using a temporary report profile. The evidence folder contains screenshots of the start, preview, verified and Arabic views plus `desktop.json` measurements. The manifest lists the tested source commit and SHA-256 file checksums. Only the manifest itself is outside that list. The checksums detect drift against a trusted manifest. They do not authenticate a release.

Run `.\ZeBot.exe --smoke` from the resulting folder to repeat the native test without collecting screenshots. A local `--preview` build explicitly includes uncommitted changes and must not be used as commit evidence.

Close ZeBot before removing the specific build folder. To discard reports separately, first confirm no other build needs the shared synthetic profile, then remove only that profile directory. There is no uninstaller, updater or background service.

## Source and notices

Reuses the W02 Electron runtime and the W06 renderer, launcher checks and owner entry point. The bootstrap supplies bundled Node and resolves the two generated workspace imports to local package files at build time. The remaining runtime source bytes come from the checkout or the selected commit as indicated by the build mode. No pnpm links, donor install scripts or downloads are used.

Keep the Nod license and notice in resources/app/packages/memory and the source trace in resources/app/apps/shell. Keep Electron's LICENSE and LICENSES.chromium.html at the folder root, Node's LICENSE in resources/node, the OpenWorker and Electron notices under resources/app/labs/owner-spike/ui/notices, and the T3 Code and Effect notices under resources/app/labs/owner-spike/notices. See resources/app/packages/report/README.md for source adaptations. Dependency and distribution qualification remains open.

## Local studio

Configure Ze and another bot on the standalone server. Open Teams, check contributors, explicitly choose a lead and enter an assignment. The lead receives the task and each contribution. Review individual responses and the combined answer. Cancel from Teams or disconnect a participating route. Sequential mode runs independent contributions in order before synthesis. Reopen Teams to find recent results.

Direct and team calls share a conservative allowance of 2,000,000 units per bot per UTC day. Each call reserves serialized input bytes plus 2,048 maximum output tokens. These accounting units do not measure actual token usage or price. Uncertain calls remain reserved across days.

Use Memory to explicitly save, correct or remove synthetic facts. Select one bot or shared visibility. Entries expire after 30 days by default. A separate Windows DPAPI key protects stored memory text. Inserting a fact into a draft copies it into ordinary unencrypted chat storage. Deleting the fact leaves those copies in place.

The plus near the message box accepts up to three UTF-8 test documents totaling 8,192 bytes. Review and remove files before insertion. Drafts and sent messages retain the quoted text. Clear the draft or delete the conversation to remove that copy. Never select sensitive files. Model answers may be wrong. Only the separate locally calculated invoice card verifies a total.

Use the plus beside Bots for bilingual starter instructions or a copy of another assistant’s instructions. Choose a server and model explicitly before saving. Each new assistant receives its own ID, with no copied memory or permissions.

Open Chat options and choose Import or export chat to review the current transcript as JSON or paste a trusted ZeBot export. Only explicit copy writes to the system clipboard. The transfer contains all messages, draft and title in plain text (4 MiB and 10,000 messages maximum). Import creates a new chat with the selected bot. The export excludes account configuration, bot instructions, picker paths, team grants and verification receipts. Screening catches some common secrets. Message text can still contain credentials. Never transfer sensitive data. Untrusted chat content can still influence future replies. Review it before using the model.

Device simulator is a local W19 training interface. Register up to 12 synthetic devices and explicitly allow each test. Status, a local bell counter and a verified read-only sample invoice preview are the only tests. Revoking a peer clears its permissions. Restart discards all simulated peers. No physical device is contacted.

## Specialist studio and team decisions

Open the plus beside Bots for 43 editable starting points. The request field proposes a role using local text matching. Review the instructions and local model before saving. A suggestion grants no tools or permissions. The edit screen can pause a specialist or compare stored versions. Restoring creates a new revision and chat. History and drafts remain on their original routes. Never enter secrets in instructions or task descriptions.

Teams opens in Smart. Write the task and select Suggest a team to preview the mode, lead and individual assignments. Quick makes one local call. Team uses separate contributions followed by synthesis. Council adds a critique before reconciliation. The lead sees all submitted answers. Verify generated claims independently. No automatic research, external tools or background runs occur. Review the participant list and output cap before choosing Start task.

Use the field below a completed answer to retain its team and task. Saved workflows restore a draft only. The original configuration must still match. Removing a workflow removes the shortcut and leaves local task history intact. A changed team needs a new review.
