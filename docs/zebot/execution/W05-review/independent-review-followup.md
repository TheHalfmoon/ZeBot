# W05 follow-up independent review: Durable owner and journal (recovery gate)

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. Independent: yes. Order: W05. Base `6c076a06075228f577417c524099b4ef3f4d1744`, uncommitted tree on `codex/zebot-engineering`, reviewed 2026-12-21.

## Decision: pass

All four high findings from the first review (W05-R01 to W05-R04) are resolved, and re-running the original probes confirms it. No critical or high finding is open. Every verification command passes, including W05 29/29 and the full suite 103/103.

The changes introduce or leave seven medium and low findings (W05-R19 to W05-R25). Two of them should be fixed before W46 is verified, because W46 replaces the witness key storage but not the recovery protocol or gate persistence:

- **W05-R19 (medium).** Forward recovery of a committed pending transition accepts any database content at the next authority sequence. A database edited during the crash window re-establishes continuity, and an effect is sent a second time.
- **W05-R20 (medium).** A W04 policy revocation made while reconciliation is required is acknowledged but not persisted, so a restart loses it.

W05.md overstates the fixes for R05, R07, R15 and R16 (details below). W05-R12 remains open and assigned to W46. W04-R10 remains open and not fully resolved until W46 is independently verified.

## Commands

Node v26.12.1 and pnpm 12.14.0 were first on PATH, with the same strict parity environment including `ZEBOT_FILES_R015=D:\ZeBot-Astra\scan\langchain-ai_langgraph-a17c5dc0f2\files` and `ZEBOT_REQUIRE_SOURCE=1`. The full log is `probes-followup/verification.txt`.

| Command | Result |
|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | exit 0, lockfile up to date |
| `pnpm exec tsc --noEmit` | exit 0 |
| `node --test acceptance/W05.test.mjs` | exit 0, 29/29 pass |
| `node --test "acceptance/*.test.mjs"` | exit 0, 103/103 pass |
| `node tools/intake/parity.ts --order W01..W05 --offline` | exit 0 for each, all pins matched, nothing unavailable |
| `node tools/intake/index.ts check --offline` | exit 0, synthetic profile, 5 packages |
| `python -I docs/zebot/execution/check-recovery.py` | exit 0, 1080 current cases across 6 runs, physical P1 pending |
| Original `probes/probes.mjs` (unchanged) | P7 and P17 throw `no such function: zebot_acc`; other results below |
| `probes-followup/probes-acc.mjs` (copy with a three-argument no-op `zebot_acc` registered before the P7 and P17 edits) | P7 detected, P17 refused |
| `probes/commit-window.mjs` | established after the commit-window crash, request kept |
| `probes/scale.mjs 3000` | submit p95 20.6 to 27.6 ms from 500 to 3,000 runs |
| `probes/lockprobe.ps1` | W02 historical digest preserved; four drift variants rejected by Python and TypeScript |
| `probes-followup/followup.mjs` (new probes F1 to F8) | see new findings |
| `git status --short` | the review changed no implementation, test, fixture, lockfile or intake file |

The first no-op function in the copy had zero parameters and failed with "wrong number of arguments", because `node:sqlite` takes the arity from the function's length. The saved copy uses three parameters. The original probe files are unchanged.

## Status of earlier findings

| ID | Severity | Status | Evidence |
|---|---|---|---|
| W05-R01 | high | resolved | P6 second owner refused. F7: a copied witness directory is quarantined, and the original reopens established. |
| W05-R02 | high | resolved | P3: compensation after revocation is denied with 0 sends. Dispatch rechecks all blocking conditions in the transaction. |
| W05-R03 | high | resolved, medium residual W05-R21 | P4: approval by the requester is denied. F3: a caller-enrolled approver is accepted. |
| W05-R04 | high | resolved | P5: a mismatched digest stays held. P15: a never-sent cancelled effect is not settled. |
| W05-R05 | medium | resolved, new defect W05-R19 | The commit-window crash now recovers. The forward branch accepts edited content. |
| W05-R06 | medium | resolved | P1: stopping run A leaves run B and its budget hold intact. |
| W05-R07 | medium | partly resolved, remainder W05-R22 | P2: the dispatch permit ends at grant expiry. F2: the compensation permit exceeds it by 1,500 ms. |
| W05-R08 | medium | resolved | P7 (copy): reconciliation required, `brokenAt` 1. F1-control: a consistent-accumulator edit is detected. |
| W05-R09 | medium | resolved, new defect W05-R20 | The W04 gate is composed and its checkpoint stored (test 26). Changes made while reconciliation is required are not stored. |
| W05-R10 | medium | resolved | p95 is flat at about 23 ms up to 3,000 runs. Reopen takes 240 to 324 ms at 1,500 runs. |
| W05-R11 | medium | resolved | P10: invalid receipts are rejected and nothing is stored. |
| W05-R12 | medium | open, W46 | P8: a whole restore still double-sends. P9: an adjacent-key forgery is still accepted. Documented. |
| W05-R13 | medium | resolved | P13: an occurrence with a foreign key is not executed. |
| W05-R14 | low | resolved | P12: the reservation is released and budget held returns to 0. |
| W05-R15 | low | partly resolved, remainder W05-R23 | Held effects no longer count. Effects that received a receipt still fill the bound. |
| W05-R16 | low | partly resolved, remainder W05-R24 | Live-path and foreign-workspace restores are refused, and files are flushed. The W04 grant book is still in the backup. |
| W05-R17 | low | resolved by documentation | The Node v24.19.0 red transcript is explained in W05.md. |
| W05-R18 | low | resolved by documentation | The C75 deviation is recorded. |

