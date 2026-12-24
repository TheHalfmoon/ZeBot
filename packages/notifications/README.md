# W43 local notification adapters

Run `node --test acceptance/W43.test.mjs` with Node 26.12.1. Use generated Ed25519 test keys and disposable synthetic data. The channel labels select normalized fixture sources. No provider registration, account access, external send, push service, system notification, scheduling, decision or approval path exists.

## Owner contract

1. Open one private SQLite file per installation. The owner supplies the pinned public key, profile, account, source, channel, bot, original author, recipient, watch ID, generation and reviewed W34 release digest. Fix the deadline and last useful alert time before opening the watch. Change generation whenever the effective watch or authorization changes. Keep this file and all callbacks private to the trusted owner.
2. The owner supplies the clock in milliseconds, independent `listen` and `private` checks and a trusted, side-effect-free `authorityGeneration()` covering both permissions. It must match the signed scope generation and advance atomically on any authority change, including revocation and restoration. Never reuse or rewind it. The owner must serialize authority changes with the synchronous release transaction. The private check must require the exact authenticated, unlocked recipient. Never accept the recipient, permission callbacks, generation source, key or clock from channel content. No send authority follows from either permission.
3. Sign the exact bytes from `statement(event)` with the synthetic adapter key. Use increasing stream cursors and item revisions. Each signed event attests a continuous observation interval, send time, complete binding and either an update, a cancellation or a quiet check with a null change. Use distinct item IDs for independent updates. A tracked quantity participates in change detection. Treat message text as inert data.
4. `ingest` verifies signatures, freshness and scope, then persists the current delta. A newer revision replaces a pending one. Repeated payloads after delivery stay quiet. A late cancellation can retire an older revision after the stream cursor advanced. Unknown actions, forged authors and stale timestamps cannot enqueue alerts.
5. `deliver` requires the intended recipient, exact item and current queued revision. The owner checks elapsed time again after authorization. Events expire at 15 seconds or the last useful time, whichever arrives first. The SQLite receiver commits a single current record per item before returning. A replacement updates that record. A lost response never triggers automatic replay. The receiver is inspected independently through a read-only SQLite connection. It proves local commit only. Previous content already seen by a user cannot be recalled.
6. Keep the returned `privateView` and receipt in the authorized local session. Only the constant `lockScreen` string can appear on a locked display. Never forward the whole result. The fixture stores private payloads in ordinary SQLite. It makes no encryption, backup erasure or rollback-resistance claim.

## Coverage and rollback

`coverage` reports the last continuous signed interval, earlier gaps, the independent current time, deadline and last useful alert time. A healthy interval following an outage preserves the missed window. No observations, an elapsed window or a stale check yields uncovered status. A separate alarm is suggested only. Nothing here schedules an alarm or guarantees delivery while all seats are unavailable.

For rollback call `unsubscribe()` and withdraw the owner key. The persisted revocation disables the old binding, clears private payloads and inbox records, and retains cursors and revision tombstones. A denied permission also revokes the installation. Use a new reviewed binding, key, generation and file for a new subscription. The fixture cannot revoke a real upstream credential.

P4 measurements cover signing and local enqueue of 100 feed deltas. Synthetic Telegram, WhatsApp, email, Slack, Teams, calendar, notification, messaging, feed and Discord inputs exercise the same trusted normalization boundary. Real webhook authentication, provider-specific semantics, device delivery, heartbeat availability, rescue alarm performance and comparative deadline recovery remain unqualified.

## COPY-FIRST and notices

AUTH-1. Verified both Git blobs against final-plan SOURCE-LOCK.csv with local sources. Retain the original C04 header comments and this modification record. Public redistribution remains on hold pending component and nested grant review.

| Unit | Pinned source | Use |
| --- | --- | --- |
| C04 | TheHalfmoon/Zain `dac15f2df131f5e6c1074fd84d999c76ee749e29`, apps/server/src/zebot/DiscordWatch.ts, Git blob `ee348d80693388905fa212402e22c0c09e868690` | Local Zain Git object verified. Private founder grant, no root license seen. Adapted createWatch source binding, monotonic clock, 15-second expiry and deduplication via W17. Replaced the trading expression with typed deltas, revision tombstones, a local receiver and generic lock-screen text. |
| C67 | openclaw/openclaw `1fa1777df0d8b1372545b56ba29b2211be4ac738`, extensions/mcp-relay/index.ts, Git blob `6a73ffb587d79093211a97f82d3fe092ccc3c468` | Local scan blob verified. Deferred registration reference only. No source, dependency, relay or automatic forwarding shipped. |

Local sources at ZeBot `3afa82ae5816202081b9ecb9afc52a29abdca79e` include [W17](../channels/README.md) index blob `c7e6acb998203f9ce5844af2bba424d169565b9e` for signed admission and transactional delivery, [W16](../briefing/README.md) index `ecdab1f9736a70d458fd4eceb0e65a3da48b9bda` for interval and gap tracking and [W34](../../tools/packs/README.md) index `07eb3617380fb9933470ec05e0696e3cf9d7f0f5` for generation and release binding. Preserve the linked notices. No external connector code was imported.
