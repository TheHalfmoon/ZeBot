# W05 independent identity review · Durable owner and journal

**Decision: pass.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation. I did not change any implementation, test, fixture, lockfile, intake, documentation, evidence or earlier review file. I wrote only this file, `independent-review-identity.json` and `probes-identity/`. The SHA-256 digests of all 397 modified or untracked files outside these paths were identical before and after the review (`probes-identity/tree-before.sha256`).

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the W05-R54 and W05-R55 entries in `docs/zebot/execution/W05.md` under "Changes after the restore review". Since the final recovery review, only `apps/owner/index.ts` and `W05.md` changed. The acceptance tests are unchanged. Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH. The strict source environment was set, including `ZEBOT_REQUIRE_SOURCE=1`.

## Summary

- **W05-R54 (resolved).** `sameFile` now calls `statSync(path, {bigint: true})` and compares `ino` and `dev` exactly (`apps/owner/index.ts` lines 236 to 245).
  - **Accepted:** I built a live database and a distinct, valid backup whose file identifiers are `19140298418481747` and `19140298418481748`. Both are above \(2^{53}\) and equal when converted to JavaScript numbers. The backup restored and was quarantined, where the previous comparison would have refused it.
  - **Still refused:** hard links to the database, WAL and SHM, which have identifiers above \(2^{53}\). The earlier refusal matrix is also unchanged: live-path aliases, junctions, hard links through other paths, and working files.
  - **Accepted:** five further distinct backups with large identifiers.
- **W05-R55 (resolved).** The hand-recovery text now says to move every `<database>.restore-*` and `<database>.previous-*` file out of the database directory first, because the next start removes leftovers. Followed literally after a torn replacement with a damaged saved copy:
  - all seven moved files stay intact
  - the database directory ends up clean
  - the owner opens quarantined with dispatch not allowed, also on a later restart
  - nothing is sent again

  Without the move, the start removes all seven files, exactly as the text warns.

All required W05 cases pass. The restore crash matrix, double failures, successful restores and 100 replays give output identical to the final recovery review. No critical, high, medium or low defect is open from this review. Three observations follow, which I do not count as defects.

The W05 evidence is still stale (noted separately below). W05-R12 remains assigned to W46. W04-R10 remains open and not fully resolved. Personal data remains disabled.

## Verification commands

