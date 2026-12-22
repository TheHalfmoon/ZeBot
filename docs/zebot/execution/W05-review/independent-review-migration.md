# W05 independent migration review · Durable owner and journal

**Decision: fail.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation and did not change any implementation, test, fixture, lockfile, intake, documentation or earlier review file. I wrote only this file, `independent-review-migration.json` and `probes-migration/`.

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the closing independent review". Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with the strict source environment (`ZEBOT_REQUIRE_SOURCE=1`).

## Summary

The three claimed changes hold:

- **W05-R40 (resolved).** `compensate()` returns `CONFLICT` for the ID of a cancelled compensation and for an action ID. The approval stays unused and a fresh ID then works. One narrower collision still throws (W05-R44).
- **W05-R41 (resolved).** A version 1 database is upgraded to version 2 on open:
  - Continuity stays established.
  - The new index is in place and `migrationLog` holds `[1, 2]`.
  - A compensation cancelled before sending can then be replaced once.

  An interrupted upgrade, whether from the injected fault or from a process kill at four points, leaves either version 1 or version 2 intact, and the next open completes the upgrade. A version 1 snapshot is restored, upgraded and stays quarantined. Snapshots at version 0, version 3 or with damaged pages are refused before the copy, and the live database is unchanged. One failure path, a version 1 snapshot whose upgrade fails, replaces the live database before the upgrade is known to succeed (W05-R45).
- **W05-R42 (resolved for the compensation tests).** The new acceptance cases cover the upgrade, the replacement after an unsent cancellation, reuse of the cancelled ID, and 100 replays of the replacement. The compose watcher cases are still untested, and two documentation points are out of date (W05-R46).

**The decision is fail because a required acceptance case failed during the required rerun.** "AW05 allows only one local owner per profile" failed in 1 of 5 full runs of `node --test acceptance/W05.test.mjs`. The second owner opened while the holder process was still running, and the test file then hung until I killed the leaked holder.

The cause is reproducible (W05-R43, medium). In `apps/owner/main.ts hold`, nothing keeps the owner object reachable once the module finishes evaluating. Garbage collection then finalizes the two lock connections, and the process keeps running without holding the profile.
- Without forcing GC, the holder lost the lock within 1.5 seconds in 2 of 3 rounds.
- With forced GC, it lost the lock in 3 of 3 rounds.
- A holder that keeps a reference to its owner held the lock in 3 of 3 rounds, including under forced GC.

The library lock itself holds for an owner that is still reachable. A collected owner cannot act, so I found no case where two live owners acted. However, the cross-process evidence for AW05 depends on the test winning a race against GC, and `main.ts` does not keep ownership in its only long-running mode.

The other findings are low (W05-R44 to W05-R46). W05-R12 remains assigned to W46, and W04-R10 remains not fully resolved.

## Verification commands

