# W05 independent review · Durable owner and journal

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write this implementation.
Scope: the uncommitted W05 working tree on `codex/zebot-engineering`, base commit `6c076a06075228f577417c524099b4ef3f4d1744`, reviewed on 21 December 2026 at the recovery gate.

## Decision: fail

Every verification command passes: install, type check, W05 23/23, full suite 97/97, strict parity for W01 to W05, intake check and recovery check. The W02 historical digest is preserved, and it still detects other lockfile changes. Personal data stays disabled. Notices are preserved.

The acceptance tests still miss four high-severity defects, which my adversarial probes reproduced:

1. **W05-R01.** A second owner opened on a copy of the database, with the same witness directory, is accepted while the first owner is running. Both owners send the same effect, so the executor observes two sends.
2. **W05-R02.** Compensation is still dispatched after session revocation, grant revocation, Stop on the run, and stopped admission.
3. **W05-R03.** The "separate approval" for compensation is any valid ID string the caller passes, including the requesting principal. The "denied profile" is the literal string `denied` supplied by the caller.
4. **W05-R04.** Verification settles an effect on any 64-hex digest. The observed digest is never compared with the expected one, and the acceptance test itself passes a mismatched digest.

With high findings open, the order cannot pass. W04-R10 is only partly addressed and remains open (see the W04-R10 section below).

## Verification commands

All were run with Node 26.12.1 and pnpm 12.14.0 first on PATH, and the strict parity environment from the work order (`ZEBOT_REQUIRE_SOURCE=1`).

| Command | Result |
|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | exit 0, lockfile up to date, 6 workspace projects |
| `pnpm exec tsc --noEmit` | exit 0 |
| `node --test acceptance/W05.test.mjs` | exit 0, 23/23 pass |
| `node --test "acceptance/*.test.mjs"` | exit 0, 97/97 pass |
| `node tools/intake/parity.ts --order W05 --offline` | exit 0, C14, C15, C16, C18, C35, C75 and all adaptations match, nothing unavailable |
| `node tools/intake/parity.ts --order W01..W04 --offline` | exit 0 for each, nothing unavailable |
| `node tools/intake/index.ts check --offline` | exit 0, 5 packages including `@zebot/owner`, closure 4 |
| `python -I docs/zebot/execution/check-recovery.py` | exit 0, "1080 current cases across 6 runs. Physical P1 pending." |

## Adversarial probes

The probes are in [probes/](probes/), with their outputs. They run against temporary directories outside the repository and use only the public owner API, except where the probe simulates an attacker or a crash on disk.

| Probe | Result |
|---|---|
| Second owner on a database copy with the shared witness (R01) | Both owners are `established`. Both dispatches return `sent: true`. The executor log shows `eff-1:1` twice. |
| Compensation after revocations, Stop and stopped admission (R02) | `executed: true`, one compensation send |
| Compensation approved by the requesting principal, with no profile (R03) | `executed: true` |
| Reconcile with observed `000…0` against expected `ccc…c` (R04) | `verified`. The effect is `settled`, and the verification row stores both hashes. |
| Crash between database commit and witness finalization (R05) | Restart is `reconciliation-required`, reason "pending protected transition does not match the database". The pending record's digest equals its previous digest. |
| Stop run A, then dispatch run B (R06) | Run B's effect is `cancelled` and its budget hold of 10 stays held |
| Grant expires 500 ms after dispatch (R07) | `permitUntil` is 1,500 ms after the grant expiry |
| Edit journal event 1, recreate the trigger, reopen (R08) | Continuity is `established` and dispatch is allowed. `verifyJournal()` reports `brokenAt: 1` only when called. |
| Durable acknowledgement at increasing history (R10) | Submit p95: 31.9 ms at 500 runs, 62 ms at 1,000, 127.6 ms at 1,500, 165.7 ms at 3,000. The median is 108.9 ms at 3,000. |
| Receipts (R11) | A receipt for attempt 9 of a never-dispatched effect, with a non-hex digest, is accepted. A rejected executor receipt still returns `outcome: received`, with nothing stored. |
| Restore database and witness directory together (R12) | `established`, and the effect is sent again (two sends). A witness forged with the adjacent key is accepted. |
| Arm and run an occurrence with an unrelated owner key (R13) | `executed: true` |
| W02 lockfile variants (Python and TypeScript) | The current lockfile and the historical lockfile pass. A trailing newline, a changed effect version, an extra dependency inside the W05 block, and a duplicated W05 block are all rejected as harness drift. |

