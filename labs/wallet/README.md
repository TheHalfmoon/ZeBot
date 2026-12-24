# W25 ZeCard simulation

**Offline simulation only · محاكاة فقط**

Run `node --test acceptance/W25.test.mjs` with Node 26.12.1. No network, adapter, merchant request, card data, credential, live balance or money movement is supported. Use disposable demo identifiers and generated test keys only. Keep the original C06 fixture on its own separate disposable database.

## Owner contract

- Open one SQLite file for the entire synthetic issuer. Every workspace and worker must use the same file. The owner provisions the same explicit demo card IDs, aliases, starting halalas, card and bot caps, aggregate cap, transaction limit and independent Ed25519 issuer and seller public keys on every open. A different policy cannot reuse the file. Supply a trusted clock and synchronous `permit` check for the authenticated workspace, profile, bot and task. A role name alone confers no permission.
- The trusted owner calls `arm` only after reviewing one seller, event, date, zone, quantity, alias and instrument, spending limits and exclusive end time. The simulation accepts variable fee-inclusive prices up to that explicit ceiling. `offer` takes an already authenticated synthetic quote. The invariant is available + held + captured − credited = starting funds. All arithmetic is integer SAR halalas. The unique intent is the stable simulation key. A second offer can see the prior state but cannot reserve twice.
- `submit` returns true at most once, after persisting the unknown outcome. It never contacts anyone. Only the synthetic issuer can confirm a challenge, authorize, capture, settle, report final absence or post an approved refund through `observe`. Use `statement(event)` with the exact field order for test signatures. Only the separate synthetic seller can attest to an accessible ticket or its disappearance. Signed event IDs are unique per source. A partial capture converts that portion of the hold to spent. An overcapture posts the full amount, records the difference and freezes spending. An unmatched signed event stays in the audit for review.
- Review `status(intent)`, `balance(card)` and `audit()` only within the trusted owner. A settled debit still needs seller evidence. The local dispute deadline is a one-day synthetic fixture. The owner calls `requestRefund` with a unique reference and the amount after an independent decision. No credit posts before the issuer confirms that exact reference and amount. Never repurchase from an old mandate.
- Arming a mandate, reserving an offer and submitting a reservation recheck the trusted clock after authorization. Reaching the applicable expiry during that check blocks the transition. SQLite records the latest valid time even if authorization denies access or throws, so a restart with a rewound clock cannot reopen the window.
- Roll back by calling `freeze()`, retaining the SQLite file and auditing outstanding records. `revoke(card)` disables every alias on one card. Expiry, timeout, restart and freeze cannot release uncertain funds. The simulation is conservative and retains even unused pre-submission holds for manual review. No unfreeze or automatic retry path is provided.

Two worker-thread tests coordinate independent SQLite connections at a shared start barrier. One replays an intent, the other uses separate bots, workspaces and aliases under one card limit. Both use 50,000 and 90,000 starting balances, a 35,000 limit and 32,500 quotes. Separate reset fixtures exercise 19,999, 20,000 and 20,001. These tests do not qualify P8 at 100 simultaneous offers. Trusted storage, a single issuer file, synthetic consent, test signing keys and normalized source data are assumptions. No rollback-resistant storage, OS presence check, independent issuer service, ticket retrieval or live financial activation is provided.

## COPY-FIRST · AUTH-1

| Unit | Locked source | Treatment |
|---|---|---|
| C06 | TheHalfmoon/Zain `dac15f2df131f5e6c1074fd84d999c76ee749e29`, scripts/zebot-zecard-lab.mjs, Git blob `23d9bfbc52d700c5cc4038cde53569dcfb2b7086` | Byte-identical frozen [fixture](zebot-zecard-lab.mjs) verified from the approved local Git object. Run against the original simple case. Adapted labWallet validation, immediate transactions, terms and state handling to reserve the accepted all-in quote and retain uncertain outcomes. No public redistribution. |
| C11 | Same Zain revision, apps/server/src/modelGateway/ModelRouteBudget.ts, Git blob `f0607d22aab2a858cc37b9eb119a098f1358cf21` | Verified local Git object. Adapted ModelRouteBudgetTracker scoped cap and elapsed-time checks into shared persisted transaction accounting. Removed process-local usage and default allowances. [Inherited T3 Code notice](../owner-spike/notices/T3-Code-LICENSE.txt). |
| C39 | actualbudget/actual `9f48aa39b69ba1c28b1b2124dfa689f04613e4df`, packages/desktop-client/src/components/accounts/Reconcile.tsx, Git blob `3df1208ba2fe89d18d7311154ba83f1b4c3c0ec1` | Verified local scan. Reconciliation reference only, no source import. |
| M01 | dinerojs/dinero.js `76b969e519dc44675d4af898d25629995d0b16f2`, packages/dinero.js/src/api/add.ts `8fbdd806eb1ab95ddfb4b48c3d2dc2f506f5cfb7`, sibling subtract.ts `3f4348e1a105876e598b8e70574d719d6b2bb461` | Verified both Git blobs. Adapted checked add and subtract boundaries for one fixed minor unit without importing the generic calculator graph. Upstream license blob `eea02b09960cb176f81aafa59378b4a37bdde589` below. |

The Zain sources are private portfolio material under AUTH-1. Preserve the grant boundary and hold public distribution for separate unit and dependency review.

## Dinero.js notice

The MIT License (MIT)

Copyright (c) 2018-present Sarah Dayan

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

## Local burst measurement

Use `offerBatch([{actor,quote}, ...])` for 1–25 already queued requests from a trusted owner. Supply the authenticated actor separately for every request. The same checks as `offer` run in order against a single staged ledger, so earlier holds count toward every later cap. A denied offer has no effect. Before publication the owner rechecks consent on each new hold and checks all deadlines against the final clock. A failed final check or exception discards all staged changes while preserving the latest valid clock. Results return only after SQLite commits. Submission remains a separate single-intent operation.

Run `node --test --test-name-pattern="P8 local burst|W25 unbatched baseline" acceptance/W25.test.mjs`. Four worker connections queue 25 offers each before one barrier. The queued run commits one batch per worker. The baseline commits each offer independently. Both measure from barrier release through the durable result, including queue wait, with the same 150 ms p95 budget. Use the disposable synthetic clock and one local SQLite store with WAL and synchronous FULL. Preserve the database and WAL together for recovery. The observer requires 35 holds of 1,000 halalas, no charges and an untouched travel balance. Read the emitted withinBudget field separately from correctness. This workload does not establish performance on physical targets or under unrelated system load.

PB07 uses financial.ts and the W11 team owner to scope the local reservation to an approved financial profile. Role selection alone carries no spending grant. The handoff has no charge or submission method. Run node --test acceptance/W25.financial.test.mjs.
