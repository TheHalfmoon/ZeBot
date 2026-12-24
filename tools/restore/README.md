# W32 synthetic backup and deletion rehearsal

Run `node --test acceptance/W32.test.mjs` with Node 26.12.1. The test creates a disposable synthetic W05 owner, W12 sealed memory and a separate W46 SQLite authority. No network, external account or existing profile is needed.

## Copy first and provenance

The local source revision is ZeBot `4251a221765d594d9ab3955d188f4765f05e7b3e`. The Git blobs below identify the exact inputs.

| Source | Git blob | Reuse and changes |
| --- | --- | --- |
| packages/memory/desktop.mjs | c99692296ccfa5022a533b1dee5b5654a7e4de94 | Adapted recoveryFile lines 244–256 with its 4 MiB limit, exact two-field envelope and transactional W12 recovery. Added whole-archive sealing and key rotation because the original format exposes row IDs and revisions. |
| packages/memory/index.ts | 40eaaa8ae050815cd5acd61810c664e1596ae0be | Calls recoveryRows, repair and ownerView directly. The same installation supplies the live grant, fact key, high-water clock and tombstones. |
| packages/memory/seal.ts | bd290bf969bb9341cce08e121462a717a148fa96 | Calls factCodec directly with a dedicated backup key and format, workspace and subject binding. See [Nod provenance](../../packages/memory/PROVENANCE.md), [license](../../packages/memory/NOD-LICENSE.txt) and [notice](../../packages/memory/NOD-NOTICE.txt). |
| packages/fencing/anchor.ts | 855496714ece0653e0e6026e09ad8b433a01594d | Calls localAnchor directly from the rehearsal. W12 validates the current ledger against that authority on every transaction. |
| acceptance/W12.repair.test.mjs | b000df646c229d424d4a3360459db4c0e613949a | Adapted the owner, disconnected copy, repair and projection checks to disposable in-memory keys and a separate SQLite observer. |

The binding SOURCE-LOCK.csv entries for W32 are below. Neither donor is imported directly. The local [rights registry](../intake/rights.json) limits C14 to reviewed uses and marks C23 as not admitted. No new donor clearance or redistribution is claimed.

- C14, TheHalfmoon/Zain `dac15f2df131f5e6c1074fd84d999c76ee749e29`, apps/server/src/orchestration-v2/EffectOutbox.ts, blob `c20a76125e06431a708ad635eb47947e5add8069`, EffectOutboxV2 and PROCESS_BOUND_EFFECT_TYPES. The [W46 reference](../../packages/fencing/README.md) covers holding uncertain outcomes. W32 exposes no projection until W12 repair commits and the owner rechecks the result. It never imports an outbox.
- C23, TheHalfmoon/Orcel `de38c940dab9c067828168f4408f14f3dda63654`, crates/orcel-redact/src/lib.rs, blob `c626eea9c8d79ba25f45cb78a3b57b7d9f2c1a5d`, redact_text. The adapter emits no logs and collapses errors to one fixed message. Test diagnostics contain elapsed time only.

## Recovery boundary

Keep the archive sealed and the backup key separate. The trusted coordinator supplies the authenticated actor and a current, independently witnessed W12 owner store. Never expose these handles to a renderer. Rotate the outer backup key with rotateBackup and retain the installation fact key. The caller manages secure key retirement and publication. The backup contains no grants or authority records. The rehearsal revokes the original grant before recovery and explicitly provisions a fresh grant. Stale rows cannot replace live data. A missing current revision requests a source while unrelated records remain readable.

For rollback call rollback(), retain the sealed bytes and resume use of the witnessed store. The handle drops access. Any verified repairs already committed remain in that store. Never rewind the ledger. The Q12 fixture starts at the durable post-deletion cut with a stale disconnected data file. W12 rebuilds its scoped index and computes summaries and notifications from current data. No separate FTS or brief service is exercised.

The test measures one local repair. Full P2 latency qualification, physical crash and device trials, protected external storage, simultaneous loss of all trust roots, human X11 predictions and independent privacy review remain open.
