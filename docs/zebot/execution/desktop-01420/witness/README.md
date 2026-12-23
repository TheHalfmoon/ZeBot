# W46 synthetic dispatch and recovery

Service revision e9bbae89cfcefbea519c616671f5d555acccb3cd follows [the 0.14.20 desktop](../README.md). This service runs outside the portable build. See [the trust assumptions, donor references and recovery steps](../../../../../packages/fencing/README.md).

## Reproduce

Use the [offline partition commands](../../desktop-0143/README.md) in a detached checkout at that service revision. Run the focused subset with `node --test acceptance/W46.test.mjs` under the pinned Windows Node 26.12.1 environment. The 14 focused checks overlap the workspace run.

Detached Windows checkout e9bbae89 passed offline frozen installation, TypeScript, composition, [391 workspace checks](windows.txt) and [12 historical checks](historical.txt) with zero skips. The later invoice test is separate.

## Evidence and limits

- The local executor records one simulated send. A lost reply leaves the receipt and exact operation held. Restoring the original owner SQLite database and its companion witness fails to repeat the send while the independent authority survives.
- A missing reservation, invalid signature and pre-entry clock regression leave the checkpoint unchanged. Expiry or regression during the final authority check blocks executor entry. W05 still journals an attempted send, so recovery retains the hold.
- Independent review caught a frozen-clock assumption. Opening W05 can advance both local files, invalidating an earlier digest. The corrected adapter verifies the closed image before opening it. A one millisecond advance now succeeds after an invalid signature is refused. A second review found no further defect within the trusted synthetic scope.
- An unknown lookup cannot settle. W05 independent verification, matching business key, attempt and action digest, a cleared outbox and a signed successor allow settlement. A wrong observation, bad signature or replay fails. The monotonic receipt floor survives settlement.

No production storage or inter-device claim follows. The coordinator controls paths, identity, evidence and exclusive access. Raw owner calls remain outside the adapter. Simultaneous rollback of all local trust stores, independent provisioning and reconciliation without positive proof require further qualification. W04-R10 and W05-R12 remain open.

## Adjacent checks

At test revision 631491fabcff557ab9dd5a7c2a35f41d88f0a3c2, all six [W11 verification tests](../draft.txt) passed via `node --test acceptance/W11.verify.test.mjs`. The added case adapts the local verification benchmark generator with seed 412072031. It checks 96 synthetic invoices with two to eight lines, integer-cent reference sums, memo differences in either direction or equality, and English and Arabic rendering. Each of three competing proposals per task must leave the checked draft unchanged. A correction withdraws that draft. This is a deterministic component test. It neither measures model quality nor adds 288 tests to the workspace count.

[Local donor matching](sources.json) under ZEBOT_REQUIRE_SOURCE=1 found every configured unit across six active orders. Reuse the [source recovery instructions](../../SOURCE-RECOVERY.md) with the parity tool. Counts include shared inputs. [Native binding tests](native.txt) passed under Go 1.27.4 on Windows amd64 with GOPROXY off and `go -C native/binding test -mod=readonly -count=1 -v ./...`. These checks do not qualify hardware.