## Findings

| ID | Severity | Status | Summary |
|---|---|---|---|
| W05-R01 | high | open | Concurrent ownership through a database copy that shares the witness |
| W05-R02 | high | open | Compensation dispatch skips revocation, Stop and admission guards |
| W05-R03 | high | open | Compensation approval and denied profile are asserted by the caller |
| W05-R04 | high | open | Verification ignores the expected postcondition |
| W05-R05 | medium | open | A crash after commit and before witness finalization leaves the owner in permanent quarantine |
| W05-R06 | medium | open | A workspace-wide stop generation cancels unrelated runs and leaks their budget holds |
| W05-R07 | medium | open | The executor permit is not bounded by grant expiry |
| W05-R08 | medium | open | Journal tampering is not detected at startup |
| W05-R09 | medium | open | The composition is nominal, and the W04 policy gate is not integrated |
| W05-R10 | medium | open | Durable acknowledgement cost grows linearly and exceeds P2 |
| W05-R11 | medium | open | Receipts are not validated, and dispatch can misreport `received` |
| W05-R12 | medium | open, deferred to W46 as documented | Restoring the whole machine and forging the witness are undetected |
| W05-R13 | medium | open | Occurrence authority is not bound to the workspace owner key |
| W05-R14 | low | open | Budget reservations are not released or moved to spent |
| W05-R15 | low | open | Unresolved holds count toward the 16-request bound |
| W05-R16 | low | open | Backup and restore robustness |
| W05-R17 | low | open | Red transcript was recorded with an unpinned Node |
| W05-R18 | low | documented | C75 removes the Effect driver surface that the matrix says to keep |

### W05-R01 · high · Concurrent ownership through a database copy that shares the witness

Files: `apps/owner/store.ts` (`claimOwner`) and `apps/owner/index.ts` (`mutate`, `dispatch`).

The single-owner lock is a SQLite `BEGIN IMMEDIATE` on `owner-<profile>.lock` in the database directory, so it only excludes owners that use the same directory. The witness has no lock. It is compared with the database only at startup. `mutate()` writes a new pending record from the current database without first checking the stored witness.

Contracts require the comparison "on boot, transfer and just before each consume". In the probe, owner 1 reserves `eff-1`. A consistent backup is copied to another directory, and owner 2 opens it with the same witness directory. Both owners report `established`, both dispatch `eff-1` attempt 1, and the independent executor log records two sends. Concurrent ownership is a required failure case, and this is an automatic duplicate effect.

The fix should compare the witness with the database before every consume, and refuse when the witness has advanced since this owner last wrote it. Locking the witness directory, or binding the witness to one database identity, would also close this.

### W05-R02 · high · Compensation dispatch skips revocation, Stop and admission guards

File: `apps/owner/index.ts` (`compensate`, `dispatchCompensation`).

`compensate` checks that the original action is settled and verified, and that continuity is established. `dispatchCompensation` then marks the compensation sent and calls the executor without the guards that `dispatch` applies:

- run state or stop generation
- session revocation
- grant (compensation effects have `grantRef` NULL)
- admission
- the outstanding-request bound

In the probe, the principal's session is revoked, the grant is revoked, the run is stopped and admission is stopped. Compensation still executes and sends once. Contracts state that "Revocation bars further consumes, including descendants". Stopping admission is also the first step of the W05 rollback procedure.