The transcript is in `probes-identity/verification.txt`, produced by `probes-identity/run-verification.ps1`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs`, runs 1 to 3 | 0, 0, 0 | 47 tests, 47 pass, 0 fail each |
| `node --expose-gc --test acceptance/W05.test.mjs`, runs 4 and 5 | 0, 0 | 47 tests, 47 pass, 0 fail each |
| `NODE_OPTIONS="--expose-gc --import=<probes-identity/gc-preload.mjs>" node --test acceptance/W05.test.mjs`, runs 6 and 7 | 0, 0 | 47 tests, 47 pass, 0 fail each. Every process, including the AW05 holder, ran a full GC every 200 ms. |
| `node --test "acceptance/*.test.mjs"` | 0 | 121 tests, 121 pass, 0 fail |
| `node tools/intake/parity.ts --order W01..W05 --offline` | 1 | "unsupported parity scope". The range form is not a supported argument, as in all earlier reviews. |
| `node tools/intake/parity.ts --order W01` to `W05`, each separately, `--offline` | 0 each | Pinned units matched, 0 unavailable. W01: 3 pins, 8 matches. W02: 13 pins, 18 matches. W03: 4 pins, 9 matches. W04: 3 pins, 8 matches. W05: C14, C15, C16, C18, C35 and C75, 11 matches. |
| `node tools/intake/index.ts check --offline` | 0 | Profile synthetic, 5 packages, closure 4 |
| `python -I docs/zebot/execution/check-recovery.py` | 0 | 1080 current cases across 6 runs. Physical P1 pending. |
| `node tools/intake/compose.ts --check` | 0 | 4 checks pass |
| `compose.ts --check --seed changed-allowlist`, `cycle`, `stale-output`, `unknown-seed` | 1 each | Rejected |
| `compose.ts` with no arguments, `--check --bogus`, `--bogus`, `--check --seed` without a value | 2 each | Usage or "unsupported arguments" message |

The W05 file ran 7 times, for 329 test executions with 0 failures. The `pnpm-lock.yaml` digest `c05e5cb9…e0ec` and the `features.generated.ts` digest `92c94278…0078` match their pins. `git status --short` lists the same 19 entries as at the start of the review. The only addition is new files under the already untracked `docs/zebot/execution/W05-review/`.

## W05-R54 · exact file identity (resolved)

**`identity-new.mjs`, `identity-new-out.json`.** The probe builds the collision as follows:
1. Create an owner, take an older backup, submit one request and close.
2. Create empty files in one directory until two have equal numeric identity and different exact identity. This took 168 files.
3. Rename the first file to `owner.sqlite` and write the closed database into it. Rename the second out of the data directory and write the older backup into it. The probe checked that the rename and the in-place write keep both identities.
4. Open the owner on that file (established, inbox 1), submit a second request, stop admission, and restore the colliding backup.

| Check | Result |
|---|---|
| Live identity / backup identity | `19140298418481747` / `19140298418481748`. Both are above \(2^{53}\), equal as numbers and different as bigints. |
| Restore of the colliding backup | Accepted. Quarantined in the running owner ("snapshot restored") with inbox 0, and after reopen ("database was restored from an older snapshot"). With the restore-review code, both identities would have compared equal and the restore would have been refused. |
| Hard links to the live database, `-wal` and `-shm` (identities `…747`, `…090777`, `…243228`, all above \(2^{53}\)) | Refused ("snapshot is the live database or a restoration working file"). The database and continuity are unchanged. |
| Five distinct backups (identities from `19140298418481788` to `28428972649933426`, all above \(2^{53}\)) | All accepted and quarantined |
| Final reopen | Quarantined. No working files are left in the data directory. |

**Refusal matrix (`restore-new.mjs R1`, `restore-new-R1-out.json`).** The following are refused, with the inbox, continuity, directory and reopen unchanged:
- the live database by path, in upper case, with forward slashes, with dot segments, by its 8.3 short name and through a junction
- `-wal`, `-shm` and `-WAL`
- hard links to the live database from another directory, from inside the data directory and through a junction
- hard links to `-wal` and `-shm`
- the working files

A hard link to a separate backup and a backup outside the directory are restored. The output is identical to the final recovery review except for 2 lines with temporary paths in upper case and 8.3 form. A file symbolic link could not be created without elevation (EPERM).

## W05-R55 · manual recovery text against actual cleanup (resolved)

**`recovery-text.mjs`, `recovery-text-out.json`.** The setup is a torn replacement (`interrupt-child.mjs torn-half`), followed by truncating the saved copy to 1000 bytes. The first start fails closed ("…no readable previous copy exists; operator recovery is required") and leaves seven files:
- the saved copy, with its `-wal` and `-shm`
- the staged copy, with its `-wal` and `-shm`
- `restore-state.json`

I then followed the text: move every `<database>.restore-*` and `<database>.previous-*` file to an inspection directory, copy the compatible backup over `<database>`, remove `-wal`, `-shm` and `restore-state.json`, and start.

| Variant | Start after recovery | Database directory | Kept files | Later restart | Sends |
|---|---|---|---|---|---|
| Files moved, as the text says | Opens quarantined ("database was restored from an older snapshot"), dispatch not allowed, inbox 1 | Only `owner.sqlite` and the lock | All 7 present in the inspection directory, digests unchanged | Quarantined | 2 before the crash, 0 after |
| Files not moved (control) | Same | Same. The start removed all 7 files, as the text warns. | None | Quarantined | 2 before the crash, 0 after |

## Required cases and 100 replays

| Case | Result |
|---|---|
| Crash before and after commit, crash after dispatch, lost acknowledgement, missing receipt, repeated delivery, clock rollback, expired grants, corrupted checkpoints, revoked sessions, incompatible versions, interrupted migrations | Pass: the acceptance cases in 7 of 7 W05 runs and the full suite |
| Concurrent ownership under forced GC | Pass: runs 6 and 7 with a full GC every 200 ms in every process. In `holder-gc.mjs`, the second owner was refused right after `holding`, at 1.5 s and at 5 s in 20 of 20 rounds, and opened after the holder was killed in 20 of 20. |
| Restoration from old backups and restore crash points | Pass. `restore-new.mjs` R2 to R4 are identical to the final recovery review:<br>• Interruption points: 8. Each recovers with no leftovers and 0 further sends. Crashes from the marker onwards stay quarantined.<br>• Next-start crashes: 9 combinations. The third and fourth starts are quarantined, with no leftovers.<br>• Double failures and failed saves: quarantined or established as described there, with 0 sends.<br>• Successful restores: quarantined. |
| 100 replays of the same event | Pass. `observer-trace.mjs` is identical to the final recovery review:<br>• 100 replays give the outcome `unknown`, with 0 replay sends.<br>• There is 1 observer send, with entry digest `2d30aaff464fff9a`.<br>• The journal verifies, with 5 events. |
| Personal data | Disabled. `tools/intake/toolchains.json` has `personalData.enabled: false`, and the acceptance case passes. |

## Observations (not defects)

- **No acceptance test for large identifiers.** No acceptance test covers two distinct files with equal numeric identity. `identity-new.mjs` shows the behaviour, but a regression to a numeric comparison would not fail the W05 suite.
- **The marker is moved, then "removed".** The move step's pattern `<database>.restore-*` also matches `<database>.restore-state.json`, so the marker is moved with the other files. The later step that removes it then has nothing to remove. This is harmless.
- **"Stays quarantined" depends on the backup's age.** After hand recovery, the quarantine comes from the witness detecting an older state, because the failing start never writes the interruption record. A backup whose authority state equals the witness would open established, as with the same-authority snapshot in R4. The text's "the restored backup stays quarantined" holds for the older backup tested here.

## Evidence (noted separately)

`docs/zebot/execution/W05-evidence/` was last written at 22:25 on 2026-12-21:
- `w05-test.txt` records 42 W05 tests, against 47 now.
- `acceptance.txt` records 116 acceptance tests, against 121 now.

Regeneration is pending after code review, so I do not count this as a code failure.

## Findings

| ID | Status |
|---|---|
| W05-R54 | Resolved |
| W05-R55 | Resolved |
| W05-R50 to W05-R53 | Remain resolved. The R53 evidence staleness is outstanding until regeneration. |
| W05-R12 | Open, assigned to W46. P8 and P9 are unchanged. |
| W04-R10 | Open, not fully resolved. It stays open until the W46 obligations are independently verified. |
| New | None |

## Probes

All files are in `probes-identity/`.

| File | Purpose |
|---|---|
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |
| `tree-before.sha256` | Digests of the reviewed tree before the review: 397 files, 0 differences at the end |
| `identity-new.mjs`, `identity-new-out.json` | Numeric identity collision between the live database and a valid backup; hard links and distinct backups with large identifiers |
| `recovery-text.mjs`, `recovery-text-out.json` | The hand-recovery text followed literally, with and without moving the leftovers |
| `restore-new.mjs`, `interrupt-child.mjs`, `restore-new-R1-out.json` to `restore-new-R4-out.json`, `summarise.mjs` | Refusal matrix, restore crash points including next-start crashes, double failures, successful restores |
| `observer-trace.mjs`, `witness-util.mjs`, `observer-trace-out.json` | 100 replays |
| `holder-gc.mjs`, `retaining-holder.mjs`, `gc-preload.mjs`, `holder-gc-out.json` | Single-owner holder rounds under GC |
| `compare-outputs.mjs`, `compare-outputs-out.json` | Comparison with `probes-recovery-final/` |
