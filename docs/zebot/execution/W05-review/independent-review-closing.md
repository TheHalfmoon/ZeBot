# W05 independent closing review · Durable owner and journal

**Decision: pass.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation and did not change any implementation, test, fixture, lockfile, intake, documentation or earlier review file. I wrote only this file, `independent-review-closing.json` and `probes-closing/`.

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the independent confirmation". Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with the strict source environment (`ZEBOT_REQUIRE_SOURCE=1`).

## Summary

All three claimed changes hold.

- **W05-R37 (resolved).** File watchers and starts deferred through `setImmediate` or promise chains within the one-second window are rejected. A start deferred beyond that second still passes, as W05.md documents.
- **W05-R38 (resolved).** After a compensation is cancelled without being sent, a new approval and a new ID can compensate the action. No route produced a second send.
  - Probes: replays through `compensate()` and `dispatch()` with restarts, a third request, a second compensation left reserved by a crash, a run stop after the send, a received receipt, direct SQL against the index, and an 18-point crash matrix.
  - A sent, held or received compensation still blocks every other one, at the API and at the index.
- **W05-R39 (resolved).** `durability-timing.json` matches a fresh measurement, and `observer-traces.json` reproduces exactly.

Three new low findings remain (W05-R40 to W05-R42):
- `compensate()` throws a raw SQLite error when the compensation ID collides with an existing row, which now includes a cancelled compensation's ID.
- Migration 001 was edited in place.
- No acceptance test covers W05-R37 or W05-R38, and one W05.md behaviour sentence is now out of date.

No critical, high or medium finding remains, every required acceptance case passes, and no documented fix fails to hold. W05-R12 remains assigned to W46, and W04-R10 remains not fully resolved.

## Verification commands

