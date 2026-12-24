# W05 independent final recovery review · Durable owner and journal

**Decision: pass with findings.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation. I did not change any implementation, test, fixture, lockfile, intake, documentation, evidence or earlier review file. I wrote only this file, `independent-review-recovery-final.json` and `probes-recovery-final/`. The SHA-256 digests of all 331 modified or untracked files outside these paths were identical before and after the review (`probes-recovery-final/tree-before.sha256`).

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the restore review". Compared with the restore review, only `apps/owner/index.ts`, `acceptance/W05.test.mjs` and `W05.md` changed. Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with no duplicate PATH entries. The strict source environment was set, including `ZEBOT_REQUIRE_SOURCE=1`.

## Summary

All four claimed changes hold:

- **W05-R50 (resolved).** `restoreSnapshot` now also compares file identity (`sameFile`, which compares `statSync` `ino` and `dev`). Each of the following hard links was refused, with the inbox, continuity, directory and reopen unchanged:
  - a hard link to the live database from another directory, from inside the data directory, and through a junction
  - hard links to the `-wal` and `-shm` files

  A hard link to a separate backup still restores, so the check does not refuse every linked file.
- **W05-R51 (resolved).** Recovery writes the witness-directory interruption record before it removes `restore-state.json`, and cleanup removes the `-wal` and `-shm` files of every leftover copy. I stopped the next start at four points inside the recovery, after three different first crashes (9 combinations). Every later start was quarantined, the next complete start left no leftovers, and nothing was sent again.
- **W05-R52 (resolved).** When saving the previous database fails and the reopen also fails, `continuity()` now reports `reconciliation-required` with dispatch not allowed. This holds whether the save fails outright or leaves a torn copy. The live database was never replaced, so the next start opens established with the original data.
- **W05-R53 (resolved, residual W05-R55).** The hand-recovery steps now use a known compatible backup and remove the marker. Followed literally after a torn replacement with a damaged saved copy, they open the owner quarantined with 0 further sends. A backup from another workspace is refused. Contrary to the text, the next start deletes the unreadable files it says to keep (W05-R55).

All required W05 cases pass, including:
- all restore crash points
- single-owner enforcement under forced garbage collection
- migration
- 100 replays

Every earlier probe gives output identical to the restore review, apart from timing and temporary directory names. No critical, high or medium defect remains. I report two new low findings:

- **W05-R54.** `sameFile` compares file identities as JavaScript numbers. On this NTFS volume most identities exceed \(2^{53}\), and neighbouring files can compare equal. A hard link is still always detected, but a valid backup could in principle be refused. This is not reproduced end to end.
- **W05-R55.** The hand-recovery text says to keep the unreadable files for inspection in place, but the next start removes them.

The W05 evidence is still stale (noted separately below). W05-R12 remains assigned to W46. W04-R10 remains open and not fully resolved. Personal data remains disabled.

## Verification commands

