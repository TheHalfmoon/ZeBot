# W05 independent restore review · Durable owner and journal

**Decision: pass with findings.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation. I did not change any implementation, test, fixture, lockfile, intake, documentation, evidence or earlier review file. I wrote only this file, `independent-review-restore.json` and `probes-restore/`. The SHA-256 digests of all 269 modified or untracked files outside these paths were identical before and after the review (`probes-restore/tree-before.sha256`).

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the locking review". Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with no duplicate PATH entries. The strict source environment was set, including `ZEBOT_REQUIRE_SOURCE=1`.

## Summary

The three claimed changes hold, with residuals:

- **W05-R47 (resolved except hard links, see W05-R50).** `restoreSnapshot` refuses the following without changing the database, continuity or the directory:
  - the live database by its own path, in upper case, with forward slashes, with dot segments, by its 8.3 short name and through a directory junction
  - its `-wal` and `-shm` files, including `-WAL` in upper case
  - restoration working files, including one reached through a junction

  A **hard link** to the live database is not refused. Restoring from it repeats the W05-R47 data loss: a committed request that was still in the WAL is dropped, and the inbox goes from 2 to 1. W05.md does not mention hard links, but the requirement for this review covers "links to it". A file symbolic link could not be created on this machine without elevation (EPERM), so it is untested.
- **W05-R48 (resolved, with residuals W05-R51 to W05-R53).**
  - **Interruption at all eight points I tested:** the next start recovers safely with no further sends. This includes a torn replacement that writes half the file and a mixed torn replacement (the new first half over the old tail).
    - After a crash during or after replacement, the owner requires reconciliation, and every later restart still requires it.
    - The torn cases, which made the next start fail at the locking review, now put the saved copy back.
  - **Double failures:** in three of four injected variants the owner reports quarantine, keeps the saved copy and the marker, releases the locks on `close()`, and recovers at the next start.
  - **Successful restores:** they stay quarantined.

  The residuals are:
  - a narrow crash window at the next start that loses the quarantine
  - `-wal` and `-shm` files of the saved copy left until the following start
  - one double-failure path where `continuity()` still reports `established`
  - a hand-recovery procedure that does not work for the case it describes
- **W05-R49 (resolved).** The holder runs with `--expose-gc` and collects inside its own process. In 20 holder rounds, including 5 in the test's own form, the second owner was refused right after `holding`, at 1.5 s and at 5 s. With the new cleanup pattern, a holder that exits early, or never reports, fails in 2.3 s instead of hanging.

Every required W05 case passes, and the 100-replay rule holds. The earlier probe outputs match the locking review, except where W05-R47 and W05-R48 deliberately changed behaviour. No critical, high or medium defect remains open. The new findings W05-R50 to W05-R53 are low. Each fails closed and sends nothing.

W05-R12 remains assigned to W46. W04-R10 remains open and not fully resolved. Personal data remains disabled.

## Verification commands

