# W05 independent confirmation · Durable owner and journal

**Decision: pass.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation and did not change any implementation, test, fixture, lockfile, intake, documentation or earlier review file. I wrote only this file, `independent-review-confirmation.json` and `probes-confirmation/`.

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the independent recheck". Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with the strict source environment (`ZEBOT_REQUIRE_SOURCE=1`).

## Summary

All five claimed changes hold.

- **W05-R33 (resolved).** `dispatch()` sends a compensation only through the compensation path. The original grant, sessions, approver configuration, approval expiry, run stop and admission are all enforced. The permit ends at the original grant's expiry, with no excess.
- **W05-R34 (resolved).** `compensate()` refuses before reserving when continuity is lost. If continuity is lost after the reservation, it reports `ok: false, executed: false, UNAVAILABLE`, and after the witness is restored the compensation resumes once.
- **W05-R35 (resolved, low residual W05-R37).** The compose check no longer hangs. It now rejects listeners, unreferenced timers, signal and exit listeners, `stdin`, child processes, workers and file writes, and a busy loop is stopped after 15 seconds.
- **W05-R31 (resolved).** The witness database is in WAL mode. No rollback journal appears at any witness commit.
- **W05-R36 (resolved, low residual W05-R39).** The test, acceptance and compose transcripts match the current tree.

No critical, high or medium finding remains, every required acceptance case passes, and no documented fix fails to hold. Three low findings are open (W05-R37 to W05-R39). W05-R12 remains assigned to W46, and W04-R10 remains not fully resolved.

## Verification commands

The full transcript is in `probes-confirmation/verification.txt`, produced by `probes-confirmation/run-verification.ps1`.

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
| `compose.ts --check --seed changed-allowlist` | 1 | `ineligible feature @zebot/policy` |
| `compose.ts --check --seed cycle` | 1 | `cyclic dependency @zebot/contracts` |
| `compose.ts --check --seed stale-output` | 1 | Digest mismatch and regenerated-bytes mismatch |
| `compose.ts --check --seed unknown-seed` | 1 | `unknown seed unknown-seed`, as W05.md now documents |
| `compose.ts` with no arguments, `--bogus`, `--check --bogus` | 2 | Usage or unsupported-argument message |

The `pnpm-lock.yaml` digest `c05e5cb9…e9ec` still matches `profile.json`, and the `features.generated.ts` digest `92c94278…0078` matches `composition.sha256`. `git status` was the same before and after the review, apart from the new review files.

## Claimed changes

| ID | Claim | Result | Evidence |
|---|---|---|---|
| W05-R33 | `dispatch()` routes a compensation through the compensation checks; the permit is bounded by the original grant; `compensate()` resumes with the same ID and approval | **Resolved.** See the table below. | C1, recheck-new N6, crash matrix |
| W05-R34 | `compensate()` checks continuity before reserving; loss after the reservation gives `ok: false, executed: false, UNAVAILABLE` | **Resolved.** Witness damaged before the call: `UNAVAILABLE`, 0 sends, no compensation, approval unused, no decision recorded; after the witness is restored the same call sends once. Damage between reservation and dispatch: `UNAVAILABLE`, a retry gives `UNAVAILABLE` with `duplicate: true`, `dispatch()` gives `UNAVAILABLE`, 0 sends; after restoration the resume sends once and a replay does not resend. | C2, recheck-new N5 |
| W05-R35 | The compose child runs under the permission model with `async_hooks`, listener counts, an explicit exit and a 15-second timeout | **Resolved.** 16 of 20 side-effect variants are rejected with exit 1, and a busy loop is stopped after about 15.1 s. A package with no side effects still passes. The remaining 4 variants are W05-R37. | C3, recheck-new N4 |
| W05-R31 | The witness uses WAL with synchronous FULL | **Resolved.** The persistent journal mode is `wal`. Across 8 witness commits no rollback journal existed, and the `-wal` file was present at each. Files while open: database, `-wal`, `-shm`, key. After close: database and key. A lost witness write still fails closed with 1 send in total. | C4, C5, recheck-new N7 |
| W05-R36 | Evidence regenerated, including the compose check | **Resolved, with a low residual.** `w05-test.txt` records 40/40 and `acceptance.txt` 114/114, matching fresh runs. `compose-check.txt` holds the clean check, the three seed rejections, and the unknown-flag and no-argument exits. Two JSON files were not regenerated (W05-R39). | evidence files, verification |

### W05-R33 scenarios (C1)

Each scenario left `comp-1` reserved by failing a witness write between reservation and dispatch, reopened the owner (continuity `established`), changed one condition, then called `dispatch('comp-1')` or `compensate()`.

