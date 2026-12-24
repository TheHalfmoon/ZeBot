# W10 offline report rehearsal

Run `node --test acceptance/W10.test.mjs` from the repository root using Node 26.12.1. The test owns disposable paths. Do not invoke the worker against a real profile. The parent checks the exact bytes of fixtures/report-01.json against the original trial vector before starting any trial.

W07 records opaque selectors and a file parameter. Moving the selected control disables the recipe before reading the invoice. The worker prepares a bilingual deterministic W06 report, records the preview in W30 and uses W09 with a separate local W46 anchor. The fixture's event ID is evt1, schedule epoch 7 and inbox proposal revision 3. W06 uses its own fixed synthetic workspace and operator. Two W04 connection handles present the same revision to W08. Their competing decisions serialize on the single owner. The losing revision cannot create a second W05 handback. A changed destination requires fresh review. The final history projection comes after an independent reopen.

## Observations

At each boundary the worker writes a redacted trace to stdout and exits with code 86 without cleanup. A separate parent process enumerates artifacts, recomputes integer halalas, hashes the input and saved bytes, inspects W08 decisions and uses the W05 Reader to check the journal and receipt count. The duplicate-file control and one-halalah substitution must trip that reader. A new process repeats 100 deliveries at the applicable boundary.

| Last committed boundary | Expected observation |
| --- | --- |
| Pending decision | No approval or artifact. A fresh approval is required. |
| Reserved outbox | Pin the W07 version and review generation to the original effect. Recheck current controls before reading on resume and before dispatch. Drift, replacement, reapproval after a block, revocation and expiry keep zero writes. A failed teaching check revokes the unsent grant and requests repair. |
| Sent before executor write | No artifact. Retain the unresolved hold without a second dispatch. |
| Flushed artifact before acknowledgement | One artifact and one recovered receipt after lookup. Without evidence the outcome stays unknown. |
| Receipt before verification | One artifact. A mismatched digest leaves the receipt unverified and blocks retry. |
| Verified before history projection | Reopen the single artifact and resume history without dispatch. |

The isolated W06 reader runs with Node permissions denying network and sibling access. Node 26.12.1 unconditionally disables fsync under this mode. To preserve real W05 durability, the full worker instead guards Node sockets, datagrams, fetch and sibling file reads and observes client diagnostic channels. These are synthetic application-level observations. No OS packet capture, physical controllers, native sandbox, independent remote service or real-device P2 qualification is claimed. W04-R10 and W05-R12 remain open. Rollback means disabling scheduled replay and retaining the manual report path. Delete only disposable test profiles.

## Copy first and source pins

Local adaptations were taken from ZeBot at d93c515b741444f4bbfaf4fcf48eb621271cd6df. No new donor source files were vendored.

| Source | Git blob | Reuse |
| --- | --- | --- |
| fixtures/report-01.json | 8e9d88bbce05fed3edbc689eb580f98fdbe94da3 | Unchanged input and ten original cases. |
| acceptance/W06.test.mjs | 970d8e259c41889ce92ea40a9aab2898de2e4b06 | Restricted subprocess and independent arithmetic. |
| acceptance/W06.owner.test.mjs | 0af37de46a3489ed85d6d4603dacb28b1c624eeb | Adapted fsync write cut and independent receipt reader. |
| acceptance/W07.test.mjs | 40854465697b1893aef2bd5f838726a0bc677484 | Adapted the opaque catalog, drift and canary checks. |
| acceptance/W08.report.test.mjs | 54b261bd37ecdc9bb1d430701899e476f7dbd03c | Adapted the W06 session and W08 report handback for two authenticated views. |
| acceptance/W09.test.mjs | c91e86303b957a5fda240eb9f93fe3bba8242be6 | Reused local anchor and virtual clock boundary. |
| packages/report/thread.ts | 95585263e7b6e1d5e346483fd4cab44dd22e0a84 | Direct W30 owner projection. |

The final SOURCE-LOCK.csv references were checked against exact pinned objects.

- C14 TheHalfmoon/Zain dac15f2df131f5e6c1074fd84d999c76ee749e29, apps/server/src/orchestration-v2/EffectOutbox.ts, blob c20a76125e06431a708ad635eb47947e5add8069. The process-bound outbox boundary is exercised through W05 reserve and dispatch. No Build effect type is admitted.
- C16 same Zain commit, apps/server/src/orchestration-v2/RunReceiptReconciler.ts, blob a5a85e04c8c04c50010dae2ab821b752a3b7c124. W06 recovery calls the W05 receipt and reconcile paths without importing CoreBridge. Retain the [owner notices](../../apps/owner/notices/T3-Code-LICENSE.txt) and private AUTH-1 restrictions.
- C42 TheHalfMoon/Ascout f9b539c6449277fa6c25021cd7a94ae5bf093b88, src/evidence/manifest.ts, blob 5d368fcf8ede1e6656da41094b225ebdb4bc54d4. The reader checks the receipt digest against independently observed bytes. No DSSE signature or external trust assertion. Retain the existing [Ascout Apache license](../../packages/build-bridge/Ascout-LICENSE.txt).