### W05-R03 · high · Compensation approval and denied profile are asserted by the caller

File: `apps/owner/index.ts` (`compensate`).

The approval is any string that matches the ID pattern. It is written as an `approved` decision without checking that it exists, who approved it, or that the approver differs from the requester. In the probe, the requesting principal's own ID is accepted as the approval.

The denied profile is enforced only when the caller passes `profile: 'denied'`. Omitting the field authorizes the call. PN14 requires compensation "under separate approval" in "authorized and denied profiles". The current oracle is met by a stub rather than an authorization check, for example through the W04 policy gate or a recorded decision from a different principal.

### W05-R04 · high · Verification ignores the expected postcondition

File: `apps/owner/index.ts` (`reconcile`) and `apps/owner/consumer.ts` (`classifyEvidence`).

`classifyEvidence` returns `verified` for any `present` evidence with a 64-hex digest. `reconcile` stores `expectedHash` and `observedHash`, but never compares them. In the probe, observed `000…0` against expected `ccc…c` settles the effect, marks the reservation spent, and makes compensation possible. The AW05 test also settles with `ddd…d` against an action hash of `ccc…c`.

Contracts require independent verification of "the actual postcondition". They also state that "a provider success flag … cannot verify itself". A bare `present` flag currently does exactly that. Relatedly, `reconcile` settles a `cancelled` effect that was never sent (attempt 0), which then occupies the active business key.

### W05-R05 · medium · A crash after commit and before witness finalization leaves the owner in permanent quarantine

File: `apps/owner/index.ts` (`mutate`, `witnessSnapshot`, `checkContinuity`, `recoverInternal`).

`mutate()` writes the pending record with `witnessSnapshot('pending', previous)`, which computes `digest` and `authoritySeq` from the database before the transaction. The pending record therefore never holds the post-commit digest, and the `record.digest === digest` branch in `checkContinuity` can never match a committed transition.

A crash after `COMMIT` and before the final witness write always gives "pending protected transition does not match the database". The probe reproduces this state exactly. No API leaves `reconciliation-required`; the owner exposes only `continuity` and `reconcile`, which is per effect. One crash in this window therefore disables dispatch for good.

AW05 "crash after commit" injects its fault after the witness is finalized, so it does not exercise this window. `recoverInternal` and `markMissedOccurrences` also change authority state without a pending transition, which creates further windows of the same kind.

This failure is fail-closed, so it is not a safety defect. It does mean the required "crash after transaction commit" recovery does not work as W05.md describes.

### W05-R06 · medium · A workspace-wide stop generation cancels unrelated runs and leaks their budget holds

File: `apps/owner/index.ts` (`stop`, `dispatch`, `reserveEffect`).

`stop()` increments `workspace.stopGeneration`. `dispatch` cancels any effect whose outbox `stopGen` differs from the workspace value. Stopping run A therefore cancels run B's reserved effect when B is dispatched, while B itself stays `accepted`. That cancellation path deletes the outbox row but leaves the reservation `held`, so the probe shows `budget.held = 10` after the cancellation. Contracts bind cancellation to the parent stop generation, and Stop should release only proven unused reservations.

### W05-R07 · medium · The executor permit is not bounded by grant expiry

File: `apps/owner/index.ts` (`dispatch`, `dispatchCompensation`).

`permitUntil` is `now + EXECUTOR_PERMIT_MS` without taking the minimum with the grant's `expires`. In the probe, a grant that expires 500 ms after dispatch gets a permit 1,500 ms past expiry. Contracts: "authorizes a single authenticated executor for at most 2 s, bounded by grant expiry."

### W05-R08 · medium · Journal tampering is not detected at startup

Files: `apps/owner/store.ts` (`authorityDigest`) and `apps/owner/reader.ts` (`verifyJournal`).

