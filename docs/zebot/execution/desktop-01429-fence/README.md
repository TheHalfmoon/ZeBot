# Admitted report decisions

[8d4c939e](https://github.com/TheHalfmoon/ZeBot/commit/8d4c939e3ffb68fa6b80625483717c4c8a83358c) passed [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51557881964) and [51 Windows checks](fence.txt). Run node node_modules/typescript/bin/tsc --noEmit, node tools/intake/compose.ts --check and node --test --test-concurrency=1 "acceptance/W06*.test.mjs" "acceptance/W08*.test.mjs" "acceptance/W46*.test.mjs".

The synthetic owner entry openApprovedReport in packages/fencing/snapshot.ts shares the existing W05 admission checks and exclusive W06 report session. It accepts a pre-provisioned profile, explicit W04 desktop and reviewer handles, and a trusted coordinator callback. Reuse the W08 decision inbox, reportProposal and saveApproved. A private construction argument in durable.ts binds dispatch to the coordinator. No renderer request can supply that argument.

1. Confirm the signed input checkpoint, review handles, source and ticket. Before issuing any save permit, revalidate both identities and the original deadline.
2. After consumption and reservation, require a signed checkpoint over the current owner and witness. Advance to a separate signed claim before the executor can run. Check cancellation and both handles at execution. Reopen the exclusive output for verification.
3. The coordinator stays pending until independent readback and signed settlement. Missing proof or an uncertain result must not create a replacement, retry or clear a hold.
4. Acknowledged cancellation now stops the W05 command and advances the independent checkpoint. Restoring the pre-cancel profile cannot revive the old ticket. The independent review also found a dropped abort signal. The adapter preserves it through approval and signing.

Cases include a stale presented ticket, approval and one verified file, cancelled profile rollback, bad proof, revocation and abort at claim. The older lost-acknowledgment case remains in the same suite. The synthetic coordinator uses disposable keys and a local anchor. Desktop default admission still requires protected provisioning, W04-R10, W05-R12 and separate dual-host recovery evidence. Do not enable the adapter by fabricating an anchor or signing service.

Offline frozen detached Windows checkout passed [436 workspace tests](windows.txt) and [12 historical tests](historical.txt) with zero skips. This includes the focused cases above.
