# W05 independent locking review · Durable owner and journal

**Decision: pass with findings.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation. I did not change any implementation, test, fixture, lockfile, intake, documentation or earlier review file. I wrote only this file, `independent-review-locking.json` and `probes-locking/`. The SHA-256 digests of all 217 modified or untracked files outside these paths were identical before and after the review (`probes-locking/tree-before.sha256`).

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the migration review". Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with no duplicate PATH entries. The strict source environment was set, including `ZEBOT_REQUIRE_SOURCE=1`.

## Summary

All four claimed changes hold:

- **W05-R43 (resolved).** The single-owner case passed in 7 of 7 full runs of `acceptance/W05.test.mjs`:
  - 3 runs without flags.
  - 2 runs with `--expose-gc`.
  - 2 runs that forced a full garbage collection every 200 ms in every Node process, including the AW05 holder.

  In 15 cross-process rounds, the second owner was refused right after `holding`, at 1.5 s and at 5 s, in every round. This includes 5 rounds with `main.ts hold` under forced garbage collection, the variant that failed 3 of 3 rounds in the migration review.
- **W05-R44 (resolved).** A compensation whose step collides with an existing action step returns `CONFLICT`:
  - The database is unchanged and the approval stays unused.
  - 100 replays all return `CONFLICT`.
  - A fresh ID then sends once.
  - No false conflict occurs for another revision or another run.
- **W05-R45 (resolved, with residuals in W05-R48).** Restoration stages and upgrades a copy before it replaces the live database. I tested 14 restore cases. Every failure, including four failures injected after staging, left:
  - the live database unchanged in every compared field (user version, authority sequence, inbox, effects, decisions, approvals)
  - continuity established
  - no staged or previous files

  A valid restore afterwards succeeded. Successful restores of version 2 and version 1 snapshots stayed quarantined in the running owner and after two reopens.
- **W05-R46 (resolved).** W05.md describes an interrupted upgrade from version 1 and lists `002.sql`. The upgrade test asserts continuity, and acceptance tests cover the failed upgrade of a restored snapshot, the step collision and the compose detection of a watcher and a deferred timer. All of these pass.

Every required W05 case passes, and the 100-replay rule holds. No critical, high or medium defect remains open. I report three new low findings:

- **W05-R47.** `restoreSnapshot` no longer refuses the live database path. In one case it replaced the live database with its own stale main file and dropped a committed request.
- **W05-R48.** A crash inside `restoreSnapshot` leaves files and can leave a malformed live database, which needs undocumented operator recovery. A double failure leaves the owner closed with its profile locks held until the process exits.
- **W05-R49.** The AW05 test does not force garbage collection in the holder. It also hangs, rather than failing, if the holder exits before reporting `holding`.

W05-R12 remains assigned to W46. W04-R10 remains open and not fully resolved. Personal data remains disabled.

## Verification commands