The full transcript is in `probes-closing/verification.txt`, produced by `probes-closing/run-verification.ps1`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Final-plan form, lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs` (run twice) | 0, 0 | 40 tests, 40 pass, 0 fail, 0 skipped, both runs |
| `node --test "acceptance/*.test.mjs"` | 0 | 114 tests, 114 pass, 0 fail, 0 skipped |
| `node tools/intake/parity.ts --order W01..W05 --offline` | 1 | The range form is not a supported argument, as in all earlier reviews |
| `node tools/intake/parity.ts --order W01` to `W05`, each separately, `--offline` | 0 each | All units matched; W05 matched C14, C15, C16, C18, C35 and C75 under strict sources |
| `node tools/intake/index.ts check --offline` | 0 | Pass |
| `python -I docs/zebot/execution/check-recovery.py` | 0 | 1080 current cases across 6 runs. Physical P1 pending. |
| `node tools/intake/compose.ts --check` | 0 | 4 checks, including the import in a child process |
| `compose.ts --check --seed changed-allowlist`, `cycle`, `stale-output`, `unknown-seed` | 1 each | Rejected |
| `compose.ts` with no arguments, `--bogus`, `--check --bogus` | 2 | Usage or unsupported-argument message |

The `pnpm-lock.yaml` digest `c05e5cb9…e9ec` still matches `profile.json`, and the `features.generated.ts` digest `92c94278…0078` matches `composition.sha256`. `git status` was the same before and after the review, apart from the new review files.

## Claimed changes

### W05-R38 · another compensation after an unsent cancellation (resolved)

The change has two parts. `compensate()` ignores rows with `state = 'cancelled' AND attempt = 0` when it looks for an earlier compensation. The partial unique index `effect_compensation_once` excludes the same rows.

`attempt` rises only inside the transaction that marks the effect `sent`, and that transaction commits before the executor is called. In both `dispatch()` and `dispatchCompensation`, a row with `attempt = 0` therefore has never been handed to the executor. Nothing moves a row back out of `cancelled`. `reconcile()` refuses a cancelled row with attempt 0, and `releaseExpiredUnsentClaims` changes only the outbox.

| Probe | Result | Compensation sends |
|---|---|---|
| comp-1 cancelled unsent; approval-2 with comp-2 | comp-2 sent once and held | 1 |
| Then approval-3 with comp-3, and 100 rounds with a restart every 10, each calling `compensate()` with (approval-2, comp-2), (approval-1, comp-1), (approval-3, comp-3) and (approval-2, comp-9) and `dispatch()` for comp-1, comp-2 and comp-3 | All duplicate or refused; 0 executed; comp-3 never created | 1 in total |
| `reconcile('comp-1')` with present evidence | Outcome `cancelled`; not settled | 0 |
| approval-1, already used by comp-1, with comp-2 | `DENIED` | 0 |
| comp-2 left reserved by a crash; then approval-3 with comp-3 | Duplicate `reserved` (comp-2); comp-2 then resumes once; comp-3 duplicate `unknown` | 1 |
| comp-2 sent, then run stopped | comp-2 stays `held`; comp-3 duplicate `unknown` | 1 |
| comp-2 returned a received receipt | comp-3 duplicate `unknown` | 1 |
| comp-1 cancelled by a run stop | comp-2 and comp-3 are each reserved and then cancelled by the run check | 0 |
| comp-1 cancelled by grant revocation | comp-2 refused before reservation; approval-2 unused | 0 |

At the index level (K2), with comp-1 cancelled at attempt 0 and comp-2 held at attempt 1:
- Inserting a reserved compensation is rejected with `UNIQUE constraint failed: effect.compensates`.
- Moving comp-1 back to `reserved` is rejected.
- Cancelling comp-2 while leaving its attempt at 1, then inserting a new compensation, is rejected.
- Only resetting comp-2's `attempt` to 0 by direct edit lets an insert through. On reopen that edit is detected ("protected authority state does not match the database"), and `compensate()` returns `UNAVAILABLE` with 0 sends.

**Crash matrix for the second compensation** (`closing-crash.mjs`). comp-1 is cancelled unsent. A child process runs `compensate(approval-2, comp-2)` and is terminated before or after each of the call's 9 witness writes. After each crash the owner is reopened, recovered and replayed 100 times through `compensate()` with three approval-and-ID pairs and through `dispatch()` for three IDs, with a restart every 10.

Results across the 18 crash points:
- 0 violations.
- Continuity was established on the first and second restart.
- At most 1 compensation send and at most 1 active compensation row at every point.
- 0 exceptions during the replays.
- Crashes before the dispatch commit (points 1 to 5) end with one send during the replay. Crashes after it (points 6 to 9) end `held`, and the compensation is never sent again.

The original crash matrix is unchanged: 54 crash points, 0 quarantined, at most 1 send, 0 compensations left reserved, and the 3 window swaps behave as before.

### W05-R37 · compose import check (resolved)

K4 ran 32 variants in temporary trees, with `@zebot/policy` replaced by a test package:
- **Rejected:** all 20 confirmation variants with a side effect, including `fs.watch` (`FSEVENTWRAP`), `fs.watchFile` (`STATWATCHER`), and an interval or listen started after a short `setImmediate` chain. Also rejected: `fs.watchFile(...).unref()`, an interval after a 900 ms immediate chain, a listen after an unreferenced 1.5-second timer (its `Timeout` is recorded when created), `MessageChannel`, `BroadcastChannel`, `inspector.open`, and an outbound `fetch`.
- **Passed with exit 0:**
  - an interval after a 1.5-second immediate chain
  - a watcher after a 1.5-second immediate chain
  - a one-shot `dns.lookup`, which starts no service
  - a package that listens only when `process.permission` is absent. Any dynamic check has this limit, and the composition is first-party and pinned by digest.

The first two are the window that W05.md documents.

### W05-R39 · evidence (resolved)

- `durability-timing.json` records a median of 7.5 ms, p95 21.6 ms, maximum 25.9 ms and reopen 72.9 ms. A fresh measurement gives 6.5, 14.3, 22.5 and 71.2 ms.
- `observer-traces.json` reproduces exactly through `apps/owner/main.ts` with the `after-dispatch` fault: child exit 86, recovery unknown `effect-1`, 100 replays all `unknown` with 0 sends, lookups `unknown` then `verified`, final `settled`, 1 observer send with entry digest `2d30aaff464fff9a`, journal ok with 5 events, continuity established.
- `w05-test.txt` (40/40) and `acceptance.txt` (114/114) match fresh runs.

## New findings

### W05-R40 · low · `compensate()` throws a raw SQLite error when the compensation ID is already taken

After comp-1 is cancelled unsent, `compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-1'})` no longer finds an earlier compensation. It reaches the reservation, and the insert of `decision-comp-1` throws `UNIQUE constraint failed: decision.run, decision.step, decision.rev` to the caller. Before W05-R38, the same call returned duplicate `cancelled`.

The transaction rolls back: approval-2 stays unused, continuity stays established, nothing is sent, and approval-2 with comp-2 then succeeds. The same kind of throw already happened before this round when the compensation ID equalled an action ID (`UNIQUE constraint failed: effect.id`, `id-collision.mjs`). The code has a `CONFLICT` result for a failed reservation, but a constraint violation throws past it.

Fix: refuse an existing effect ID, or decision ID, with `CONFLICT` before the reservation, or map constraint errors in the reservation to `CONFLICT`.

### W05-R41 · low · Migration 001 was edited in place

`effect_compensation_once` was changed inside `apps/owner/migrations/001.sql`. A database migrated before the change keeps the earlier index: `user_version` is already 1, and the digest recorded in `migrationLog` is never compared again. In such a database (K3), the second compensation after an unsent cancellation throws `UNIQUE constraint failed: effect.compensates`, with no send and no state change. W05 is uncommitted, synthetic and unreleased, so only local development databases are affected.