The full transcript is in `probes-migration/verification.txt`, produced by `probes-migration/run-verification.ps1`. The additional W05 runs are in `w05-rerun-1.txt` to `w05-rerun-3.txt` and `w05-aw05-alone.txt`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Final-plan form, lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs`, first run | 0 | 42 tests, 42 pass |
| `node --test acceptance/W05.test.mjs`, second run | 1 | 43 tests, 41 pass, 2 fail. AW05 failed with "Missing expected exception" at line 267: the second `open(place)` succeeded while the holder ran. The file-level `after` hook then failed with `EPERM` on the temporary directory, and the run hung for about 18 minutes until I killed the leaked holder. |
| `node --test acceptance/W05.test.mjs`, three further runs | 0, 0, 0 | 42 tests, 42 pass each |
| `node --test --test-force-exit --test-name-pattern="AW05 allows only one local owner" acceptance/W05.test.mjs`, 10 runs | 0 each | AW05 passes each time |
| `node --test "acceptance/*.test.mjs"` | 0 | 116 tests, 116 pass, 0 fail, 0 skipped |
| `node tools/intake/parity.ts --order W01..W05 --offline` | 1 | The range form is not a supported argument, as in all earlier reviews |
| `node tools/intake/parity.ts --order W01` to `W05`, each separately, `--offline` | 0 each | All units matched; W05 matched C14, C15, C16, C18, C35 and C75 under strict sources |
| `node tools/intake/index.ts check --offline` | 0 | Pass |
| `python -I docs/zebot/execution/check-recovery.py` | 0 | 1080 current cases across 6 runs. Physical P1 pending. |
| `node tools/intake/compose.ts --check` | 0 | Pass |
| `compose.ts --check --seed changed-allowlist`, `cycle`, `stale-output`, `unknown-seed` | 1 each | Rejected |
| `compose.ts` with no arguments, `--bogus`, `--check --bogus` | 2 | Usage or unsupported-argument message |

In total, AW05 failed once in 5 full-file runs and passed in 10 isolated runs. Other heavy workloads were running on the machine during the failing run. The `pnpm-lock.yaml` digest `c05e5cb9…e9ec` still matches `profile.json`, and the `features.generated.ts` digest `92c94278…0078` matches `composition.sha256`. `git status` was the same before and after the review, apart from the new review files.

## Claimed changes

### W05-R40 · compensation ID reuse returns CONFLICT (resolved)

`compensate()` now checks `effect.id` and `decision.id` before reserving anything.
- **Cancelled compensation's ID** (M4, K1 `reuseCancelledId`): comp-1 is cancelled unsent, and approval-2 with comp-1 returns `CONFLICT` ("compensation ID is already used"). approval-2 stays unused, and approval-2 with comp-2 then sends once.
- **Action ID** (M4, `id-collision.mjs`): `CONFLICT`, with no state change.

One collision is not covered. The compensation row uses step `compensate-<id>` with the original run and revision, under `UNIQUE(run, step, rev)`. If an action in the same run already uses that step, `compensate()` still throws (W05-R44).

### W05-R41 · schema version 2, upgrade on open and restore of older snapshots (resolved)

**Upgrade on open (M1).**
- A version 1 database, built as the acceptance test builds it, opens at version 2 with continuity established. Continuity is also established on a second restart, and the journal verifies.
- A version 1 database holding a compensation cancelled before sending upgrades and accepts a replacement. comp-2 sends once and comp-3 is a duplicate. 100 replays through `compensate()` and `dispatch()` with restarts produce no further sends.
- A version 1 database holding a sent compensation upgrades, and a second request returns duplicate `unknown`.
- A witness transition left pending, followed by the upgrade, still opens with continuity established.

The migration leaves `workspace.schemaVersion` at its stored value. That keeps the authority digest stable, and I found no effect on behaviour.

**Interrupted upgrade (M2).** Both the injected `before-commit` fault and process kills leave the database at version 1, with the old index and `migrationLog` `[1]`. The kills were made after `002.sql`, after the `migrationLog` insert and before `COMMIT`. A kill after `COMMIT` leaves version 2. In every case:
- the next open is established and upgrades if needed
- one compensation sends once
- a second restart is established

W05.md line 33 still describes only the version 0 case (W05-R46).

**Restore of older snapshots (M3).**

| Snapshot | Result |
|---|---|
| Version 1 | Restored and upgraded to version 2, `reconciliation-required` ("database was restored from an older snapshot"). Admission and compensation are refused. Still quarantined after reopen. |
| Version 1, taken before a replacement compensation was sent | The sent comp-2 is reported as a retained uncertain key (`held`). `compensate()` returns `UNAVAILABLE` and dispatch of comp-2 is refused. 1 send in total. |
| Version 0 | Refused before the copy ("incompatible snapshot version 0"); live database unchanged |
| Version 3 | Refused before the copy ("incompatible snapshot version 3"); live database unchanged |
| Version 2 with damaged pages | Refused before the copy ("malformed database schema (workspace)"); live database unchanged |
| Version 1 whose upgrade fails (a table named `effect_compensation_once`) | The upgrade throws and rolls back, but the copy has already replaced the live database. The owner is left closed with its locks held (W05-R45). No send. |

### W05-R42 · acceptance tests and documentation (resolved for the compensation tests)

The new acceptance cases are "W05 upgrades a version 1 database to the current compensation index" and "W05 replaces a compensation cancelled before sending and rejects reuse of its ID". They pass in every run, and my probes confirm the behaviour they assert. W05.md line 32 now states the compensation rule correctly.

Still open, reported under W05-R46:
- No acceptance case covers the compose check's detection of watchers and deferred starts.
- The upgrade test does not assert that continuity survives the upgrade.

## New findings

### W05-R43 · medium · The AW05 holder process loses the profile lock after garbage collection, so the single-owner acceptance case is nondeterministic and can hang the test run

`claimOwner` holds the profile with a `BEGIN IMMEDIATE` transaction on a lock database. The connection is released when `close()` runs or when the `DatabaseSync` object is finalized. In `apps/owner/main.ts`, `owner` is a module-level constant that no closure captures. In the `hold` operation, only an interval and `stdin` keep the process alive. Once the owner object is collected, both lock connections close, and the process keeps running while no longer holding the profile.

`holder-gc.mjs` repeats the AW05 sequence in three variants:

| Holder | Second owner opened right after `holding` | Second owner opened 1.5 s later |
|---|---|---|
| `main.ts hold`, as in the acceptance test | Refused in 3 of 3 rounds | **Opened in 2 of 3 rounds** |
| `main.ts hold` with forced GC (`--expose-gc` and `gc-preload.mjs`) | Refused in 3 of 3 rounds | **Opened in 3 of 3 rounds** |
| `retaining-holder.mjs`, which keeps a reference to its owner, with forced GC | Refused in 3 of 3 rounds | Refused in 3 of 3 rounds |

AW05 opens the second owner immediately after `holding`, so it usually wins the race. In the failing run it lost: the second `open(place)` succeeded and the assertion at line 267 failed. The test kills the holder only after that assertion, and the wait for `holding` has no timeout. So the leaked holder kept the test runner alive, and the file-level cleanup failed with `EPERM`, until I killed the process by hand.

**Impact:**
- A required acceptance case is nondeterministic.
- Its cross-process evidence does not show that a running owner process keeps the profile.
- In CI, a failure would show up as a hang rather than a failure.

I found no case where two live owners acted together. A collected owner can no longer call the store, and a reachable owner keeps its lock under forced GC. `main.ts` has not changed in this round, so the defect predates it and was first observed here.

**Fix:**
- In `main.ts hold`, keep the owner reachable, for example by closing it from a `stdin` end or signal handler.
- In AW05, kill the holder in `finally` and put a timeout on the wait for `holding`.
- Optionally, tie lock lifetime to an explicit release rather than to reachability, or document that the owner must be retained.

### W05-R44 · low · A compensation whose step collides with an existing action step still throws a raw SQLite error

M4: an action `eff-9` in run-1 at revision 1 uses step `compensate-comp-2`. `compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'})` passes the new ID check, because neither `effect.id` nor `decision.id` matches. It then throws `UNIQUE constraint failed: effect.run, effect.step, effect.rev`.