## New findings

### W05-R19 (medium): forward recovery accepts any database content at the next sequence

`checkContinuity` finalizes a pending witness whenever `row.authoritySeq === previousSeq + 1 && row.seq >= record.dbSeq`, and then writes a new final witness from whatever the database now holds. The pending record is built before the transaction and does not contain the post-commit digest. The accumulator and journal checks that run first are unkeyed, so self-consistent edits pass them.

F1 reproduces this:
1. Dispatch an effect with a lost acknowledgement, so it is held.
2. Crash a child process with `--fault after-database-commit`.
3. With `Store`, which keeps the accumulator consistent, set the effect back to `reserved`.
4. Reopen. Continuity is `established`, and the effect is sent again (`eff-1:1`, `eff-1:2`).

The same edit under a final witness is detected (F1-control).

W05.md says recovery requires that "the database advanced by exactly the announced transition", but nothing checks that. The impact is limited today because a same-user attacker can already forge the synthetic witness (W05-R12). W46 changes where the key lives, not this branch, so the gap would carry into W46.

Fix: compute the post-transaction accumulator digest inside the transaction, write it to the pending witness before COMMIT, and require an exact match in the forward branch.

### W05-R20 (medium): W04 revocations made while reconciliation is required are lost on restart

`createPolicyGate`'s `persist()` returns early unless continuity is established. The wrapper denies only request methods, so `revokeEpoch` runs and reports success. In F5, `revokeEpoch` moves the epoch from 7 to 8 in memory, while the stored checkpoint stays at 7. A restart before the first gate call after reconciliation loses the revocation, and the old epoch's grants work again once reconciliation completes.

Owner-level revocations are durable in the same state, because `mutate` commits without the witness while reconciliation is required. So the gate is the inconsistent path.

Fix: persist through that same path, or refuse state-changing gate methods while reconciliation is required.

### W05-R21 (medium): approver enrollment is unauthorized

`enrollApprover(subject)` inserts an approver member for any caller. In F3, the caller enrolls `made-up-approver`, approves its own compensation under that identity, and the compensation executes once. Principals are caller-asserted throughout this layer, but "separate approval" is meant to bind a second party.

Fix: restrict enrollment to an authorized path, such as a W04 policy decision or an operator-only call, and record who enrolled the approver.

### W05-R22 (medium): the compensation permit is not bounded by grant expiry

`dispatchCompensation` still uses `observeTime() + EXECUTOR_PERMIT_MS`. With a grant that expires 500 ms after the clock, the permit ends 1,500 ms past expiry (F2). Normal dispatch was fixed (P2). This is the remainder of W05-R07, and the R07 entry in W05.md overstates the fix.

### W05-R23 (low): returned requests still fill the outstanding bound

`outstandingRequests` counts `state = 'sent'`, and an effect whose receipt was recorded stays `sent` until reconciliation. After 16 dispatches that all returned receipts, the 17th returns busy (F6). W05.md says the bound counts requests "that are sent and have not returned".

### W05-R24 (low): backups keep the W04 grant book

`backup()` drops `grantRow` and clears `grantRef` on effects and schedules. It keeps `policyCheckpoint`, which contains all 8 W04 grants, including `grant-alpha-dispatch` and `grant-beta-secret` (F4). W05.md says a backup "excludes active grants".

Restored reserved effects lose their grant binding. That fails closed.

Fix: redact the grants section of the stored W04 checkpoint in the backup copy, or document the exception.

### W05-R25 (low): the authority accumulator is unkeyed and additive

The digest that the witness binds is now a sum of per-row SHA-256 values modulo 2^64 in four limbs, plus row counts. Anyone who can write the database can recompute it. An additive 256-bit sum is also open to generalized-birthday (k-sum) collisions: offsetting a meaningful edit with free fields such as `inbox.digest` across tens of thousands of existing rows costs roughly 2^32 to 2^40 work. The previous full SHA-256 over all rows did not have this weakness. It is low today because of W05-R12.

Fix before W46: key the row hashes with a key held next to the witness, or use a multiset hash over a prime-order group.

`zebot_acc` is also registered as `deterministic` although it writes to `authorityAccumulator`. It works now, but relies on SQLite never caching or factoring out the call.

## Other observations

- In P7, the owner still admits new requests (`submit` ok) while reconciliation is required, but dispatch is disallowed. This matches the documented design.
- Stopping admission, the W02 historical digest, disabled personal data, and W01 to W04 parity are unchanged. Candidate A remains the provisional foundation.

## W04-R10

Open, not fully resolved.

What now holds:
- The composed W04 gate stores its checkpoint in the owner database.
- After a restart without a supplied checkpoint, and after clock rollback, the gate keeps an expired grant expired (test 26), and so does the owner (test 11).

What remains open:
- A whole restore of the database and witness, and witness forgery, go undetected (W05-R12).
- Forward recovery accepts a database edited during the commit window (W05-R19).
- W04 revocations made while reconciliation is required are lost on restart (W05-R20).

W04-R10 must remain not fully resolved until W46 provides the rollback-resistant witness and W46 is independently verified.

## Artifacts

`probes-followup/` contains:
- `followup.mjs` with probes F1 to F8, and `followup-out.json`
- `probes-acc.mjs`, the temporary copy of P1 to P17 that registers `zebot_acc`, and `probes-acc-out.json`
- `probes-original-out.json`, the output of the unchanged original probes
- the commit-window, scale and lockfile re-runs
- `verification.txt`

The first review files and `probes/` are unchanged.