The authority digest covers only the journal head (`seq`, `hash`). `verifyJournal()` runs only when called. In the probe, I dropped the append-only trigger, edited event 1 and recreated the trigger. On reopen, continuity is `established` and dispatch is allowed. `verifyJournal()` reports `brokenAt: 1`, but nothing calls it at startup. The triggers do not stop anyone who can write the file, so the owner should verify the hash chain on open, or include a chain digest in the witness.

### W05-R09 · medium · The composition is nominal, and the W04 policy gate is not integrated

Files: `apps/owner/index.ts`, `apps/owner/features.generated.ts` and `acceptance/W05.test.mjs`.

`index.ts` imports `@zebot/contracts` and `@zebot/policy`, then `void`s both. Nothing in the owner imports `features.generated.ts`. The composition test checks only that the factories return an object and a function, so the "real composition verification" claim is not met.

Grants, revocation and expiry are reimplemented in the owner's `grantRow` table and do not go through the W04 gate. The W04 gate's own behaviour on restart without a checkpoint is unchanged; only `factory()` was added to `packages/policy/index.ts`. The W04-R10 acceptance test deletes `data/checkpoint.json`, a file the owner never creates, so its "missing checkpoint" step is vacuous.

### W05-R10 · medium · Durable acknowledgement cost grows linearly and exceeds P2

File: `apps/owner/store.ts` (`authorityDigest`) and `apps/owner/index.ts` (`mutate`).

Every mutation computes `authorityDigest()` at least twice. That function serializes and hashes every row of 16 authority tables, including `inbox`, `command` and `run`, which grow without limit. Measured submit p95 rises from 31.9 ms at 500 runs to 127.6 ms at 1,500 runs and 165.7 ms at 3,000 runs. P2 requires 100 ms p95 or less. The evidence measures only a nearly empty store. P2's "reconstruct all pending states within 30 s at 1,000 scheduled jobs and 256 queued runs" is not measured.

### W05-R11 · medium · Receipts are not validated, and dispatch can misreport `received`

File: `apps/owner/index.ts` (`recordReceipt`, `dispatch`).

`recordReceipt` accepts receipts for effects that were never dispatched and for attempts that never happened. It does not check the digest format, and the source is not authenticated. In the probe, attempt 9 of a reserved effect with digest `not-a-digest` is accepted.

When the executor returns a receipt that `recordReceipt` rejects, for example an invalid source, `dispatch` ignores the failure and returns `outcome: 'received'`. Nothing is stored, and the effect stays `sent` instead of `held`. It is not resent, but the caller is told a receipt exists when it does not. That is the "missing receipt" case the order requires.

### W05-R12 · medium · Restoring the whole machine and forging the witness are undetected (deferred to W46 as documented)

File: `apps/owner/store.ts` (`Witness`).

If the database and the witness directory are restored together, continuity is `established` and an already-sent effect is sent again. A witness re-signed with the adjacent HMAC key is also accepted. W05.md documents both limits and assigns the protected witness to W46.

Contracts also say to "keep autonomous effects disabled where that witness is unavailable". W05 still allows dispatch with the synthetic witness. That is acceptable only because the scope is synthetic, and it must stay that way until W46 passes.

### W05-R13 · medium · Occurrence authority is not bound to the workspace owner key

File: `apps/owner/index.ts` (`armOccurrence`, `runOccurrence`).

`runOccurrence` compares the presented key with the `ownerKey` the caller supplied when arming, not with `workspace.ownerKey`. The fixture itself arms with `owner-key-current` while the workspace owner is `owner-key-1`. The epoch is the constant `INITIAL_EPOCH = 7`, with no compare-and-swap increment.

"A prior owner cannot run it" therefore reduces to "a key and epoch other than the armed values". In the probe, an occurrence armed and run with `some-other-key` executes.

### W05-R14 · low · Budget reservations are not released or moved to spent

`revokeGrant` and the cancellation paths in `dispatch` leave reservations `held`. Settlement sets the reservation to `spent` but never moves the amount from `budget.held` to `budget.spent`. `reserveEffect` does not check session revocation. The result is fail-closed, but budget is lost.