The transaction rolls back. Nothing is sent, continuity stays established and the approval stays unused. The step name is chosen by the caller, so this needs an action step that imitates the compensation step format.

**Fix:** also check `(run, 'compensate-' + id, rev)` before the reservation, or map constraint errors in the reservation to `CONFLICT`.

### W05-R45 · low · Restoring a version 1 snapshot whose upgrade fails replaces the live database before the upgrade is known to succeed

`restoreFile` validates the snapshot's version, header and workspace row, then copies it over the live database. The upgrade runs afterwards, when `restoreSnapshot` reopens the store.

M3 used a version 1 snapshot that passes validation but whose migration fails, because a table named `effect_compensation_once` blocks the `CREATE INDEX`. In that case:
- The reopen throws "migration failed and was rolled back: there is already a table named effect_compensation_once".
- The live database is now the unupgraded snapshot, and the previous database is gone.
- The owner object is left closed, and every call throws "database is not open".
- The process still holds both profile locks, so a new owner in the same process is refused with "another owner already holds this profile".

The owner fails closed and nothing is sent. Recovery needs a process restart and an operator, and the database that was replaced cannot be recovered from the owner's directory.

**Fix:** upgrade a temporary copy and validate it before replacing the live database, or keep the previous file until the reopen succeeds. Release the locks, or leave the owner usable, when the reopen fails.

### W05-R46 · low · W05.md and the acceptance tests do not fully describe the migration

- W05.md line 33 says "An interrupted migration rolls back and leaves version 0 with no tables". An interrupted upgrade from version 1 rolls back to version 1, with the old index and `migrationLog` `[1]`.
- W05.md's file table lists `apps/owner/migrations/001.sql` but not `002.sql`.
- The upgrade acceptance case checks the index and `migrationLog`, but not that continuity is established after the upgrade. M1 shows that it is.
- No acceptance case covers the compose check's watcher and deferred-start detection. This was part of W05-R42, and W05.md does not claim it.

**Fix:** reword line 33 to cover both starting versions, add `002.sql` to the table, and add the missing assertions or cases.

## Earlier findings W05-R01 to W05-R42

The ported probes reproduce the closing results:
- `probes-recheck`, `final-recheck`, `commit-window-recheck`, `midsession-recheck` and `confirm-new` are identical apart from timings and temporary paths.
- `followup-recheck` and `recheck-new` differ only in timings and temporary paths.
- `observer-trace.mjs` reproduces `observer-traces.json` exactly, with entry digest `2d30aaff464fff9a`.
- `durability-timing.mjs` gives a median of 5.7 ms, p95 10.0 ms, maximum 15.3 ms and reopen 45 ms. The evidence file records 6.1 ms, 10.2 ms and a 65.9 ms reopen.
- Closing K1 `reuseCancelledId` and `id-collision` now return `CONFLICT`. K2 is unchanged.
- K3 is unchanged and is superseded by M1. K3 builds a version 2 database that still has the old index, and an upgraded database cannot be in that state.
- The second-compensation crash matrix (`closing-crash.mjs`) gives 18 points, 0 violations, at most 1 send and 1 active compensation row, 0 replay exceptions, and continuity established everywhere.
- The original crash matrix gives 54 crash points and 8 completed runs: 0 quarantined, at most 1 send, 0 compensations left reserved, 0 generic-dispatch sends and 0 violations. The window swaps are unchanged.

