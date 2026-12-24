# ZeBot on this phone

## Disposable Android generation

Run from the repository after every offline Android prebuild, using the disposable Expo project root for EXPO_STAGE.

    node tools/mobile/prepare.ts --offline --verify-manifest EXPO_STAGE/android/app/src/main/AndroidManifest.xml
    node tools/mobile/debug-overlays.ts EXPO_STAGE --apply
    node tools/mobile/debug-overlays.ts EXPO_STAGE --check

The correction reuses the blocked permission rule in app.json in both Expo debug overlays and disables cleartext. Unrecognized templates stop before replacement. Re-run after regeneration. Local Metro over cleartext is outside this offline configuration. Do not infer installed permissions from these source files. Reviewed locks, merged manifests, native qualification and devices remain required.

## Managing saved work

In Work, select Pinned only to narrow the current search. Select Delete on one entry, then Keep or Delete entry. This adapts the PocketPal P02 delete flow to the existing role-scoped SQLite revision check. Deletion also removes the pin. Other entries, drafts and invoice results stay in place. Finish or cancel an edit before deleting its entry. Leaving the tab, typing in search or backgrounding the app dismisses confirmation. This removes the live entry from this profile. Copies in backups may remain.

## Finding saved work

Work searches saved notes and amount entries in the selected local role. Queries remain in memory and clear on background, role change or erasure. The language choice persists per profile. Existing profiles start in English until changed. Adapted N04 fold from [W12](../../packages/memory/PROVENANCE.md), Nod memory-tree.ts blob 9c931c187a01771808096b44796dd5133262f2b8, copyright 2026 n8n GmbH. Added Arabic mark handling. Preserve [license](NOD-LICENSE.txt) and [notice](NOD-NOTICE.txt).


The W35 development client opens a local conversation without pairing, sign-in, model weights or Build. Use synthetic data only. This build has one local profile. Ze and Personal assistant have separate conversations. Choose العربية for Arabic controls.

- **Conversation** saves a draft as you type. Save note keeps the text here. Total SAR accepts signed amounts in Latin or Arabic digits. The optional amount after `=` is the spending limit. Try `70 − 5 + 30 = 100` for SAR 95.00 and 5.00 left. Edit to `٧٠ − ٥ + ٣٠ + ٨ = ١٠٠` for SAR 103.00 and 3.00 over. Inputs have at most two decimal places. This is integer arithmetic on typed amounts. No extraction, exchange rate or inference is implied.
- **Work** shows pinned entries first. Choose Pin… or Unpin… on a saved entry. Review the entry and assistant in Needs you, then confirm or cancel. Work displays the local result with the entry number and revision after a successful readback. Edit reopens the original entry. Clear conversation removes its entries, pins and draft after confirmation. Each role supports 100 entries and a draft of 2,048 UTF-16 code units.
- **Needs you** states that background warnings and approvals are unavailable. App startup does not request microphone, notification or account permission. No model, file picker, remote controller or outbound messaging route is connected.

## Local invoice and frame review

In Conversation, choose an assistant. Choose one of three sample invoices to fill a blank draft. You can also explicitly paste the full contents of fixtures/report-01.json, report-02.json or report-03.json, including the final newline. Choose Attach draft to store the selected invoice under that local role. Work shows the rows, gross amounts and discounts before calculation. Stop retires the pending task and remains in effect after reopening. Calculate and save here writes the report and checks a separate database read before displaying the verified result. Open Work after restart to see the recalculated check and source digest. Remove the result to attach a new invoice. Clearing a conversation removes its invoice too.

The app uses explicit text input. It never opens a file picker or reads the clipboard automatically. No OCR, account linking or model is involved. The draft and result use ordinary local app storage. Use only the reviewed samples. The saved date uses the phone’s local calendar at attachment. Changing the display language changes labels and amounts without rewriting the saved report.

Work also offers a synthetic 1.250-second frame. Select crop previews the permitted central region for the selected local role. Mark for local review checks the recipient and revision again and marks the crop only on that screen. Switching roles, leaving the tab or suspending the app discards the selection. This fixture has no native video decoder, screen capture or sharing surface.

