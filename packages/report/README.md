# Local synthetic report

Use Node 26.12.1 with the workspace dependencies installed. Run from the repository root. Create a new private directory outside the checkout. This example uses PowerShell.

```powershell
$profileDir = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))).FullName
node packages/report/durable.ts prepare $profileDir invoice en 2028-02-29 fixtures/report-01.json
node packages/report/durable.ts save $profileDir invoice en 2028-02-29 fixtures/report-01.json
node packages/report/durable.ts open $profileDir invoice en 2028-02-29 fixtures/report-01.json
```

Expect SAR 95.00. For Arabic, use `ar` throughout with a new ID. Use `cancel` in place of save to stop a prepared request. After interruption use `recover` with the original arguments. It checks the saved file and never resends a write. A missing or partial result stays unconfirmed. Keep the profile for investigation. Use a fresh ID for an intentional new request.

Each command reopens the trusted W05 profile, including its SQLite owner and separate synthetic witness. The original input, language and date must match on reopening. The JSON file under `reports` alone cannot establish success. The independent reader checks the digest, recalculates totals, and checks the journal, receipt and settled effect. The W05 executor records a recovered receipt reference when a crash interrupted acknowledgement after the artifact was written.

Only the three published synthetic invoices are accepted. Use a dedicated, trusted profile under a single local operator. Do not share it with untrusted writers or expose filesystem arguments over IPC. No personal data, production credential, encrypted storage or external freshness guarantee. Never use these local grants as remote authority.

## Reuse and verification

The preview adapts C08 command handling and W02 calculation. The durable path reuses W05 submit, reserve, dispatch, stop, recordReceipt, reconcile and Reader directly. Preserve the upstream T3 Code notice in apps/owner/notices and labs/owner-spike/notices. New code binds local artifact verification to the owner command. Run `node --test acceptance/W06.test.mjs acceptance/W06.owner.test.mjs` to exercise both paths.

A save reservation expires after 60 seconds. A retry after expiry cancels the unsent request. Choose a fresh ID and preview again. A consumed or uncertain request requires recovery before starting a replacement.

## Windows development desktop

On the same trusted W02 development machine, use pinned Node 26.12.1 and the unpacked W02 Windows x64 Electron 44.10.1 runtime. The executable defaults to the zebot-w02-runtime/electron folder in the system temporary directory. For another trusted, verified installation set ZEBOT_REPORT_ELECTRON to the full executable path. Keep the matching runtime files together. The launcher checks the executable digest only. No installer or updater is provided.

Run `node packages/report/desktop.mjs` for the interactive window. Use Preview, then Save report or Cancel. Report identity includes language, date and number. Open and Recover require those same values. The profile lives under the application data directory in ZeBot/synthetic-reports. The persistent development profile stores results across launches. Preview the bundled sample or use Choose file to select one approved invoice. The picker opens the fixtures directory. Files 01, 02 and 03 yield SAR 95.00, 120.05 and 41.75. The owner checks the selected digest at each operation and returns structured test results without disclosing the source path. Use the same input and language to reopen. The preload binds the current main frame and a private sequence to one document. After 15 minutes idle or a worker failure restart the application, reselect the file and choose Recover.

Run `node packages/report/desktop.mjs --smoke` for a hidden, disposable native UI check covering preview, save, open, recovery lookup, switching to Arabic and cancellation. The crash recovery cut is exercised separately in W06.owner.test.mjs. Use `node --test acceptance/W06.ui.test.mjs` for request validation without Electron.

The renderer adapts OpenWorker O01 (andrewyng/openworker 5cc16c23c8dd9f196f26d341b825fac956fc9e7a, Composer.tsx blob 9240b770551bd3fdebe362fdcf30a166654dacbd) through the W02 view. Retain the [OpenWorker MIT license](../../labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt) and [Electron license](../../labs/owner-spike/ui/notices/Electron-LICENSE.txt). The native input handling preserves the IME guard and turns Enter into preview only. The window adapts W02 main and preload isolation to a single local page. New work covers report controls, request validation and the trusted launcher. Development only. The owner retains a W05 connection only within a single desktop worker. A separate artifact reader checks each result. The local document identity does not qualify production sign-in. Full platform accessibility, supply-chain and release reviews remain open.

## Private report decisions

Preview creates one ten-minute local save proposal. The report card and Details dialog use separate private controller handles for the same local operator. Details shows the account, exact file destination, expiry, revision and operation ID. Pause suspends the proposal and Resume permits a fresh decision. Approve once or Save report authorizes a single bound handback. Reopening a preview or changing the selected sample invalidates old controls. After expiry choose a new number. Recover only inspects an earlier write. After a lost approval reply, check the original result before considering a replacement.

The desktop card adapts OpenWorker InboxItemCard O02 and ApprovalCard O03 at the same revision as O01. The one-time action pair has no standing approval. See [inbox provenance](../../apps/inbox/README.md). Both views share a trusted Windows profile. This scope excludes remote or cross-user access.