The transcript is in `probes-restore/verification.txt`, produced by `probes-restore/run-verification.ps1`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs`, runs 1 to 3 | 0, 0, 0 | 47 tests, 47 pass, 0 fail each (34.8 s, 34.9 s, 34.5 s) |
| `node --expose-gc --test acceptance/W05.test.mjs`, runs 4 and 5 | 0, 0 | 47 tests, 47 pass, 0 fail each |
| `NODE_OPTIONS="--expose-gc --import=<probes-restore/gc-preload.mjs>" node --test acceptance/W05.test.mjs`, runs 6 and 7 | 0, 0 | 47 tests, 47 pass, 0 fail each. Every process, including the AW05 holder, ran a full GC every 200 ms. |
| `node --test "acceptance/*.test.mjs"` | 0 | 121 tests, 121 pass, 0 fail |
| `node tools/intake/parity.ts --order W01..W05 --offline` | 1 | "unsupported parity scope". The range form is not a supported argument, as in all earlier reviews. |
| `node tools/intake/parity.ts --order W01` to `W05`, each separately, `--offline` | 0 each | Pinned units matched, 0 unavailable. W01: 3 pins, 8 matches. W02: 13 pins, 18 matches. W03: 4 pins, 9 matches. W04: 3 pins, 8 matches. W05: C14, C15, C16, C18, C35 and C75, 11 matches. |
| `node tools/intake/index.ts check --offline` | 0 | Profile synthetic, 5 packages, closure 4 |
| `python -I docs/zebot/execution/check-recovery.py` | 0 | 1080 current cases across 6 runs. Physical P1 pending. |
| `node tools/intake/compose.ts --check` | 0 | 4 checks pass, including "importing the composition started no service, listener or timer" |
| `compose.ts --check --seed changed-allowlist`, `cycle`, `stale-output`, `unknown-seed` | 1 each | Rejected: ineligible feature, cyclic dependency, digest mismatch, unknown seed |
| `compose.ts` with no arguments, `--check --bogus`, `--bogus`, `--check --seed` without a value | 2 each | Usage or "unsupported arguments" message |

The W05 file ran 7 times, for 329 test executions with 0 failures. The `pnpm-lock.yaml` digest `c05e5cb9…e0ec` matches `profile.json`, and the `features.generated.ts` digest `92c94278…0078` matches the pinned composition digest. `git status --short` lists the same 19 entries as at the start of the review. The only addition is new files under the already untracked `docs/zebot/execution/W05-review/`.

## Claimed changes

### W05-R47 · restoring the live database is refused (resolved except hard links)

`restoreSnapshot` resolves the snapshot path with `realpathSync.native` and compares it case-insensitively with the live database, its `-wal` file and its `-shm` file. It also refuses names starting with `<database>.restore-` or `<database>.previous-` (`apps/owner/index.ts` lines 1170 to 1179).

**R1 (`restore-new.mjs`, `restore-new-R1-out.json`).** Each case starts the same way:
1. Submit one request.
2. Close and reopen, which checkpoints the main file.
3. Submit a second request, which stays in the WAL.
4. Stop admission and call `restoreSnapshot`.

A restore from the live main file would drop the second request.

| Snapshot path | Result | Inbox, continuity, files, reopen |
|---|---|---|
| Live path; upper case; forward slashes; dot segments; 8.3 short name (`OWNER~1.SQL`) | Refused | Inbox 2, established, no extra files, reopens established with inbox 2 |
| `-wal`, `-shm`, `-WAL` | Refused | As above |
| The live database through a directory junction | Refused | As above |
| `<database>.restore-operator.sqlite`, `<database>.previous-operator.sqlite`, and a `.previous-` file reached through a junction | Refused | As above. The operator's file remains, and the next start removes it as a leftover. |
| File symbolic link | Not tested | Creating the link failed with EPERM without elevation |
| **Hard link** (`fs.linkSync`) to the live database | **Restored** | **Inbox 2 to 1**, quarantined in memory and after reopen ("database was restored from an older snapshot"). The previous copy was deleted. See W05-R50. |
| `OWNER.SQLITE.previous-operator.sqlite` (a valid backup whose name differs only in case) | Restored | Inbox 2, quarantined. This name is not a working file the owner creates, and the restore lost nothing. The startup cleanup does not remove it, because its filter is case-sensitive. |
| Control: a backup outside the directory | Restored | Inbox 2, quarantined |

The copied locking probe `live-path-restore.mjs` now reports refusal in both of its cases. The uncheckpointed case keeps inbox 1, and the checkpointed case keeps inbox 2. In `locking-new.mjs`, `L3-restore/snapshotIsLiveDatabase` now gives "snapshot is the live database or a restoration working file" instead of the misleading "snapshot belongs to a different workspace".

### W05-R48 · interrupted and failed restoration (resolved, residuals W05-R51 to W05-R53)

Before replacing the live database, `restoreSnapshot` writes and fsyncs `<database>.restore-state.json`, which names the saved copy. At open, `recoverInterruptedRestore` (lines 186 to 227) works as follows:
- If the marker exists, it reports an interruption. It also puts the saved copy back, through `.recovering` and a rename, when the live database fails `quick_check` or has `user_version` 0.
- Without a marker, it puts the saved copy back only when the live database is unreadable.
- It removes leftover `.restore-*` and `.previous-*` files and the marker.

`openOwner` then writes `restore-interrupted-<profile>.json` in the witness directory and quarantines whenever that file exists (lines 550 to 555). The code never clears this file.

**R2 crash matrix (`interrupt-child.mjs`, `restore-new-R2-out.json`).** The child process:
1. Settles eff-1.
2. Takes a backup.
3. Submits a second request.
4. Sends eff-2 once and holds it.
5. Stops admission, restores the backup, and exits with code 86 at the given point.

"Recovered" means the database before the restore, with inbox 2 and eff-2 still held. "Restored" means the snapshot, with inbox 1 and no eff-2.

| Crash point | Next start | Data | Leftovers after the next start | Later restart |
|---|---|---|---|---|
| After staging | Established | Live untouched, inbox 2, eff-2 held and unknown | None | Established |
| After the previous copy | Established | As above | None | Established |
| After the marker was written | Quarantined ("restoration was interrupted") | Live untouched, inbox 2 | None | Quarantined |
| Torn replacement: half of the staged file written over the live database | Quarantined | Recovered from the saved copy, inbox 2, eff-2 held | The saved copy's `-wal` and `-shm` files (W05-R51) | Quarantined. Those files are then removed. |
| Mixed torn replacement: the first half of the staged file over the old tail | Quarantined | Recovered, inbox 2. The mixed file failed `quick_check`. | As above | Quarantined |
| After the replacement | Quarantined | Restored, inbox 1 | None | Quarantined |
| During the reopen | Quarantined | Restored, inbox 1 | None | Quarantined |
| On the success path, just before the marker is removed | Quarantined | Restored, inbox 1 | None | Quarantined |

The child sent eff-1 once and eff-2 once in every case. After the restart, dispatching eff-2 returned `unknown` (recovered cases) or `missing` (restored cases), dispatching eff-1 returned `settled`, and nothing was sent. Crashes before the marker leave the live database untouched and are not quarantined. This matches W05.md, which describes a stop "during replacement".

**Crash during the next start (W05-R51).** After a torn replacement, I started the owner again and let it exit right after it removed `restore-state.json`, before it wrote the witness marker. The live database had already been recovered (inbox 2, eff-2 held), but the interruption was no longer recorded:
- The third and fourth starts were **established**.
- The saved copy's `-wal` and `-shm` files had been left by the crashed start, and the third start removed them.

**R3 double failures (`restore-new-R3-out.json`).** For each case I injected the failures, then checked:
- `continuity()`
- a dispatch and a submission
- the directory
- a new process while the owner was still open
- `close()`
- a new process after close
- the same process after close
- a later restart

| Injected failures | `continuity()` after the failure | Files kept | New process while open | After `close()` |
|---|---|---|---|---|
| Reopen of the restored database fails, then reopen of the saved copy fails | `reconciliation-required` ("restoration failed and the database could not be reopened"), dispatch not allowed | Saved copy and marker. The staged file is removed. | Refused, owner still holds the profile | `close()` succeeds. A new process and the same process both open. The live database is the saved copy (inbox 2), quarantined ("restoration was interrupted"), and the files are removed. |
| Reopen fails, then copying the saved copy back fails | As above | As above | Refused | Opens with the restored database (inbox 1), quarantined, and the files are removed |
| Torn replacement, then copying the saved copy back fails | As above | As above | Refused | Opens with the saved copy put back (inbox 2), quarantined. The saved copy's `-wal` and `-shm` remain until the following start (W05-R51). |
| Copying the live database to the saved copy fails, then the reopen fails | **`established`, dispatch allowed** | The staged file only | Refused | Opens established with inbox 2. The live database was never replaced. See W05-R52. |

In all four cases, the dispatch and the submission after the failure threw "database is not open", and nothing was sent. The copied locking probe `double-fault-restore.mjs` now reports:
- `continuityAfter` `reconciliation-required`
- the saved copy and the marker kept
- `close()` succeeds
- a new process opens quarantined

At the locking review, `close()` threw and the profile stayed locked.

**R4 successful restores (`restore-new-R4-out.json`).**
- **Older snapshot:** quarantined in the running owner ("snapshot restored"), then after two reopens ("database was restored from an older snapshot"). No leftovers, and no interrupted marker.
- **Snapshot taken after admission stopped:** its authority state equals the live database's. It is quarantined in the running owner and opens established after a restart. This is consistent, because the witness matches and no data differs.

**Hand recovery (`restore-new-R5-out.json`).** I damaged the saved copy after a torn replacement:
- Startup fails closed with "interrupted restoration left the database unreadable and no readable previous copy exists; operator recovery is required". All files are kept, and a second start gives the same error.
- I then followed W05.md: I copied `<database>.previous-<id>.sqlite` over `<database>`, removed `-wal` and `-shm`, and started the owner. It failed again with the same error. See W05-R53.

The locking probe's crash cases (`locking-new.mjs`, L5) confirm the change: the torn case now recovers (quarantined, eff-2 held), where the locking review got "database disk image is malformed".

### W05-R49 · the holder collects inside its own process, and cleanup cannot hang (resolved)

`main.ts hold` calls `gc()`, when the holder has it, before printing `holding` and every 200 ms afterwards. AW05 spawns the holder with `--expose-gc`. In `finally`, the test waits for exit only when `exitCode` and `signalCode` are both null, then destroys the holder's pipes.

**Holder rounds (`holder-gc.mjs`, `holder-gc-out.json`, 5 rounds each):**

| Holder | Refused right after `holding` | Refused at 1.5 s | Refused at 5 s | Holder alive at 5 s | Opened after kill |
|---|---|---|---|---|---|
| `main.ts hold` without flags | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |
| `--expose-gc main.ts hold`, as in the acceptance test | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |
| `main.ts hold`, full GC every 200 ms through the preload | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |
| Retaining holder, full GC every 200 ms (control) | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 | 5 of 5 |

**Cleanup (`early-exit-new-pattern.test.mjs`, `early-exit-new-pattern-out.txt`).** I copied the current wait and cleanup code from AW05 and ran it against two children:
- A child that exits at once fails with "holder exited".
- A child that never reports `holding`, with the timeout shortened to 2 s, fails with "holder did not report holding" and is killed.

The run finished in 2.3 s. The locking review's copy of the old pattern ran 214 s without a result. `gc-visible.test.mjs` still shows that `--expose-gc` on `node --test` reaches only the test process, which is why the holder needs its own flag.

## New findings

### W05-R50 · low · A hard link to the live database is still restored over it

The guard compares resolved path strings. `realpathSync.native` resolves junctions and short names, but a hard link has its own path, so `restoreSnapshot(<hard link>)` passes the guard. The staged copy is taken from the link's main file, which lacks the WAL-only commit. In R1, the restore succeeded:
- the inbox went from 2 to 1
- the saved copy was deleted
- the owner was quarantined in memory and after reopen

This is the same data loss as W05-R47, by another name for the same file. Restoring needs admission stopped and an operator who passes a link to the live database. It fails closed and sends nothing.

**Fix:** compare file identity rather than path text. For example, compare `statSync(path, {bigint: true})` `dev` and `ino` of the snapshot with those of the live database, `-wal` and `-shm`. Alternatively, refuse a snapshot whose link count is above 1. Also test or document file symbolic links.

### W05-R51 · low · The next start can lose the interruption record, and it leaves the saved copy's WAL and SHM files

- **Lost record.** `recoverInterruptedRestore` removes `restore-state.json` and the leftovers at line 224. The witness marker that keeps later restarts quarantined is written only at lines 551 to 553, after `new Store`, `recoverInternal()` and `checkContinuity()`. If the process stops or `openOwner` throws in between, no record of the interruption remains. In R2, a start that stopped right after removing the marker led to established third and fourth starts.

  The recovered database there is the state from before the restore, and it matches the witness. eff-2 stayed held and unknown, and nothing was sent. However, "interrupted restoration requires reconciliation on later restarts" does not hold in this window. If the start stops after a crash past the replacement, the restored snapshot is live, and the older-snapshot check should still quarantine it. I did not test that variant.
- **Leftover WAL and SHM.** The function lists leftovers before `readableDatabase` opens the saved copy. That open creates the copy's `-wal` and `-shm` files, which the list does not contain, so they stay until the following start. I saw this after both torn cases and after the torn double failure.

**Fix:** write and fsync the witness marker before removing `restore-state.json`, for example by passing the witness path to the recovery step. Remove the saved copy with `removeDatabaseFiles`, or list leftovers after probing.

### W05-R52 · low · One double-failure path still reports `established`

If copying the live database to the saved copy fails (line 1201) and the reopen in that catch block (line 1203) also fails, `storeUnavailable` is not set:
- `continuity()` reports `established` with `dispatchAllowed: true`, although the store is closed.
- Dispatch and submission throw "database is not open", so nothing is sent.
- The staged file is left until the next start, which removes it and opens established. The live database was never replaced.

W05.md says that `continuity()` reports reconciliation when restoration fails and the owner cannot reopen.

**Fix:** in that catch block, set `storeUnavailable` and quarantine when the reopen fails, as the second catch block does.

### W05-R53 · low · The hand-recovery procedure and the evidence are out of date

- **Hand recovery.** W05.md says that when startup reports that no readable previous copy exists, the operator should copy `<database>.previous-<id>.sqlite` over `<database>`, remove `-wal` and `-shm`, and start again. That error is raised only when every saved copy is unreadable, so this copies an unreadable file. It also leaves `restore-state.json` in place, so the next start raises the same error (R5).

  The procedure should name a usable source, such as another backup or the staged `<database>.restore-*.sqlite` snapshot (which leaves the owner restored, not recovered). It should also say to remove `restore-state.json`, and that the owner requires reconciliation afterwards.
- **Evidence.** `W05-evidence/` was last written at 22:25, before the changes after the migration and locking reviews. `w05-test.txt` records 42 W05 tests and `acceptance.txt` records 116 acceptance tests, while the current tree has 47 and 121. Earlier rounds regenerated the evidence after each change (W05-R36, W05-R39).

**Fix:** correct the procedure as above and regenerate the evidence from the current tree.

## Earlier findings W05-R01 to W05-R49

I copied the locking-review probes into `probes-restore/` and reran them with `--expose-gc`, all with exit code 0 (`probe-runs.txt`). I compared their outputs with `probes-locking/` after normalising temporary paths, UUIDs and timing fields (`compare-outputs.mjs`, `compare-outputs-out.json`, `diff-keys.mjs`):

- **Identical outputs:** `crash-matrix`, `closing-crash`, `observer-trace`, `migration-new`, `id-collision`, `probes-recheck`, `followup-recheck`, `commit-window-recheck`, `midsession-recheck` and `final-recheck`.
- **Differences only in temporary directory names inside error text:** `closing-new` (1 line), `recheck-new` (4 lines) and `confirm-new` (1 line).
- **Differences where W05-R47 and W05-R48 changed behaviour:**
  - `locking-new`: the live-path case is refused; the torn crash recovers and is quarantined; the replaced and reopening crashes now report "restoration was interrupted"; the marker appears among the files left by the crash.
  - `live-path-restore`: both cases are refused.
  - `double-fault-restore`: quarantined, files kept, `close()` releases the locks.

  The lock lifecycle (L2), the other restore cases (L3) and the step collisions (L4) are unchanged.
- **Timing only:** `durability-timing` gave a median of 8.9 ms, p95 12.2 ms, maximum 15.7 ms and reopen 93 ms. The locking review, on a loaded machine, measured p95 19.2 ms.

**Crash matrices:**
- Original: 62 entries (54 crash points and 8 completed runs). 0 violations, at most 1 send in total.
- Second compensation: 20 entries. 0 violations, at most 1 send.

**100 replays:** `observer-trace` reproduces the evidence:
- recovery reports `effect-1` unknown
- 100 replays give the outcome `unknown` with 0 sends
- unknown evidence keeps the hold, and present evidence verifies and settles
- 1 observer send, with entry digest `2d30aaff464fff9a`
- the journal verifies, with 5 events

M1 gives 0 further sends over 100 replays of the replacement compensation. L4 gives 100 colliding replays that all return `CONFLICT`, and 0 further sends over 100 replays of a fresh ID.

| ID | Status |
|---|---|
| R01 to R11, R13 to R16, R19 to R31, R33 to R46 | Resolved |
| R12 | Open, assigned to W46. P8 (2 sends after restoring the database and the witness together) and P9 (a witness forged with the adjacent key is accepted) are unchanged. |
| R17, R18 | Resolved by documentation |
| R32 | Resolved for the synthetic layer. Binding approval to an authenticated W04 identity remains a prerequisite for personal or live use. |
| R47 | Resolved except hard links, which are reported as W05-R50 |
| R48 | Resolved. Residuals are reported as W05-R51 to W05-R53. |
| R49 | Resolved |
| R50 to R53 | New, low, open |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before transaction commit | Pass: AW05 crash-before-commit test, crash matrix, commit-window recheck |
| Crash after transaction commit | Pass: AW05 crash-after-commit, and a crash between the database commit and witness finalization |
| Crash after dispatch | Pass: held, unknown, never resent (AW05, observer trace, R2) |
| Lost acknowledgement, missing receipt | Pass (AW05) |
| Concurrent ownership | Pass: 7 of 7 full runs, 20 of 20 holder rounds including GC inside the holder, in-process refusal, the shared-witness database copy refused, and a profile still held during a double failure |
| Repeated delivery | Pass: retries return the committed run, and a different digest returns `CONFLICT` |
| Clock rollback | Pass: W04-R10 tests and PE08, PE16, PE17 |
| Expired grants | Pass: expiry survives restart, a missing checkpoint and rollback. The compensation permit is bounded by grant expiry. |
| Corrupted checkpoints | Pass: corrupted continuity records fail closed, and a missing W04 checkpoint keeps the gate expired |
| Revoked sessions | Pass: persist across restart |
| Incompatible database versions | Pass: version 3 databases and snapshots are refused, and version 0 snapshots are refused |
| Interrupted migrations | Pass: from version 0 (acceptance) and from version 1 (M2 injected fault and four kill points) |
| Restoration from old backups | Pass: quarantined in the running owner and after reopen. Failed restores leave the live database unchanged. Interrupted restores recover at every tested point and stay quarantined. Residuals are W05-R50 to W05-R53. |
| 100 replays of the same event | Pass: 1 verified result, or an explicit unknown with 0 automatic repetitions (observer trace, M1, L4) |
| Personal data | Disabled. `toolchains.json` has `personalData.enabled: false` and requires a qualified encrypted driver and WAL and restore proof. The acceptance case passes. |

The two new acceptance tests pass in 7 of 7 runs:
- "W05 refuses to restore the live database onto itself" (`acceptance/W05.test.mjs` line 502)
- "W05 recovers a restoration interrupted while the live database was being replaced" (line 520)

## W04-R10 and W05-R12

W04-R10 remains **open and not fully resolved**. The parts listed in the locking review still hold:
- Expiry survives restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups are quarantined, including version 1 snapshots and interrupted restores.
- Revocations persist through the single policy gate.
- A reserved compensation is not sent after the original grant is revoked or past its expiry.
- A cancelled compensation that was never sent cannot lead to a second send.

W05-R12 remains assigned to W46: a whole-machine restore, and a forgery with the witness key stored beside it, are still undetected (P8 and P9 unchanged). The new interruption marker is stored beside the witness, so W46's rollback resistance has to cover it too. W04-R10 must stay open until the W46 obligations are independently verified.

## Provenance

Under strict sources, parity matched the pinned blobs for C14, C15, C16, C18, C35 and C75 with 0 units unavailable. W05.md's provenance table and the T3 Code notice path are as recorded.

## Probes

All files are in `probes-restore/`.

| File | Purpose |
|---|---|
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |
| `tree-before.sha256` | Digests of the reviewed tree before the review, rechecked at the end: 269 files, 0 differences |
| `restore-new.mjs`, `interrupt-child.mjs`, `restore-new-R1-out.json` to `restore-new-R5-out.json` | R1 refusal variants (W05-R47, W05-R50); R2 eight crash points and a crash during the next start (W05-R48, W05-R51); R3 four double failures (W05-R52); R4 successful restores; R5 no readable saved copy and the documented hand recovery (W05-R53) |
| `holder-gc.mjs`, `retaining-holder.mjs`, `holder-gc-out.json` | Holder rounds under GC, including the acceptance test's `--expose-gc` form (W05-R49) |
| `early-exit-new-pattern.test.mjs`, `early-exit-new-pattern-out.txt` | The current AW05 wait and cleanup pattern against an early exit and a silent holder (W05-R49) |
| `gc-preload.mjs`, `gc-visible.test.mjs`, `gc-visible-out.txt` | Forced GC preload, and a check of where `gc` is exposed under `node --test` |
| `compare-outputs.mjs`, `compare-outputs-out.json`, `diff-keys.mjs` | Comparison of the rerun probe outputs with `probes-locking/` |
| `probe-runs.txt` | Exit codes and durations of the rerun probes |
| `locking-new.mjs`, `restore-crash-child.mjs`, `live-path-restore.mjs`, `double-fault-restore.mjs`, `crash-matrix.mjs`, `closing-crash.mjs`, `migration-new.mjs`, `migration-kill-child.mjs`, `crash-child.mjs`, `witness-util.mjs`, `probes-recheck.mjs`, `followup-recheck.mjs`, `commit-window-recheck.mjs`, `midsession-recheck.mjs`, `final-recheck.mjs`, `recheck-new.mjs`, `confirm-new.mjs`, `closing-new.mjs`, `id-collision.mjs`, `observer-trace.mjs`, `durability-timing.mjs` | Copies of the locking-review probes with only probe directory paths changed, each with its `*-out.json` |