## Local state and validation

The Expo entry is `main.tsx`. `App.tsx` opens the local SQLite database. A synchronous conditional update checks the last serialized state for the profile before publishing an edit. Failed writes preserve the prior committed view. The revision survives erasure to reject stale writers. Receipts returned by `localPhone.apply` describe a committed local save only. The database is ordinary application storage. Do not infer encryption, anti-rollback protection, secure erasure across backups or authenticated account switching.

The supported app intent is a local change to Work. It reuses the P01 review screen, P02 role and draft scope, and P06 commit-before-publish rule. Each explicit preview creates a fresh native Expo UUID v4 handle and verifies it through expo-secure-store 58.0.4. Only that opaque value is stored there, with device-only unlocked accessibility on iOS. The handle is paired in memory with the exact preview object, profile, role, entry, revision and intended pin state. Confirmation consumes the preview once, rechecks foreground and handle, conditionally updates SQLite and reads the result back. The last opaque handle may remain in secure storage until overwritten. It has no authority after dismissal, role change, suspension, notification response or restart. A missing handle blocks confirmation. A new explicit preview can issue a new handle. Note editing requires no handle.

The separate `reviewChannel` contract rechecks device, epoch, request, summary and revision for local edits. A serialized notification cannot supply a live review. Remote integration would require a trusted online key and membership check and an atomic owner-side consume. No native pairing, intent receipt from another app, notification delivery or scope expansion is qualified here.

Run `node --test acceptance/W35.test.mjs` from the repository root with Node 26.12.1. The adapter executes the same SQL in Node SQLite, including a child exit without a database close. In the isolated mobile workspace run `node node_modules/typescript/bin/tsc --noEmit`. Synthetic checks do not replace native permission checks, screen-reader traces, physical-device runs, SDK and lock review or a production security review.

## AUTH-1 source record

The invoice port adapts W06 [calculateReport and verifyReport](../../packages/report/index.ts), including the Zain integer calculation. Retain the [T3 Code notice](../../labs/owner-spike/notices/T3-Code-LICENSE.txt). The mobile bundle contains the three reviewed synthetic input strings and their W06 SHA-256 pins. Exact string comparison identifies either the LF or CRLF serialization. The application calculates each row separately and independently checks aggregate gross minus discounts and all citation fields when reading persisted data. The Node acceptance observer uses W06 directly against the original fixture bytes. No new dependency or native permission is needed.

[PocketPal AI](https://github.com/a-ghorbani/pocketpal-ai/tree/d09af07c93bd8af8fba44236ccb39ba0e63be79e) at `d09af07c93bd8af8fba44236ccb39ba0e63be79e`. Verified the three Git blobs against the final plan SOURCE-LOCK.csv before adaptation.

| Unit | Upstream path and Git blob | Changes |
| --- | --- | --- |
| P01 | `src/screens/ChatScreen/ChatScreen.tsx` · `a0ea6006b079cda0c4a76a6b464cf2b1af531fee` | Adapted the active assistant and composer interaction to explicit local save actions in App.tsx. |
| P02 | `src/store/ChatSessionStore.ts` · `9a27b83c70c859a7fbf4ffe1788801648e1dae54` | Adapted saveDraft, getDraft, clearDraft, deleteSession and setActivePal to persistent, profile-scoped role threads. |
| P06 | `src/store/PalStore.ts` · `2e11b639eadb829632858a5b455b0e98f77f0d68` | Reused the updatePal rule of publishing a selected record only after storage succeeds. Fixed local roles replace remote profiles. |

Reviewed adjacent ChatScreen.test.tsx, ChatSessionStore.test.ts and PalStore.test.ts at that commit. The local tests cover draft cleanup, interrupted edits, isolated role changes and persistence failure. Upstream suites were not executed. No PocketPal brand assets, model weights, voice entitlements, server keys, storage namespace, MobX, WatermelonDB or llama.rn were imported. P03–05, the Orca audience binding and physical controller work remain outside this local editor. Keep public redistribution on hold pending unit review.

## PocketPal MIT notice

MIT License

Copyright (c) 2024 Asghar Ghorbani

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