| Scenario | Result | Sends | Final state |
|---|---|---|---|
| Valid; then `dispatch()` again and `compensate()` again | First sent; replays return `UNKNOWN` and duplicate `unknown` | 1 | held |
| Original grant revoked | `DENIED` | 0 | cancelled |
| Original grant expires 500 ms later | Sent, permit ends exactly at the grant expiry (0 ms excess, was 1,500 ms) | 1 | held |
| Approver session revoked | `DENIED` | 0 | cancelled |
| Principal session revoked | `DENIED` | 0 | cancelled |
| Approver removed from `approvers` | `DENIED` | 0 | cancelled |
| Approval expired (clock 11 minutes later) | `DENIED` | 0 | cancelled |
| Run stopped | `cancelled`, `DENIED` | 0 | cancelled |
| Admission stopped | `admission-stopped`, `UNAVAILABLE` | 0 | reserved |
| Resume through `compensate()` with the same ID and approval | `executed: true`, `duplicate: true` | 1 | held |
| `compensate()` with another approval, or another compensation ID | `executed: false`, `duplicate: true`, outcome `reserved` | 0 | reserved |
| Grant revoked, then resume through `compensate()` | `ok: false`, `denied` | 0 | cancelled |
| Decision row expiry edited in the database | Continuity becomes `reconciliation-required`; dispatch `UNAVAILABLE` | 0 | reserved |

In the crash matrix, all 18 compensate crash points end with the compensation `held` and at most 1 send. After the replays, a generic `dispatch('comp-1')` returns `UNKNOWN` without sending at every point. No point leaves a compensation reserved (6 did in the recheck).

## New findings

### W05-R37 · low · The compose import check misses file watchers and starts deferred beyond one `setImmediate`

The child in `tools/intake/compose.ts` stops tracking one `setImmediate` after the import and then exits. Its watched resource types do not include `FSEVENTWRAP` or `STATWATCHER`. With `@zebot/policy` replaced by a test package in a temporary tree, these variants pass with exit 0 and the message "started no service, listener or timer":

- `fs.watch` on a file
- `fs.watchFile` on a file
- an interval started after a chain of `setImmediate` calls
- a TCP listen started after a chain of `setImmediate` calls

The permission model blocks the network, child processes, workers and writes inside the check. The check exits before the deferred work runs, so nothing escapes during the check itself. In the owner process, however, these imports would start a watcher or a service. The composed packages are first-party, and their bytes are pinned by digest and the lockfile. W05.md says the child records resources "including unreferenced timers", which is accurate. The check's message says that no service, listener or timer was started, which overstates the coverage.

Fix: add `FSEVENTWRAP` and `STATWATCHER` to the watched types, or record every non-promise type; track until the event loop has had no new tracked resource for several turns. Alternatively, narrow the message.

### W05-R38 · low · A compensation cancelled while reserved permanently blocks compensation of that action

A compensation that is waiting in `reserved` becomes `cancelled` when its checks fail on resume. Its approval expires 10 minutes after approval, so a reconciliation that takes longer than that is enough. After that, `compensate()` returns `duplicate: true, outcome: 'cancelled'` for any new compensation ID and approval, because one compensation is created per original action. `approveCompensation` still accepts a new approval for that action (`ok: true`), but the approval can never be used.

This fails closed and matches "One compensation is created per original action". W05.md's R34 text says the reserved compensation "can resume through the compensation checks". That is true, but it does not mention that an expired approval ends the action's compensation for good.

Fix: either allow a new compensation after a cancelled one with no send, or refuse new approvals for such an action and document the limit.

### W05-R39 · low · Two evidence files were not regenerated

W05.md says the W05 evidence was regenerated from the current tree. `durability-timing.json` and `observer-traces.json` are dated 20:03. `apps/owner/store.ts` changed at 21:36, and the witness journal mode with it. On the current tree, the reviewer probe `durability-timing.mjs` measured 200 durable acknowledgements:

| Measurement | Current tree (reviewer) | `durability-timing.json` |
|---|---|---|
| Median | 7.1 ms | 18.7 ms |
| p95 | 11.4 ms | 26.9 ms |
| Maximum | 26.6 ms | 42.1 ms |
| Reopen | 49 ms | 87 ms |

The recorded figures are conservative, and the acceptance test still asserts the P2 budget. `red.txt` is intentionally preserved, as documented.

Fix: regenerate both files, or state in W05.md which files were kept.

### Documentation notes