The transcript is in `probes-recovery-final/verification.txt`, produced by `probes-recovery-final/run-verification.ps1`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs`, runs 1 to 3 | 0, 0, 0 | 47 tests, 47 pass, 0 fail each (29.9 s, 28.9 s, 37.6 s) |
| `node --expose-gc --test acceptance/W05.test.mjs`, runs 4 and 5 | 0, 0 | 47 tests, 47 pass, 0 fail each |
| `NODE_OPTIONS="--expose-gc --import=<probes-recovery-final/gc-preload.mjs>" node --test acceptance/W05.test.mjs`, runs 6 and 7 | 0, 0 | 47 tests, 47 pass, 0 fail each. Every process, including the AW05 holder, ran a full GC every 200 ms. |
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

### W05-R50 · hard links (resolved, residual W05-R54)

The guard refuses a snapshot when its resolved path, compared case-insensitively, equals the live database, `-wal` or `-shm`, or when `sameFile` reports the same `ino` and `dev` (`apps/owner/index.ts` lines 236 to 244 and 1192).

**R1 (`restore-new.mjs`, `restore-new-R1-out.json`).** Each case starts the same way:
1. Submit one request.
2. Close and reopen, which checkpoints the main file.
3. Submit a second request, which stays in the WAL.
4. Stop admission and call `restoreSnapshot`.

| Snapshot path | Result | After |
|---|---|---|
| Live path; upper case; forward slashes; dot segments; 8.3 short name; directory junction | Refused | Inbox 2, established, no extra files, reopens established with inbox 2 |
| `-wal`, `-shm`, `-WAL` | Refused | As above |
| Hard link to the live database from another directory, from inside the data directory, and through a junction | Refused | As above. At the restore review, the first of these restored and dropped the second request. |
| Hard link to `-wal`, hard link to `-shm` | Refused | As above |
| Working files `.restore-*` and `.previous-*`, including through a junction | Refused | As above |
| Control: a hard link to a separate backup | Restored | Inbox 2, quarantined |
| Control: a backup outside the directory | Restored | Inbox 2, quarantined |
| File symbolic link | Not tested | Creating the link failed with EPERM without elevation |

The acceptance test "W05 refuses to restore the live database onto itself" now also asserts a hard link (`acceptance/W05.test.mjs` lines 510 to 512) and passed in 7 of 7 runs.

### W05-R51 · the interruption record is written before cleanup, and sidecar files are removed (resolved)

`recoverInterruptedRestore` now receives the witness-marker path and writes and fsyncs `restore-interrupted-<profile>.json` before it removes any leftover or `restore-state.json` (lines 220 to 231). Each leftover is removed with `removeDatabaseFiles`, which also removes its `-wal` and `-shm` files.

**R2 crash matrix (`interrupt-child.mjs`, `restore-new-R2-out.json`).** The child process:
1. Settles eff-1.
2. Takes a backup.
3. Submits a second request.
4. Sends eff-2 once and holds it.
5. Stops admission, restores the backup, and exits with code 86 at the given point.

| Crash point | Next start | Data | Leftovers after the next start | Later restart |
|---|---|---|---|---|
| After staging, after the previous copy | Established | Live untouched, inbox 2, eff-2 held and unknown | None | Established |
| After the marker was written | Quarantined | Live untouched, inbox 2 | None | Quarantined |
| Torn replacement (half written), mixed torn replacement | Quarantined | Recovered from the saved copy, inbox 2, eff-2 held | **None.** At the restore review, the saved copy's `-wal` and `-shm` were left behind. | Quarantined |
| After the replacement, during the reopen, just before cleanup | Quarantined | Restored, inbox 1 | None | Quarantined |

After every restart, nothing was sent again: dispatching eff-2 returned `unknown` or `missing`.

**Crash during the next start.** The next start itself exits with code 87 at one of four points. It is then started twice more.

| First crash, then the start stops | Left by the stopped start | Witness marker | Third and fourth start | Leftovers after the third start |
|---|---|---|---|---|
| Torn, right after the recovered copy is renamed into place | All leftovers and `restore-state.json` | Not yet written | Quarantined, inbox 2 (the recovery runs again) | None |
| Torn, right after the witness marker is written | All leftovers and `restore-state.json` | Written | Quarantined, inbox 2 | None |
| Torn, at the first leftover removal | All leftovers and `restore-state.json` | Written | Quarantined, inbox 2 | None |
| Torn, right after `restore-state.json` is removed | Nothing | Written | Quarantined, inbox 2. At the restore review, this case was established. | None |
| Replaced, after the witness marker / during cleanup / after the marker removal | Leftovers or nothing | Written | Quarantined, inbox 1 | None |
| Marker written, during cleanup / after the marker removal | Leftovers or nothing | Written | Quarantined, inbox 2 | None |

There were 2 sends in total (eff-1 and eff-2 once each, both from the first child) and none afterwards. `trace-start.mjs` confirms that the rename case stops before the witness marker is written. The restored marker then makes the next start repeat the recovery.

### W05-R52 · continuity after failed saving and failed reopening (resolved)

The catch block for the previous-copy step (lines 1218 to 1229) now removes the staged and previous files. If the reopen fails, it sets `storeUnavailable` and quarantines.

**R3 (`restore-new-R3-out.json`).**

| Injected failures | `continuity()` | Files left | Dispatch after the failure | After `close()` |
|---|---|---|---|---|
| Saving the previous copy fails, then the reopen fails | `reconciliation-required`, dispatch not allowed. At the restore review it was `established` with dispatch allowed. | None | Throws, 0 sends | A new process opens established with inbox 2. The live database was never replaced. |
| The previous copy is torn, then the reopen fails | As above | None | Throws, 0 sends | As above |
| Saving the previous copy fails, and the reopen succeeds | Established | None | Works normally | Established, inbox 2 |
| Both reopens fail; reopen then copy-back fails; torn replacement then copy-back fails | `reconciliation-required`, dispatch not allowed | Saved copy and marker | Throws, 0 sends | A new process is refused while the owner is open. After `close()`, it opens quarantined ("restoration was interrupted"). The files are removed, the witness marker is present, and the later restart is quarantined. |

**R4 (`restore-new-R4-out.json`).** An older snapshot is quarantined in the running owner and after two reopens, with no leftovers. A snapshot equal to the live authority state is quarantined in the running owner and established after a restart, as at the restore review.

### W05-R53 · manual recovery instructions (resolved, residual W05-R55)

W05.md now says: stop the owner, keep the unreadable files for inspection, copy a known compatible backup over `<database>`, remove `-wal`, `-shm` and `restore-state.json`, and start the owner. It adds that the restored backup stays quarantined and that uncertain effects must not be resent.

**R5 (`restore-new-R5-out.json`).** First, a torn replacement. Then I truncated the saved copy to 1000 bytes. The start fails closed with "interrupted restoration left the database unreadable and no readable previous copy exists; operator recovery is required", and a second start gives the same error. I then followed the text exactly:

- **The older compatible backup:** opens quarantined ("database was restored from an older snapshot") with inbox 1, and the later restart is also quarantined. There were 0 further sends. **The leftovers I was told to keep were all removed by that start** (see W05-R55).
- **A backup of another workspace:** refused ("database belongs to a different workspace"). It fails closed on the later restart too.

The start that fails never writes the interruption record. The quarantine after hand recovery therefore comes from the witness detecting an older state, not from the record. A backup whose authority state equals the witness would open established, as in R4. That is consistent, because nothing differs, but the statement "the restored backup stays quarantined" holds only for an older backup.

### Single-owner enforcement under forced GC (unchanged, verified again)

**Holder rounds (`holder-gc.mjs`, `holder-gc-out.json`, 5 rounds each).** The holder variants were:
- `main.ts hold`
- `--expose-gc main.ts hold`, as in the test
- `main.ts hold` with a full GC every 200 ms in every process
- a retaining holder under forced GC (control)

In all 20 rounds, the second owner was refused right after `holding`, at 1.5 s and at 5 s. The holder was alive at 5 s, and a second owner opened after the kill.

`early-exit-new-pattern.test.mjs`, a copy of the AW05 cleanup code, fails promptly against an early exit and a silent holder: 2.3 s in total. `gc-visible.test.mjs` passes.

## New findings

### W05-R54 · low · `sameFile` compares file identities with lost precision

`sameFile` calls `statSync` without `{bigint: true}`, so `ino` is a JavaScript number. On this NTFS volume, 1353 of 2000 new files had identities above \(2^{53}\), and 677 of their numbers differed from the exact value (`restore-new-R6-out.json`). Among those 2000 files, 25 pairs of distinct files had equal numbers, for example `9288674233565420` and `9288674233565421`.

A hard link has exactly the same identity, so the check never misses a link. The risk is the reverse: a valid backup whose rounded identity equals that of the live database, `-wal` or `-shm` would be refused with "snapshot is the live database". I could not reproduce this against the live database: 20,000 fresh copies of a backup produced no such collision (`restore-new-R7-out.json`). It fails closed, and copying the backup under another name gives it a new identity.

**Fix:** use `statSync(path, {bigint: true})` in `sameFile`.

### W05-R55 · low · The hand-recovery text says to keep files that the next start deletes

The text says to "keep the unreadable files for inspection" and then start the owner. That start lists every `<database>.restore-*` and `<database>.previous-*` file in the database directory and removes them, with their `-wal` and `-shm` files. In R5, all seven leftover files were gone after the documented start. Their removal does not affect safety. It only removes the evidence that the text means to keep.

**Fix:** tell the operator to move those files out of the database directory before starting the owner, or have startup keep them after an operator recovery. Optionally, also say that the quarantine after hand recovery depends on the backup being older than the witness.

## Evidence (noted separately)

`docs/zebot/execution/W05-evidence/` was last written at 22:25 on 2026-12-21, before the changes after the migration, locking and restore reviews:
- `w05-test.txt` records 42 W05 tests, against 47 now.
- `acceptance.txt` records 116 acceptance tests, against 121 now.

You noted that the evidence will be regenerated after this review if the code passes. I have not counted this as a finding in this review. The restore review's W05-R53 covered the same staleness, and it remains outstanding until the evidence is regenerated.

## Earlier findings and probes

I copied the restore-review probes into `probes-recovery-final/` and reran them, all with exit code 0 (`probe-runs.txt`). I compared their outputs with `probes-restore/` after normalising temporary paths, UUIDs and timing fields (`compare-outputs.mjs`, `compare-outputs-out.json`, `diff-keys.mjs`):

- **Identical:**
  - `crash-matrix`: 62 entries (54 crash points and 8 completed runs), 0 violations, at most 1 send
  - `closing-crash`: 20 entries, 0 violations
  - `observer-trace`
  - `migration-new` (M1 to M4)
  - `id-collision`, `probes-recheck`, `followup-recheck`, `commit-window-recheck`, `midsession-recheck` and `final-recheck`
  - `locking-new` (lock lifecycle, restore cases, step collisions and restore crashes)
  - `live-path-restore` and `double-fault-restore`
- **Temporary directory names inside error text only:** `closing-new` (1 line), `recheck-new` (4 lines) and `confirm-new` (1 line).
- **Timing only:** `durability-timing` gave a median of 4.5 ms, p95 6.4 ms, maximum 7.9 ms and reopen 59 ms.

**100 replays:** `observer-trace` is unchanged:
- recovery reports `effect-1` unknown
- 100 replays give the outcome `unknown` with 0 sends
- unknown evidence keeps the hold, and present evidence verifies and settles
- 1 observer send, with entry digest `2d30aaff464fff9a`
- the journal verifies, with 5 events

M1 gives 0 further sends over 100 replays of the replacement compensation. L4 gives 100 colliding replays that all return `CONFLICT`, and 0 further sends over 100 replays of a fresh ID.

**Migration:** M2 gives continuity established after the injected fault and after kills at four points, with `migrationLog` `[1, 2]` and one send. M3 and the acceptance tests cover version 1 snapshots and failed upgrades.

| ID | Status |
|---|---|
| R01 to R11, R13 to R16, R19 to R31, R33 to R49 | Resolved |
| R12 | Open, assigned to W46. P8 (2 sends after restoring the database and the witness together) and P9 (a witness forged with the adjacent key is accepted) are unchanged. |
| R17, R18 | Resolved by documentation |
| R32 | Resolved for the synthetic layer. Binding approval to an authenticated W04 identity remains a prerequisite for personal or live use. |
| R50, R51, R52 | Resolved |
| R53 | Resolved for the procedure. The stale evidence is noted separately, and the kept-files wording is W05-R55. |
| R54, R55 | New, low, open |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before transaction commit | Pass: AW05, crash matrix, commit-window recheck |
| Crash after transaction commit | Pass: AW05, and a crash between the database commit and witness finalization |
| Crash after dispatch | Pass: held, unknown, never resent (AW05, observer trace, R2) |
| Lost acknowledgement, missing receipt | Pass (AW05) |
| Concurrent ownership | Pass: 7 of 7 full runs including 2 with forced GC in every process, 20 of 20 holder rounds, in-process refusal, the shared-witness database copy refused, and the profile held during a double failure until `close()` |
| Repeated delivery | Pass: retries return the committed run, and a different digest returns `CONFLICT` |
| Clock rollback | Pass: W04-R10 tests and PE08, PE16, PE17 |
| Expired grants | Pass: expiry survives restart, a missing checkpoint and rollback |
| Corrupted checkpoints | Pass: fail closed |
| Revoked sessions | Pass: persist across restart |
| Incompatible database versions | Pass: version 3 databases and snapshots refused, version 0 snapshots refused |
| Interrupted migrations | Pass: from version 0 (acceptance) and from version 1 (M2 injected fault and four kill points) |
| Restoration from old backups | Pass: quarantined in the running owner and after reopen. Failed restores leave the live database unchanged. All 8 interruption points and 9 next-start crash combinations recover and stay quarantined with 0 further sends. Hand recovery from an older backup is quarantined. |
| 100 replays of the same event | Pass: 1 verified result, or an explicit unknown with 0 automatic repetitions (observer trace, M1, L4) |
| Personal data | Disabled. `tools/intake/toolchains.json` has `personalData.enabled: false` and requires a qualified encrypted driver and WAL and restore proof. `openOwner` refuses personal data. The acceptance case passes. |

## W04-R10 and W05-R12

W04-R10 remains **open and not fully resolved**. The parts verified in earlier reviews still hold:
- Expiry survives restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups and interrupted restores are quarantined.
- Revocations persist through the single policy gate.
- A reserved compensation is not sent after the original grant is revoked or past its expiry.
- A cancelled compensation that was never sent cannot lead to a second send.

W05-R12 remains assigned to W46: a whole-machine restore, and a forgery with the witness key stored beside it, are still undetected (P8 and P9 unchanged). The interruption record is stored beside the witness, so W46's rollback resistance has to cover it too. W04-R10 must stay open until the W46 obligations are independently verified.

## Provenance

Under strict sources, parity matched the pinned blobs for C14, C15, C16, C18, C35 and C75 with 0 units unavailable.

## Probes

All files are in `probes-recovery-final/`.

| File | Purpose |
|---|---|
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |
| `tree-before.sha256` | Digests of the reviewed tree before the review, rechecked at the end: 331 files, 0 differences |
| `restore-new.mjs`, `interrupt-child.mjs`, `restore-new-R1-out.json` to `restore-new-R7-out.json` | R1 refusal including hard links; R2 interruption points and next-start crashes; R3 double and failed-save failures; R4 successful restores; R5 revised hand recovery; R6 file identity precision; R7 search for an identity collision with the live database |
| `summarise.mjs`, `trace-start.mjs` | One-line summary of R2 to R5, and a traced next-start crash |
| `holder-gc.mjs`, `retaining-holder.mjs`, `holder-gc-out.json` | Holder rounds under GC |
| `early-exit-new-pattern.test.mjs`, `early-exit-new-pattern-out.txt`, `gc-preload.mjs`, `gc-visible.test.mjs`, `gc-visible-out.txt` | AW05 cleanup pattern, forced GC preload, and where `gc` is exposed |
| `compare-outputs.mjs`, `compare-outputs-out.json`, `diff-keys.mjs`, `probe-runs.txt` | Comparison of the rerun probe outputs with `probes-restore/`, and the run log |
| `locking-new.mjs`, `restore-crash-child.mjs`, `live-path-restore.mjs`, `double-fault-restore.mjs`, `crash-matrix.mjs`, `closing-crash.mjs`, `migration-new.mjs`, `migration-kill-child.mjs`, `crash-child.mjs`, `witness-util.mjs`, `probes-recheck.mjs`, `followup-recheck.mjs`, `commit-window-recheck.mjs`, `midsession-recheck.mjs`, `final-recheck.mjs`, `recheck-new.mjs`, `confirm-new.mjs`, `closing-new.mjs`, `id-collision.mjs`, `observer-trace.mjs`, `durability-timing.mjs` | Copies of the restore-review probes with only the probe directory path changed, each with its `*-out.json` |
