# ZeBot on this phone

The W35 development client opens a local conversation without pairing, sign-in, model weights or Build. Use synthetic data only. This build has one local profile. Ze and Personal assistant have separate conversations. Choose العربية for Arabic controls.

- **Conversation** saves a draft as you type. Save note keeps the text here. Total SAR accepts signed amounts in Latin or Arabic digits. The optional amount after `=` is the spending limit. Try `70 − 5 + 30 = 100` for SAR 95.00 and 5.00 left. Edit to `٧٠ − ٥ + ٣٠ + ٨ = ١٠٠` for SAR 103.00 and 3.00 over. Inputs have at most two decimal places. This is integer arithmetic on typed amounts. No extraction, exchange rate or inference is implied.
- **Work** shows pinned entries first. Choose Pin… or Unpin… on a saved entry. Review the entry and assistant in Needs you, then confirm or cancel. Work displays the local result with the entry number and revision after a successful readback. Edit reopens the original entry. Clear conversation removes its entries, pins and draft after confirmation. Each role supports 100 entries and a draft of 2,048 UTF-16 code units.
- **Needs you** states that background warnings and approvals are unavailable. App startup does not request microphone, notification or account permission. No model, file picker, remote controller or outbound messaging route is connected.

## Local state and validation

The Expo entry is `main.tsx`. `App.tsx` opens the local SQLite database. A synchronous conditional update checks the last serialized state for the profile before publishing an edit. Failed writes preserve the prior committed view. The revision survives erasure to reject stale writers. Receipts returned by `localPhone.apply` describe a committed local save only. The database is ordinary application storage. Do not infer encryption, anti-rollback protection, secure erasure across backups or authenticated account switching.

The supported app intent is a local change to Work. It reuses the P01 review screen, P02 role and draft scope, and P06 commit-before-publish rule. Each explicit preview creates a fresh native Expo UUID v4 handle and verifies it through expo-secure-store 58.0.4. Only that opaque value is stored there, with device-only unlocked accessibility on iOS. The handle is paired in memory with the exact preview object, profile, role, entry, revision and intended pin state. Confirmation consumes the preview once, rechecks foreground and handle, conditionally updates SQLite and reads the result back. The last opaque handle may remain in secure storage until overwritten. It has no authority after dismissal, role change, suspension, notification response or restart. A missing handle blocks confirmation. A new explicit preview can issue a new handle. Note editing requires no handle.

The separate `reviewChannel` contract rechecks device, epoch, request, summary and revision for local edits. A serialized notification cannot supply a live review. Remote integration would require a trusted online key and membership check and an atomic owner-side consume. No native pairing, intent receipt from another app, notification delivery or scope expansion is qualified here.

Run `node --test acceptance/W35.test.mjs` from the repository root with Node 26.12.1. The adapter executes the same SQL in Node SQLite, including a child exit without a database close. In the isolated mobile workspace run `node node_modules/typescript/bin/tsc --noEmit`. Synthetic checks do not replace native permission checks, screen-reader traces, physical-device runs, SDK and lock review or a production security review.

## AUTH-1 source record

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