- `apps/owner/store.ts` line 373 still describes the witness as "updated in place with synchronous FULL". This is accurate, but it does not mention WAL. W05.md describes WAL correctly.
- W05.md's R35 text lists the permission model's refusals correctly. File writes, child processes, workers and network access were all observed being refused.
- The earlier cosmetic note about an unknown `--seed` value is resolved, because W05.md now states that it exits 1.

## Earlier findings W05-R01 to W05-R36

The ported probes reproduce the recheck results. `probes-recheck`, `commit-window-recheck` and the crash-matrix totals are identical. `followup-recheck` differs only in a reopen timing (239 ms for 3,000 events). `final-recheck` and `midsession-recheck` differ only in the refusal code, which is now `UNAVAILABLE` where it was `DENIED`. `recheck-new` differs only where the changes under review apply.

| ID | Status |
|---|---|
| R01, R03 to R08, R10, R11, R13 to R16, R19 to R21, R23 to R26, R28, R29 | Resolved |
| R02 | Resolved. The bypass through `dispatch()` is closed (W05-R33). |
| R09, R27 | Resolved. The side-effect residual is W05-R37 (low). |
| R12 | Open, assigned to W46. P8: 2 sends after restoring the database and witness together. P9: a witness forged with the adjacent key is accepted. |
| R17, R18 | Resolved by documentation |
| R22 | Resolved. The permit through `dispatch()` has 0 ms excess (was 1,500 ms). |
| R30 | Resolved for dispatch and compensation |
| R31 | Resolved (WAL) |
| R32 | Resolved for the synthetic layer. Binding to an authenticated W04 identity remains a prerequisite for personal or live use. |
| R33, R34 | Resolved |
| R35 | Resolved, with the low residual W05-R37 |
| R36 | Resolved, with the low residual W05-R39 |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before commit, after commit, after dispatch and before acknowledgement | All pass |
| Lost acknowledgement, missing receipt, concurrent ownership | All pass |
| Clock rollback, expired grants, corrupted checkpoints, revoked sessions | All pass |
| Incompatible versions, interrupted migrations, old backups, personal data disabled | All pass |
| COMPOSE | Passes, with the low residual W05-R37 |
| 100 replays with a restart every 10 | 1 run, 100 duplicate replies, 1 send |
| Crash matrix | 54 crash points and 8 completed runs. 0 quarantined, 0 different after a second restart, at most 1 send per target, 0 violations, 0 compensations left reserved. Window swaps: 2 established, 1 reconciliation-required, 1 send each. |

## W04-R10

W04-R10 remains **open and not fully resolved**. These parts now hold:
- Expiry survives a restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups are quarantined.
- Revocations persist through the single policy gate.
- A reserved compensation is no longer sent after the original grant is revoked or past its expiry (W05-R33 resolved).
- The witness commit no longer depends on unlinking a journal file (W05-R31 resolved).

This part remains open:
- W05-R12: a whole-machine restore and a forgery with the adjacent key, assigned to W46.

W04-R10 remains not fully resolved until W46 is independently verified.

## Provenance

Parity under strict sources matched the pinned blobs for C14, C15, C16, C18, C35 and C75. `rights.json`, the T3 notice and W05.md's provenance table are unchanged.

## Probes

All probes are in `probes-confirmation/`. The originals in `probes/`, `probes-followup/`, `probes-final/` and `probes-recheck/` are unchanged. The ported copies keep each probe's intent, and each copy's header lists its changes.

| File | Purpose |
|---|---|
| `witness-util.mjs` | Recheck copy adapted to WAL: it also removes and copies the `-wal` and `-shm` files, and it adds `snapshotWitness` and `restoreWitness` |
| `probes-recheck.mjs`, `followup-recheck.mjs`, `commit-window-recheck.mjs`, `midsession-recheck.mjs`, `final-recheck.mjs`, `recheck-new.mjs` | Recheck probes. `final-recheck` Q6 and `followup-recheck` F7 use the WAL-aware snapshot. |
| `crash-matrix.mjs`, `crash-child.mjs` | Recheck crash matrix; at compensate points, it also calls the generic `dispatch('comp-1')` after the replays |
| `confirm-new.mjs` | New probes C1 to C6. An optional third argument selects probes by name prefix. |
| `durability-timing.mjs` | Durable acknowledgement timing on the current tree (W05-R39) |
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |

Outputs:
- `confirm-new-C1-out.json` holds C1. The first full run's C1 entry failed because of a bug in the probe, which was fixed, and C1 was rerun.
- `confirm-new-C2-C6-out.json` holds C2 to C6.
- `durability-timing-out.json` holds the timing measurement.
- Each other probe's output is in the matching `*-out.json` file.