### W05-R15 · low · Unresolved holds count toward the 16-request bound

`outstandingRequests` counts `sent` and `held`. Sixteen unresolved holds return `busy` for every later dispatch in the workspace until they are reconciled. This is conservative, but held effects are not outstanding adapter requests, and the behaviour should be documented or the bound separated.

### W05-R16 · low · Backup and restore robustness

- `restoreSnapshot` accepts a snapshot from another workspace. Later calls then throw `Cannot read properties of undefined (reading 'admission')`.
- `backup()` deletes its destination before `VACUUM INTO` without checking that the destination is not the live database. On Windows this fails with EPERM. On POSIX it would unlink the live file.
- `restoreFile` does not fsync the copied file.
- Backups include `grantRow`, which contracts exclude from backups. This is acceptable while data is synthetic only.

### W05-R17 · low · Red transcript was recorded with an unpinned Node

`W05-evidence/red.txt` shows Node v24.19.0, not the pinned v26.12.1. The other transcripts match fresh runs in result.

### W05-R18 · low · C75 removes the Effect driver surface that the matrix says to keep (documented)

The matrix change for C75 is "keep Effect driver surface, substitute encrypted backend before personal input". W05 replaces the Effect layer with synchronous calls. This is recorded in `rights.json` and W05.md, but it is not marked as a deviation from the matrix.

## Items checked without a finding

- **Transaction boundaries.** Inbox, run, event and command receipt commit in one `BEGIN IMMEDIATE`. No transaction spans the executor call. A crash before commit leaves nothing behind.
- **Replay.** 100 submit, dispatch, receipt and compensation replays give one result or `unknown`, with no repeat.
- **Lost acknowledgement.** A crash after dispatch and a lost acknowledgement both give `held`, which is never resent.
- **Bounded queues.** BUSY is returned at 256 ready runs, and Stop frees a slot.
- **Single owner, same directory.** A second owner in the same process or another process is refused, and the lock is released on exit.
- **Revocation persistence.** Cancellation, grant revocation and session revocation persist across restart.
- **Expired grants.** A grant stays expired after restart with an earlier wall clock, because the time high-water mark is kept in the database and the witness.
- **Old backups and corrupted witnesses.** Restoring an old database backup alone, and a missing or corrupted witness, both quarantine.
- **Migrations.** An incompatible newer version is refused. An interrupted migration rolls back to version 0 with no tables.
- **Journal.** The journal is append-only through triggers and holds no request content.
- **Personal data.** It stays disabled, both through the option and through `toolchains.json`.
- **W02 historical digest.** `historical-harness.ts`, `W02.ui.test.mjs` and `check-recovery.py` keep digest `a539d0a6…` and reject every other lockfile variant probed.
- **COPY-FIRST.** `apps/owner/notices/T3-Code-LICENSE.txt` is byte-identical, after line-ending normalization, to Zain `third_party/t3code/LICENSE` at `dac15f2`. Strict parity matches all six W05 unit blobs and the four new adaptations.
- **C19, C23 and C26.** W05.md separates source availability, technical prerequisites, redistribution conditions and the remaining admission issue for each unit.
- **Earlier orders.** W01 to W04 parity and acceptance tests pass, and candidate A remains the provisional foundation.

## W04-R10

Status: **open, partly addressed. Not resolved.**

The W05 owner keeps its own grants expired across restart, missing witness and clock rollback, and fails closed when continuity cannot be established. However:

- The W04 policy gate (`packages/policy`) is unchanged and is not used by the owner, so its restart-without-checkpoint behaviour remains (W05-R09).
- The "missing checkpoint" step of the W05 test deletes a file the owner never creates.
- A crash right after commit leaves no path back to an established state (W05-R05).
- Restoring the whole machine, or forging the witness with its adjacent key, is undetected (W05-R12).

W04-R10 must stay open until W46 provides the rollback-resistant witness and that work passes independent verification.
