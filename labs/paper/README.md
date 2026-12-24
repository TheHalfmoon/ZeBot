# W37 synthetic market watch and paper ledger

Run `node --test acceptance/W37.test.mjs` with Node 26.12.1. The fixture uses disposable SQLite files and three independent generated Ed25519 identities. There is no broker, live data, external message, credential, order entry or settlement adapter.

## Owner contract

An authenticated price disagreement records both feed timestamps in the journal before returning an error. This includes a feed revising its last agreed price at the same timestamp, even if its peer agrees with the revision. Watch, mark and fill all require a matching pair strictly newer on both feeds after that conflict, including across restart. Invalid signatures cannot advance those cursors.

Open `paper({path,policy,keys,now,permit})` only in the trusted owner. Reserve one synthetic database for the strategy and use that same file from every worker. Never point this at W25 balances or a user profile. Keep the database, clock, direct owner methods and permission callbacks private. Changing any policy field, source identity, account or pinned key requires a separate reviewed fixture.

1. Pin the signed W17 normalized bot source, primary quote source and secondary quote source in that order. The watch binds guild, channel, original human author, private recipient, account and bot. The two quote statements use the exact ordered JSON in feed.ts. They require separate verified keys, timestamps less than 15 seconds old, matching XNAS regular-session symbol and USD cents, no halt or forward and exact price agreement. Clock and quote observations cannot move backward. The synthetic signing keys model distinct sources. Real independence and upstream authentication remain unqualified.
2. Set the explicit strategy version, symbol, inclusive start and exclusive end in milliseconds, crossing ceiling, cooldown and risk limits. The first qualifying observation at or below the ceiling counts as a crossing. Later alerts require an intervening watch price above the ceiling. The watch records a local private alert receipt only. A channel message confers no simulation permission. The signed event digest, revision and ID stay in history without raw message text. Use disconnect and reconnect to mark blind intervals. Pre-gap alerts and delayed messages cannot resume. Authenticated edits and deletions retire the original alert even if received late. Corrections link to the original and preserve historical fills.
3. Separately call fill with the alert ID and two freshly checked quotes. The owner must authorize both watch and paper purposes. Each accepted ID appends at most one synthetic unit at quote plus fixed adverse slippage and fee, all in integer USD cents. Enforce the cumulative all-in cost limit, long-only position cap and projected loss stop. Mark updates value the position at the current verified quote. Loss equals total cost less marked value. Reaching the stop freezes the strategy. This model has no exits, credit or automatic liquidation. A gap in observations can exceed the threshold before it is detected.
4. Roll back with freeze, retain the journal and inspect audit with both permissions. There is no thaw path. The journal assumes trusted private storage and has no defense against whole-file rollback. This bounded fixture retains up to 10,000 normal history entries and accepts later corrections. It assumes a trusted adapter reports coverage gaps and all source changes.

The independent SQLite reader checks replay, amendments and one-fill accounting. The 100 serial replays are a deduplication check. P8 simultaneous-offer timing, real delivery receipts and comparative R09/X14 trials remain open.

## COPY-FIRST and notices

Verified these private AUTH-1 Git objects in D:/Zain-Dev at TheHalfmoon/Zain `dac15f2df131f5e6c1074fd84d999c76ee749e29` against final-plan/SOURCE-LOCK.csv.

| Unit | Source and exact blob | Treatment |
| --- | --- | --- |
| C04 | apps/server/src/zebot/DiscordWatch.ts · `ee348d80693388905fa212402e22c0c09e868690` | Adapted createWatch via [W17](../../packages/channels/README.md). Retained header comments, source checks, grammar and freshness. Use durable revisions, two independently signed feeds and one transaction for alert and cursor. |
| C06 | scripts/zebot-zecard-lab.mjs · `23d9bfbc52d700c5cc4038cde53569dcfb2b7086` | Reuse the [frozen W25 fixture](../wallet/zebot-zecard-lab.mjs) unchanged through W25's adapted ledger primitives. Only journal, timestamp and positive minor-unit validation are imported. No wallet balance or purchasing code runs. |

Local ZeBot `dc91bb55e661643d27065f611c89f7f9851a9a47` inputs are packages/channels/index.ts blob `c7e6acb998203f9ce5844af2bba424d169565b9e` and labs/wallet/ledger.ts blob `35b7fa4565b3f33725a808ee782fb97171eaaee9`. Retain [W25 provenance and Dinero.js notice](../wallet/README.md) and [T3 Code license](../owner-spike/notices/T3-Code-LICENSE.txt). Zain is private founder-grant material with no observed root license. Hold public redistribution pending component and dependency review.