| ID | Status |
|---|---|
| R01 to R11, R13 to R16, R19 to R31, R33 to R39 | Resolved |
| R12 | Open, assigned to W46. P8: 2 sends after restoring the database and witness together. P9: a witness forged with the adjacent key is accepted. |
| R17, R18 | Resolved by documentation |
| R32 | Resolved for the synthetic layer. Binding to an authenticated W04 identity remains a prerequisite for personal or live use. |
| R40 | Resolved, with residual W05-R44 |
| R41 | Resolved, with residual W05-R45 |
| R42 | Resolved for the compensation tests and the behaviour sentence. The compose watcher tests remain open under W05-R46. |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before commit, after commit, after dispatch and before acknowledgement | All pass |
| Lost acknowledgement, missing receipt | Pass |
| Concurrent ownership | **Failed in 1 of 5 full runs** (W05-R43). The in-process refusal and a reachable holder pass; `main.ts hold` loses the lock after GC. |
| Clock rollback, expired grants, corrupted checkpoints, revoked sessions | All pass |
| Incompatible versions | Pass: version 3 databases and snapshots are refused |
| Interrupted migrations | Pass from version 0 (acceptance) and from version 1 (M2: injected fault and four kill points) |
| Old backups | Pass: quarantined, including a version 1 snapshot upgraded on restore. The failing-upgrade path is W05-R45. |
| Personal data disabled, COMPOSE | Pass |
| 100 replays with a restart every 10 | 1 run, 100 duplicate replies, 1 send; observer trace reproduced. The replacement compensation also gives 1 send over 100 replays. |
| Crash matrices | Original: 54 points, 0 violations. Second compensation: 18 points, 0 violations. Upgrade kills: 4 points, all consistent. |

## W04-R10

W04-R10 remains **open and not fully resolved**. These parts hold:
- Expiry survives a restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups, including version 1 snapshots, are quarantined.
- Revocations persist through the single policy gate.
- A reserved compensation is not sent after the original grant is revoked or past its expiry.
- A cancelled compensation that was never sent cannot lead to a second send, including after an upgrade from version 1.

This part remains open:
- W05-R12: a whole-machine restore and a forgery with the adjacent key, assigned to W46.

W04-R10 remains not fully resolved until W46 is independently verified.

## Provenance

Parity under strict sources matched the pinned blobs for C14, C15, C16, C18, C35 and C75. `rights.json`, the T3 notice and W05.md's provenance table are unchanged.

## Probes

All probes are in `probes-migration/`. The earlier directories `probes/`, `probes-followup/`, `probes-final/`, `probes-recheck/`, `probes-confirmation/` and `probes-closing/` are unchanged.

| File | Purpose |
|---|---|
| `witness-util.mjs`, `probes-recheck.mjs`, `followup-recheck.mjs`, `commit-window-recheck.mjs`, `midsession-recheck.mjs`, `final-recheck.mjs`, `recheck-new.mjs`, `confirm-new.mjs`, `durability-timing.mjs`, `crash-child.mjs`, `closing-new.mjs`, `id-collision.mjs`, `observer-trace.mjs` | Unchanged copies of the closing probes |
| `crash-matrix.mjs`, `closing-crash.mjs` | Closing crash matrices; only the child path and a header line changed |
| `migration-new.mjs` | New probes: M1 upgrade on open, M2 interrupted upgrade, M3 restore of older snapshots, M4 ID collisions. An optional second argument selects probes by name prefix. |
| `migration-kill-child.mjs` | Child for M2. It opens a version 1 database and exits at a chosen point in or after the upgrade transaction. |
| `holder-gc.mjs`, `gc-preload.mjs`, `retaining-holder.mjs` | G1: the AW05 holder's lock under garbage collection (W05-R43) |
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |
| `w05-rerun-1.txt` to `w05-rerun-3.txt`, `w05-aw05-alone.txt` | Additional W05 runs |

Outputs:
- `migration-M1-out.json` to `migration-M4-out.json` for M1 to M4
- `holder-gc-out.json` for G1
- `closing-K1-out.json` to `closing-K3-out.json` and `closing-crash-out.json` for the closing probes
- `id-collision-out.json`, `observer-trace-out.json` and `durability-timing-out.json` for the other copied probes
- a matching `*-out.json` file for each other copied probe, including `crash-matrix-out.json`
