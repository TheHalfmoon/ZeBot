# W40 disposable update channel

Use synthetic data on Node 26.12.1. All commands run from the checkout.

```
node --test acceptance/W40.test.mjs
node tools/installer/package.ts --platform current --test-key
node tools/installer/rehearse.ts --cuts all --offline
```

The package command selects the newest Windows x64 portable build in ZEBOT_BUILD_ROOT (default D:/ZeBot-Astra/builds). It requires a clean portable manifest with a smoke pass, the pinned Electron and Node runtime identities and bundled notices. It hashes the actual files, rejects extra or missing files, checks room for two copies and signs the exact manifest digest, platform, version, expiry, sequence and reader constraints with a one-hour disposable channel. It prints the temporary folder containing release.json, test-key.pub and fixture.sqlite. The private key stays in memory. The manifest identifies a local folder measured at packaging time. No executable is copied, installed or launched. The signature proves integrity relative to that fixture key only.

The fixture stores two signed manifest slots and a synthetic owner in SQLite. An exclusive lock serializes updates. Dispatch stays paused while permits are outstanding. A sent effect with unknown outcome becomes held. A signed sequence must increase, including after rollback. A checksum covers the additive schema change. The updater reopens a migrated checkpoint read-only and compares owner metadata and expected holds. It commits the migration log, schema and active slot together, then checks the witness and expiry again before releasing dispatch. Boot returns a diagnostic writer sequence or null. A compatible rollback changes the selected code metadata only. A failed compatibility check leaves dispatch paused for a higher signed sequence. A cut between commit and release also needs forward repair.

The rehearsal exits a child process at each of ten markers. A separate SQLite reader checks the recovered slot, migration log, schema, epoch, deletion watermark, exact outstanding hold and lack of replay before forward repair. The disposable folder owns checkpoint remnants after abrupt exits. Tests also exercise wrong issuer, corrupt signatures and content, stale sequences, missing disk space, a competing updater, reader floors, altered hold state and changed witness values.

## COPY-FIRST and notices

Verified both private TheHalfmoon/Zain pins at dac15f2df131f5e6c1074fd84d999c76ee749e29 in D:/Zain-Dev against final-plan/SOURCE-LOCK.csv.

| Unit | Source and Git blob | Adaptation |
| --- | --- | --- |
| C14 | apps/server/src/orchestration-v2/EffectOutbox.ts · c20a76125e06431a708ad635eb47947e5add8069 | Adapt the process-loss barrier and unknown-outcome rule through ZeBot apps/owner/consumer.ts (1adc1c44e514d384566b73680afd6bcd1ada742c at a8ab8c0). The fixture represents missing receipts as sent and confirmed receipts as verified. Omit CoreBridge activation, Build effects and retry dispatch. |
| C17 | package.json · 94e7c8e0fbbfa249bbf9cfbd8a53833e4b46a04f | Reference only. Reuse Node 26.12.1 and pnpm 12.14.0 pins. No prepare hook, scripts or donor package imports. |
| Portable | tools/portable/build.py · 56fd024f6e9124929d17bef217d5bcf4fba853f0 at a8ab8c0 | Reuse the manifest format and executable pins. Sign the measured result separately. Preserve all bundled notices in place. |

AUTH-1 founder grant for private evaluation only. Zain has no observed root license. No donor archive is redistributed. Keep public distribution on hold pending component audit and notice review.

## Remaining qualification

This is a simulation on the current host. Synthetic witness values, trusted time, immutable build inputs and private fixture storage are assumptions. It does not provide an external durable anti-rollback service, encrypted checkpoint, live W05/W32 data migration, genuine dispatch permits, platform installer, OS signing, release provenance, rollout controls or launch of the composed stack. Recheck package bytes at actual activation. Native install, disable, uninstall and recovery on each OS, mobile store behavior, independent review and P1 cold/warm, CPU, physical footprint and battery measurements remain open.