Fix: add the index change as a later migration, or compare the applied migration digest on open, or state that databases created before the change must be recreated.

### W05-R42 · low · No acceptance test for W05-R37 or W05-R38, and one W05.md behaviour sentence is out of date

`acceptance/W05.test.mjs` has not changed since the confirmation review. No case covers a new compensation after an unsent cancellation, the refusal of a second one after a send, or the watcher and deferred-start detection of the compose check. All three hold under this review's probes, but none is protected against regression. Also, W05.md's Behaviour section still says "One compensation is created per original action". Several cancelled, unsent compensation rows can now exist. At most one can be active or sent.

Fix: add acceptance cases for these behaviours, and reword the sentence, for example: "At most one compensation per original action is sent or active".

## Earlier findings W05-R01 to W05-R39

The ported probes reproduce the confirmation results:
- `probes-recheck`, `final-recheck`, `commit-window-recheck` and `midsession-recheck` are identical.
- `followup-recheck` differs only in a reopen timing (197 ms for 3,000 events).
- `recheck-new` differs only in temporary paths and in one compose variant. The listen behind a 50 ms unreferenced timer is now refused by the permission model inside the longer window.
- In the confirmation probes, C2, C4, C5 and C6 are identical. C1 changes only in its expired-approval scenario: as W05-R38 intends, the retry with approval-2 and comp-2 now sends once instead of returning duplicate `cancelled`.

| ID | Status |
|---|---|
| R01 to R11, R13 to R16, R19 to R34 | Resolved |
| R12 | Open, assigned to W46. P8: 2 sends after restoring the database and witness together. P9: a witness forged with the adjacent key is accepted. |
| R17, R18 | Resolved by documentation |
| R32 | Resolved for the synthetic layer. Binding to an authenticated W04 identity remains a prerequisite for personal or live use. |
| R35, R37 | Resolved. The window beyond one second is documented. |
| R36, R39 | Resolved |
| R38 | Resolved, with the low findings W05-R40 to W05-R42 |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before commit, after commit, after dispatch and before acknowledgement | All pass |
| Lost acknowledgement, missing receipt, concurrent ownership | All pass |
| Clock rollback, expired grants, corrupted checkpoints, revoked sessions | All pass |
| Incompatible versions, interrupted migrations, old backups, personal data disabled | All pass |
| COMPOSE | Passes |
| 100 replays with a restart every 10 | 1 run, 100 duplicate replies, 1 send; observer trace reproduced |
| Crash matrices | Original: 54 points, 0 violations. Second compensation: 18 points, 0 violations. At most 1 send per target. |

## W04-R10

W04-R10 remains **open and not fully resolved**. These parts hold:
- Expiry survives a restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups are quarantined.
- Revocations persist through the single policy gate.
- A reserved compensation is not sent after the original grant is revoked or past its expiry.
- A cancelled compensation that was never sent cannot lead to a second send.

This part remains open:
- W05-R12: a whole-machine restore and a forgery with the adjacent key, assigned to W46.

W04-R10 remains not fully resolved until W46 is independently verified.

## Provenance

Parity under strict sources matched the pinned blobs for C14, C15, C16, C18, C35 and C75. `rights.json`, the T3 notice and W05.md's provenance table are unchanged.

## Probes

All probes are in `probes-closing/`. The earlier directories `probes/`, `probes-followup/`, `probes-final/`, `probes-recheck/` and `probes-confirmation/` are unchanged.

| File | Purpose |
|---|---|
| `witness-util.mjs`, `probes-recheck.mjs`, `followup-recheck.mjs`, `commit-window-recheck.mjs`, `midsession-recheck.mjs`, `final-recheck.mjs`, `recheck-new.mjs`, `confirm-new.mjs`, `durability-timing.mjs` | Unchanged copies of the confirmation probes |
| `crash-matrix.mjs`, `crash-child.mjs` | Confirmation crash matrix. The child gains the `compensate-second` operation and an optional `CRASH_WALL` clock. |
| `closing-new.mjs` | New probes: K1 compensation after an unsent cancellation, K2 index uniqueness, K3 a database with the earlier index, K4 compose variants. An optional second argument selects probes by name prefix. |
| `closing-crash.mjs` | Crash matrix for the second compensation |
| `id-collision.mjs` | Compensation ID equal to an action ID (W05-R40) |
| `observer-trace.mjs` | Reproduces `observer-traces.json` |
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |

Outputs:
- `closing-K1-out.json` to `closing-K4-out.json` for K1 to K4
- `closing-crash-out.json` for the second-compensation crash matrix
- `id-collision-out.json`, `observer-trace-out.json` and `durability-timing-out.json` for the other new probes
- a matching `*-out.json` file for each copied probe
