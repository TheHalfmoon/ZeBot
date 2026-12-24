# W46 disconnected continuity fixture

Use a separate trusted SQLite witness and secret, one row per workspace. Provision the initial owner key only through trusted setup. Never create a new record on recovery. The owner signs the exact UTF-8 statement with its Ed25519 key. Use the actual recovered local checkpoint when signing, including its full authority digest. Never substitute the witness state for a stale local snapshot. A read is diagnostic only.

1. Sign consume for floor plus one. Dispatch once only after the commit returns. Lost replies leave a pending hold. Reconcile independently, then sign settle with the updated state digest. No effect replay on restart.
2. Freeze against the exact target key. Neither host can consume. A signed correction while frozen advances the sequence and invalidates earlier release proofs. Reconfirm the revised digest.
3. Release is permanent for that epoch. After release the sole transition is target-signed acceptance against the released checkpoint. Require an independently reconciled matching snapshot at the target before signing. Acceptance increments the ownership epoch. There is no timeout promotion.

## Source trace

- Adapt apps/owner/store.ts Witness and Store.transaction for HMAC over exact serialized records, SQLite WAL, FULL synchronous commits, pending markers and immediate write locks.
- Addat C26 at 0b4aef79e66d0433f2479ca5dbef3eeea121d561, core/contract/lease.go blob df2e392f4503daa8d62cbc0c757c3b245ca9ede6 supplies LeaseWindow and monotonic session checks in index.ts. Expiry cannot transfer ownership.
- Zain C14 at dac15f2df131f5e6c1074fd84d999c76ee749e29 EffectOutbox.ts blob c20a76125e06431a708ad635eb47947e5add8069 informed commit before dispatch. Orcel C18 at de38c940dab9c067828168f4408f14f3dda63654 crates/orcel-jobs/src/lib.rs blob 3abf0ce2a627941716053beeb9ecabf8129210b8 informed unknown outcome quarantine. Both are behavioral references only.
- Signed per-workspace transfer and checkpoint binding are new integration using Node crypto. Preserve W05 attribution and the Addat provenance under AUTH-1. No new runtime dependencies.

The synthetic witness assumes independent trust in the file, provisioning path and secret. Its MAC cannot detect restoring an older valid witness file. This fixture does not verify remote receipts, supply protected hardware, intercept the live W05 dispatch path or qualify W04-R10 and W05-R12. Keep real profiles disabled pending protected service integration and independent review.

## Offline W05 snapshot check

Use Node 26.12.1 and run `node --test acceptance/W46.test.mjs`. The rollback test copies a closed synthetic W05 database and its local witness together, advances the original journal, and reopens the separate W46 witness at each transfer cut.

The trusted coordinator starts with an independently reconciled, closed W05 profile. Keep both files quiescent throughout the check. Use `ownerSnapshot({database,witnessDirectory}, workspace)` on the original for provisioning. It reuses W05 Witness.read, Reader.verifyJournal and the checks in apps/owner/index.ts witnessSnapshot. It binds the final local witness record to the exact SQLite image, including committed WAL pages. Use exact copies in a private synthetic fixture. Vacuuming, exporting or rebuilding a logically equivalent database may change its digest. Serialization loads the image in memory.

Use `advanceSnapshot(authority, image, expected, command, signature)` for freeze, release, accept and consume. It independently reads the local copy before the signed transition. A pending local hold or a mismatched image blocks the transition. A recovering peer cannot publish a replacement digest through this adapter. Keep raw Continuity operations and credentials exclusively with the trusted coordinator. It must validate initial provisioning, corrections and settlement independently.

This check does not activate a copied W05 database, migrate its path binding, dispatch an effect or issue a remote receipt. It assumes the W46 authority survives separately and that both hosts use this adapter. The synthetic key and authority file remain copyable. W04-R10 and W05-R12 remain open.

## Synthetic dispatch under an independent hold

The trusted coordinator can instead call dispatchSnapshot on the exclusively held original profile. It reuses W05 openOwner, reservation lookup and dispatch, plus the snapshot check above. The owner signs the exact effect identifier and next receipt against the active checkpoint. The coordinator commits a pending hold to the separately anchored witness before W05 dispatch, then verifies that hold and the clock again before entering its synchronous local executor. W05 sent records the durable attempt. The returned invoked flag records executor entry only. Neither proves an external result.

Retain the hold across crashes, refusals after consumption and lost acknowledgments. Never automatically retry. Settlement still requires independent reconciliation by the trusted coordinator and a new signed digest. Raw W05 calls do not enforce this adapter. The synthetic SQLite anchor cannot detect rollback of all trust stores together. No renderer, personal profile or remote executor is connected. Existing release restrictions remain.

Dispatch checks the reservation read-only and finishes verifying the signed image before opening W05. Recovery on open may advance the stored time. Refuse a clock earlier than the stored high-water mark. Once claimed, failures during open also retain the hold.

For a verified positive outcome, use W05 reconcile with a trusted independent lookup. Close the profile and sign the settle command containing the resulting ownerSnapshot digest against the pending checkpoint. Pass the same independent business key, attempt and observed action digest to settleSnapshot. It checks the exact held effect, matching W05 verification and cleared outbox before advancing. This adapts the checks in apps/owner/index.ts for a lost acknowledgment where no receipt exists. Unknown outcomes and cases without affirmative proof remain held for independent recovery. The coordinator must validate the evidence source and image lineage before signing.

## One open report owner

openReportFence adapts createReportSession for an already provisioned, exclusively held synthetic report profile. The coordinator checks the independent active checkpoint against the closed image, opens the report owner once and keeps its locks through dispatch. If opening updates the time, reconcile that change and sign the new checkpoint independently. The original admission cannot authorize the changed image. Hold the receipt through lost replies and require the W06 independent recovery path before signed settlement.

The W46 integration test uses a real synthetic report file and denies another writer, stale admission and rollback. It uses trusted paths, signing and a local executor. The default desktop inbox has no independent provisioning service. Never auto-enroll a restored image, accept keys over IPC or substitute the raw save path after admission fails.