The transcript is in `probes-locking/verification.txt`, produced by `probes-locking/run-verification.ps1`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | 6 workspace projects, lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs`, runs 1 to 3 | 0, 0, 0 | 45 tests, 45 pass, 0 fail each (33.3 s, 34.2 s, 32.9 s) |
| `node --expose-gc --test acceptance/W05.test.mjs`, runs 4 and 5 | 0, 0 | 45 tests, 45 pass, 0 fail each |
| `NODE_OPTIONS="--expose-gc --import=<probes-locking/gc-preload.mjs>" node --test acceptance/W05.test.mjs`, runs 6 and 7 | 0, 0 | 45 tests, 45 pass, 0 fail each. Every process, including the AW05 holder, ran a full GC every 200 ms. |
| `node --test "acceptance/*.test.mjs"` | 0 | 119 tests, 119 pass, 0 fail, 0 cancelled, 0 skipped |
| `node tools/intake/parity.ts --order W01..W05 --offline` | 1 | "unsupported parity scope". The range form is not a supported argument, as in all earlier reviews. |
| `node tools/intake/parity.ts --order W01` to `W05`, each separately, `--offline` | 0 each | Pinned units matched, 0 unavailable. W01: 3 pins, 8 matches. W02: 13 pins, 18 matches. W03: 4 pins, 9 matches. W04: 3 pins, 8 matches. W05: C14, C15, C16, C18, C35 and C75, 11 matches. |
| `node tools/intake/index.ts check --offline` | 0 | Profile synthetic, 5 packages, closure 4 |
| `python -I docs/zebot/execution/check-recovery.py` | 0 | 1080 current cases across 6 runs. Physical P1 pending. |
| `node tools/intake/compose.ts --check` | 0 | 4 checks pass, including "importing the composition started no service, listener or timer" |
| `compose.ts --check --seed changed-allowlist`, `cycle`, `stale-output`, `unknown-seed` | 1 each | Rejected: ineligible feature, cyclic dependency, digest mismatch, unknown seed |
| `compose.ts` with no arguments, `--check --bogus`, `--bogus`, `--check --seed` without a value | 2 each | Usage or "unsupported arguments" message |

The W05 file ran 7 times, for 315 test executions with 0 failures. The `pnpm-lock.yaml` digest `c05e5cb9…e0ec` matches `profile.json`, and the `features.generated.ts` digest `92c94278…0078` matches the pinned composition digest. `git status --short` lists the same 19 entries as at the start of the review. The only addition is new files under the already untracked `docs/zebot/execution/W05-review/`.

## Claimed changes

### W05-R43 · the single-owner lock survives garbage collection (resolved)

`claimOwner` adds each lock connection to a module-level `heldLocks` set and removes it only in the release function (`apps/owner/store.ts` lines 90 to 110). `main.ts hold` keeps its owner referenced through a one-second interval. AW05 waits for `holding` with a 30-second timeout, waits 1.5 s, opens a second owner, and kills the holder in `finally`.

**Cross-process (L1, `holder-gc.mjs`, 5 rounds per variant):**

| Holder | Refused right after `holding` | Refused at 1.5 s | Refused at 5 s | Holder alive at 5 s | Opened after kill |
|---|---|---|---|---|---|
| `main.ts hold`, as in the acceptance test | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |
| `main.ts hold`, full GC every 200 ms | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |
| Retaining holder, full GC every 200 ms (control) | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |

**In one process (L2, `locking-new.mjs` under `--expose-gc`):**
- An owner dropped without `close()` keeps the profile after five forced GCs.
- 200 open and close cycles fail 0 times and leave nothing held.
- The failure paths in `openOwner` release what they took: a different workspace, a busy witness lock (the second owner's database lock is released) and an incompatible version (the second attempt gives the same version error, not "another owner").

The trade-off of the change is that a lock is now released only by `close()` or by process exit. W05-R48 shows a path where `close()` does not release.

### W05-R44 · compensation step collision returns CONFLICT (resolved)

`compensate()` now also checks `(run, 'compensate-' + id, rev)` before the reservation (`apps/owner/index.ts` lines 1017 to 1021).

**L4 and M4:**
- **Same run and revision:** `CONFLICT` ("compensation ID is already used"). The compared database fields are unchanged, `approval-1` stays unused and 100 replays all return `CONFLICT` with 0 sends. comp-3 then sends once, and 100 further replays of comp-3 through `compensate()` and `dispatch()` send nothing.
- **Another revision or another run:** comp-2 sends once, as it should, and 100 replays are duplicates.

I looked for other unique keys that could still throw:
- Decisions are created only by `compensate()`.
- The active business-key index covers only `kind = 'action'`.
- The outbox key is the new effect ID.

I found no remaining raw constraint path.

### W05-R45 · restore stages and upgrades a copy first (resolved, residuals W05-R48)

`restoreSnapshot` works in this order:
1. Validates and copies the snapshot to `<database>.restore-<uuid>.sqlite`, then opens and upgrades that copy.
2. Checkpoints and closes the live database, then copies it to `<database>.previous-<uuid>.sqlite`.
3. Replaces the live database with the staged copy and reopens it.
4. On failure, copies the previous file back and reopens it.
5. Always removes both files.

**L3 restore cases (`locking-new.mjs`).** Before each restore, eff-2 was sent once and held. A "clean directory" means no staged or previous file was left after the restore and at the end.

| Case | Result | Owner after the restore | Directory |
|---|---|---|---|
| Version 2 snapshot | Restored. Retained key eff-2 is reported. | Quarantined. Still quarantined after two reopens ("database was restored from an older snapshot"). Dispatch and compensation are refused, with 0 sends. | Clean |
| Version 1 snapshot | Restored and upgraded to version 2 | Quarantined, as for version 2 | Clean |
| Version 1 snapshot whose upgrade fails | Throws "migration failed and was rolled back" | Live database unchanged. Continuity established, the journal verifies, reads work. A valid restore afterwards succeeds and is quarantined. | Clean |
| Version 0, version 3, damaged pages, other workspace, not SQLite, missing file | Throws the matching error | Live database unchanged, continuity established, reopened twice established | Clean |
| Injected failure copying the live database to the previous file | Throws | The store reopens, live unchanged, established. A later valid restore works. | Clean |
| Injected torn replacement (half the staged file written over the live database, then an error) | Throws | The previous copy is put back. Live unchanged, established. A later valid restore works. | Clean |
| Injected failure revalidating the staged file | Throws | Live unchanged, established. A later valid restore works. | Clean |
| Injected failure reopening the replaced database (first exec) | Throws | The previous copy is put back. Live unchanged, established. A later valid restore works. | Clean |
| Injected failure in `quick_check` of the replaced database | Throws | As above | Clean |

The migration review's M3 cases, rerun with `migration-new.mjs`, now differ only where W05-R45 changed behaviour. A version 1 snapshot whose upgrade fails leaves the live database at version 2 with continuity established and reopens established. Before the change, the owner was left closed. The replacement-compensation case is unchanged: one send in total, the retained key `comp-2` is held, and the owner stays quarantined.

Residual paths that the claim does not cover are reported under W05-R47 and W05-R48.

### W05-R46 · documentation and tests (resolved)

- W05.md line 33 now covers both starting versions: version 0 with no tables for a new database, and version 1 for an upgrade.
- The file table lists `002.sql`.
- The upgrade test asserts `continuity().state === 'established'` (`acceptance/W05.test.mjs` line 392).
- New acceptance tests, all passing in 7 of 7 runs:
  - "keeps the live database when a restored snapshot cannot be upgraded" (line 447)
  - "returns CONFLICT when a compensation step collides with an existing action step" (line 476)
  - "COMPOSE rejects a composition that starts a watcher or a deferred timer during import" (line 923). This test asserts that the failures mention `started resources` together with `FSEVENTWRAP|STATWATCHER` or `Timeout`, so it does not pass because of an unrelated failure.

The documentation omissions in W05-R47 and W05-R48 are new.

## New findings

### W05-R47 · low · `restoreSnapshot` no longer refuses the live database path

`restoreFile` refuses a snapshot whose path equals its target. `restoreSnapshot` now calls it twice: first with the snapshot and the staging file as target, then with the staging file and the live database as target. Neither call compares the snapshot with the live database, so the guard "snapshot is the live database" no longer applies to `restoreSnapshot`.

`live-path-restore.mjs` passes `p.database` as the snapshot:

- **Uncommitted WAL frames.** The live main file did not yet contain the workspace row. The staged copy of the main file passed the first check. The second check then failed with the misleading "snapshot belongs to a different workspace", and the previous copy was put back. The live database and continuity were unchanged.
- **Main file checkpointed by close and reopen, then one more submission in the WAL.** The restore succeeded. The live database was replaced by its own stale main file, and the inbox went from 2 to 1. The owner was quarantined in memory and after reopen ("database was restored from an older snapshot"). The previous file was deleted, so the dropped committed request cannot be recovered from the owner directory.

**Impact:**
- An operator error during an admission-stopped rollback discards committed state that the operator did not intend to roll back.
- The owner fails closed: it is quarantined and nothing is resent. The witness still covers the uncertain keys.

**Fix:** in `restoreSnapshot`, refuse a snapshot whose resolved path equals the live database, case-insensitively and after resolving links, before staging. Optionally also refuse the live `-wal` and `-shm` files and the staging and previous names.

### W05-R48 · low · Crashes and double failures inside `restoreSnapshot` are not cleaned up or documented, and a double failure leaves the profile locked

**Crash points (L5, `restore-crash-child.mjs`).** Before the restore, eff-1 was settled and eff-2 was sent once and held. The child process exits with code 86 at each point.

| Crash point | Files left in the database directory | Next start |
|---|---|---|
| After staging, before the live database is closed | `owner.sqlite.restore-<uuid>.sqlite` | Established. eff-2 is still held and reported unknown; dispatch returns unknown. 0 sends. |
| After the live database was copied to the previous file | The previous and staged files | As above |
| Halfway through copying the staged file over the live database | The previous file, plus the staged file and its WAL and SHM files | **Refuses to open: "database disk image is malformed".** Copying the previous file back by hand reopens established. |
| After the replacement, before the reopen | The previous file, plus the staged file and its WAL and SHM files | Quarantined ("database was restored from an older snapshot"), 0 sends |
| During the reopen of the replaced database | Same as above | Quarantined, 0 sends |

The next start neither removes these files nor reports them. The torn case fails closed, but recovery needs an operator to find and copy the `.previous-*` file. Neither W05.md nor the rollback section describes this. This is still better than before the change, when no previous copy existed.

**Double failure (L8, `double-fault-restore.mjs`).** The reopen of the replaced database fails, and the reopen of the saved previous copy also fails. `restoreSnapshot` throws "injected reopen failure 2", and the live file is the restored previous copy. After that:
- The owner's store is closed, and `counts()` throws "database is not open".
- `continuity()` still reports `established`.
- `close()` throws "database is not open" before `witness.close()` and `release()` run.
- A second `close()` returns silently, because `closed` is already set.
- The profile stays locked: a new owner is refused in the same process and in a new process ("another owner already holds this profile").

Since W05-R43, `heldLocks` keeps the lock connections referenced, so the locks stay held until the process exits. Before W05-R43, garbage collection would eventually have released them. This needs two consecutive open failures, fails closed and sends nothing.

**Fix:**
- In `close()`, run `witness.close()` and `release()` in `finally` blocks.
- When the fallback reopen in `restoreSnapshot` fails, mark the owner closed and release its locks.
- At startup, detect `.restore-*` and `.previous-*` files, require reconciliation or report them, and document the recovery procedure.

### W05-R49 · low · AW05 does not force GC in the holder and hangs if the holder exits before `holding`

**GC is not forced in the holder.** The test calls `globalThis.gc()` when it is available. That call runs in the test process, not in the spawned holder:
- `gc-visible.test.mjs` shows that under `node --expose-gc --test`, the test process has `gc` and a process it spawns does not.
- The holder is spawned with `process.execPath` and no `--expose-gc`.

The test therefore relies on the 1.5 s wait. In the migration review, the defect showed up within 1.5 s in 2 of 3 unforced rounds, so a regression would probably be caught, but not deterministically.

**The `finally` block can hang.** If the holder exits before printing `holding`, for example because it cannot open the owner, the wait rejects. The `finally` block then waits for an `exit` event that has already been emitted, and the holder's open stdin pipe keeps the test runner alive. `early-exit-pattern.test.mjs` copies the pattern with a child that exits immediately. It ran 214 s without a result until I stopped it (`early-exit-pattern-out.txt`).

A holder start failure would therefore appear as a hang rather than a failure, which the W05-R43 test change set out to avoid.

**Fix:**
- Force GC inside the holder, for example by spawning it with `--expose-gc` and having `hold` call `gc()` before printing `holding`.
- In `finally`, wait for exit only when `holder.exitCode === null && holder.signalCode === null`, and destroy the stdio pipes.

## Earlier findings W05-R01 to W05-R46

I copied the migration-review probes into `probes-locking/`, changing only the child script paths. I compared their outputs with `probes-migration/` after normalising temporary paths, UUIDs and timing fields (`compare-outputs.mjs`, `compare-outputs-out.json`):

- **Identical outputs:** `crash-matrix`, `closing-crash`, `observer-trace`, `id-collision`, closing K1 to K3, migration M1 and M2, `probes-recheck`, `followup-recheck`, `commit-window-recheck`, `midsession-recheck` and `final-recheck`.
- **Differences only in temporary directory names inside error stacks:** `recheck-new` (4 lines) and `confirm-new` (1 line).
- **Differences where W05-R44 and W05-R45 changed behaviour, as described above:** migration M3 and M4.
- **Timing only:** `durability-timing` gave a median of 7.6 ms, p95 19.2 ms, maximum 22.4 ms and reopen 47 ms. The migration review measured p95 10.0 ms. The machine was loaded, and the P2 acceptance case passed in all 7 runs.

**Crash matrices:**
- Original: 62 entries (54 crash points and 8 completed runs, as before). 0 violations, at most 1 send in total, continuity established after every crash and its second restart.
- Second-compensation: 20 entries. 0 violations, at most 1 send.

**100 replays:** `observer-trace` reproduces the evidence:
- recovery reports `effect-1` unknown
- 100 replays give the outcome `unknown` with 0 sends
- unknown evidence keeps the hold, and present evidence verifies and settles
- 1 observer send, with entry digest `2d30aaff464fff9a`
- the journal verifies, with 5 events

M1 gives 0 further sends over 100 replays of the replacement compensation with restarts. M2 gives continuity established after the injected fault and after kills at four points, with `migrationLog` `[1, 2]` and one send.

| ID | Status |
|---|---|
| R01 to R11, R13 to R16, R19 to R31, R33 to R46 | Resolved. R45 has residuals reported as W05-R48. |
| R12 | Open, assigned to W46. P8: 2 sends after restoring the database and the witness together. P9: a witness forged with the adjacent key is accepted. Both unchanged. |
| R17, R18 | Resolved by documentation |
| R32 | Resolved for the synthetic layer. Binding approval to an authenticated W04 identity remains a prerequisite for personal or live use. |
| R47 to R49 | New, low, open |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before transaction commit | Pass: AW05 crash-before-commit test, crash matrix, commit-window recheck |
| Crash after transaction commit | Pass: AW05 crash-after-commit and crash between the database commit and witness finalization |
| Crash after dispatch | Pass: held, unknown, never resent (AW05, observer trace) |
| Lost acknowledgement, missing receipt | Pass (AW05) |
| Concurrent ownership | Pass: 7 of 7 full runs, 15 of 15 holder rounds including forced GC in the holder, in-process refusal, and the shared-witness database copy |
| Repeated delivery | Pass: retries return the committed run, and a different digest returns `CONFLICT` |
| Clock rollback | Pass: W04-R10 tests and PE08, PE16, PE17 |
| Expired grants | Pass: expiry survives restart, a missing checkpoint and rollback. The compensation permit is bounded by grant expiry. |
| Corrupted checkpoints | Pass: corrupted continuity records fail closed, and a missing W04 checkpoint keeps the gate expired |
| Revoked sessions | Pass: persist across restart |
| Incompatible database versions | Pass: version 3 databases and snapshots are refused, version 0 snapshots are refused |
| Interrupted migrations | Pass: from version 0 (acceptance) and from version 1 (M2 injected fault and four kill points) |
| Restoration from old backups | Pass: quarantined, including after reopen and after upgrade from version 1. Failed restores leave the live database and continuity unchanged. Crash and double-failure residuals are W05-R48, and the live-path residual is W05-R47. |
| 100 replays of the same event | Pass: 1 verified result, or an explicit unknown with 0 automatic repetitions (observer trace, M1, L4) |
| Personal data | Disabled. `toolchains.json` has `personalData.enabled: false`, requiring a qualified encrypted driver and WAL/restore proof, and the acceptance case passes. |

## W04-R10 and W05-R12

W04-R10 remains **open and not fully resolved**. The parts listed in the migration review still hold:
- Expiry survives restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups, including version 1 snapshots, are quarantined.
- Revocations persist through the single policy gate.
- A reserved compensation is not sent after the original grant is revoked or past its expiry.
- A cancelled compensation that was never sent cannot lead to a second send.

W05-R12 remains assigned to W46: a whole-machine restore, and a forgery with the witness key stored beside it, are still undetected (P8, P9 unchanged). W04-R10 must stay open until the W46 obligations are independently verified.

## Provenance

Under strict sources, parity matched the pinned blobs for C14, C15, C16, C18, C35 and C75 with 0 units unavailable. W05.md's provenance table and the T3 Code notice path are as recorded.

## Probes

All files are in `probes-locking/`.

| File | Purpose |
|---|---|
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |
| `tree-before.sha256` | Digests of the reviewed tree before the review, rechecked at the end: 217 files, 0 differences |
| `gc-preload.mjs`, `gc-visible.test.mjs` | Forced GC preload, and a check of where `gc` is exposed under `node --test` |
| `holder-gc.mjs`, `retaining-holder.mjs`, `holder-gc-out.json` | L1: cross-process holder under GC (W05-R43) |
| `locking-new.mjs`, `restore-crash-child.mjs`, `locking-new-out.json` | L2 lock lifecycle, L3 restore cases with injected failures, L4 step collisions, L5 crashes inside `restoreSnapshot` |
| `live-path-restore.mjs`, `live-path-restore-out.json` | L6: the live database path as the snapshot (W05-R47) |
| `early-exit-pattern.test.mjs`, `early-exit-pattern-out.txt` | L7: the AW05 wait pattern when the holder exits early (W05-R49) |
| `double-fault-restore.mjs`, `double-fault-restore-out.json` | L8: both reopens fail inside `restoreSnapshot` (W05-R48) |
| `compare-outputs.mjs`, `compare-outputs-out.json` | Comparison of copied probe outputs with `probes-migration/` |
| `witness-util.mjs`, `probes-recheck.mjs`, `followup-recheck.mjs`, `commit-window-recheck.mjs`, `midsession-recheck.mjs`, `final-recheck.mjs`, `recheck-new.mjs`, `confirm-new.mjs`, `closing-new.mjs`, `id-collision.mjs`, `observer-trace.mjs`, `durability-timing.mjs`, `crash-child.mjs` | Unchanged copies of the migration-review probes, each with its `*-out.json` |
| `crash-matrix.mjs`, `closing-crash.mjs`, `migration-new.mjs`, `migration-kill-child.mjs` | Copies with only the child script path and a header line changed, with their `*-out.json` |
