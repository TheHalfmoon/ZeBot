# W05 final independent review: Durable owner and journal (recovery gate)

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. Independent: yes. I did not write this implementation.
Scope: the uncommitted W05 tree on `codex/zebot-engineering`, base `6c076a06075228f577417c524099b4ef3f4d1744`, reviewed on 21 December 2026 against the final plan on `origin/codex/zebot-final-plan`, `docs/zebot/execution/W05.md`, `GATE-AMENDMENT.md` and `GATE-CORRECTION.md`.

## Decision: fail

The seven claimed fixes for W05-R19 to W05-R25 hold under the earlier probes and the new probes. No probe produced a duplicate external effect: the 54-point crash matrix, the 100-replay runs across restarts, backup restoration, concurrent ownership and missing-key cases all held. All the listed verification commands pass (W05 34/34, full suite 108/108).

Two high findings block the recovery gate:

1. **W05-R26 (high, regression from the W05-R19 fix).** A crash before the database commit, after the owner has written the intended pending witness, leaves the owner permanently in `reconciliation-required`. The order's own "crash before commit" fault lands in this window, and so does a power loss during the commit's flush. The acceptance test passes only because it does not check continuity. W05.md says this case is completed, and that claim does not hold.
2. **W05-R27 (high).** The final plan's W05 verification array includes `node tools/intake/compose.ts --check`, and the COMPOSE control is one of W05's acceptance IDs. That command exits 0 and checks nothing, including when given an unknown argument. READINESS.md calls a zero exit without assertions a blocker.

There are also one medium and four low new findings (W05-R28 to W05-R32). W05-R12 remains open and assigned to W46. W04-R10 remains open and not fully resolved.

## Commands

Node v26.12.1 and pnpm 12.14.0 were first on PATH, with the strict source environment from the work order, including `ZEBOT_FILES_R015` and `ZEBOT_REQUIRE_SOURCE=1`. The full log is [probes-final/verification.txt](probes-final/verification.txt).

| Command | Result |
|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | exit 0 |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` (final-plan form) | exit 0 |
| `pnpm exec tsc --noEmit` | exit 0 |
| `node --test acceptance/W05.test.mjs` | exit 0, 34/34 pass, 0 skipped |
| `node --test "acceptance/*.test.mjs"` | exit 0, 108/108 pass, 0 skipped |
| `node tools/intake/parity.ts --order W01..W05 --offline` | exit 1, "unsupported parity scope". The literal range is not a supported argument, so each order was run separately, as in earlier reviews. |
| `node tools/intake/parity.ts --order W01` … `W05 --offline` | exit 0 for each. All pins matched, nothing unavailable. W05 matched C14, C15, C16, C18, C35 and C75. |
| `node tools/intake/index.ts check --offline` | exit 0, synthetic profile, 5 packages, closure 4 |
| `python -I docs/zebot/execution/check-recovery.py` | exit 0, "1080 current cases across 6 runs. Physical P1 pending." |
| `node tools/intake/compose.ts --check` (final-plan verification array) | exit 0 with no output. It also exits 0 with `--definitely-not-a-flag`. This is a no-op (W05-R27). |
| `git status --short` after the review | unchanged except this review's files under `W05-review/`. The `pnpm-lock.yaml` digest still matches `profile.json`. |

## Probes

Every probe runs against temporary directories outside the repository. Outputs are in [probes-final/](probes-final/).

**Earlier probes, unchanged.** `probes/probes.mjs`, `probes-followup/probes-acc.mjs`, `probes-followup/followup.mjs`, `probes/commit-window.mjs`, `probes/scale.mjs 3000` and `probes/lockprobe.ps1` were re-run as they are. Some threw for the expected reasons:

- P7 and P17 failed with "no such function: zebot_acc".
- P9, F1 and F1-control failed because `Store` now requires `accumulatorKey`.
- F2 could not reach compensation, because the original probe configures no approvers.

**Keyed copies.** `probes-keyed.mjs` and `followup-keyed.mjs` keep each probe's intent with these changes:

- They supply the key from `authority-witness.key` to `new Store()`.
- They register `zebot_acc` before direct edits. P7 uses a no-op version, and P7-keyed uses the real keyed accumulator.
- They configure `approvers: ['approver-1']`.

The original probe files are unchanged.

**New probes:**

- `crash-matrix.mjs` with `crash-child.mjs` kills a child process immediately before and after every protected witness write during four operations: dispatch, dispatch with receipt, compensation and grant revocation. That gives 54 crash points. After each crash it reopens the owner, recovers, replays the operation 100 times and counts sends through an independent observer file. It also swaps the database with a consistent pre-transaction snapshot inside the commit window, in three variants.
- `final.mjs` (Q1 to Q14) covers crash before commit, missing key, lost witness write, backup restoration, concurrent ownership, 100 replays across restarts, the accumulator, the received state, clock moves, approver identity and the compose check.
- `midsession-quarantine.mjs` (Q15) and `p2-reconstruct.mjs` complete the set.

| Probe | Result |
|---|---|
| Crash matrix, 54 points | 0 duplicate sends. Every crash ends with at most one send and no automatic repeat. 9 points end in `reconciliation-required`, and all of them are crashes right after the intended pending write, before commit (W05-R26): writes #2, #5 and #8 of each operation. Every other point ends `established`. |
| Commit-window swap, consume transition | DB replaced by its exact pre-transaction state: quarantined (W05-R26), 0 sends |
| Commit-window swap, held transition | DB replaced by its exact pre-transaction state: quarantined (W05-R26), 1 send total |
| Commit-window swap, stale state | DB replaced by the state before the consume: quarantined, "pending protected transition does not match", 1 send total |
| Q1, acceptance fault `submit --fault before-commit` | DB has nothing committed. The witness is finalized with the intended digest and authority sequence 3 while the DB is at 2. Continuity is `reconciliation-required` ("database was restored from an older snapshot") and stays that way after a second restart. Reserve is DENIED. |
| Q2, control: crash before the intended pending write | `established` |
| F1-keyed, R19: DB edited during the commit window | `reconciliation-required`, 1 send in total |
| F1-control-keyed | `reconciliation-required` |
| F2-keyed, R22 | compensation `permitUntil` equals grant expiry (excess 0 ms) |
| F3-keyed and the acceptance test, R21 | an unconfigured approver is DENIED |
| F4 and Q7c, R24 | the backup checkpoint holds only revoked grants. Epochs, sessions and the high-water mark are kept. `grantRow` and the accumulator are empty. |
| F5, R20 | an epoch revocation made in quarantine is stored (7 → 8) |
| F6 and Q11, R23 | 17 dispatches return `received`. A received effect is not resent, Stop and `uncertainKeys` list it, a mismatched digest stays unknown, and a matching digest settles it. |
| Q10, R25 | after an unkeyed SHA-256 accumulator recompute and an edit, the owner quarantines on the accumulator mismatch. The source registers `zebot_acc` as non-deterministic and uses HMAC-SHA-256. |
| P7 / P7-keyed, R08 | quarantined by the accumulator check, and by the hash chain when the accumulator is consistent |
| P6, F7, Q8, R01 | a second owner is refused: on a copy that shares the witness, with a different profile, with an upper-case path and through a directory junction. A copied witness directory is quarantined. |
| P1, P3, P4, P5, P10, P11, P12, P13, P15, P16, P17-keyed | R06, R02, R03, R04, R11, R15, R14, R13, R04, R16 and R16 hold |
| P8, P9-keyed, R12 | restoring the DB and witness together gives two sends. A witness forged with the adjacent key is accepted. This is still open and assigned to W46. |
| Q3 | reusing a business key while an effect is `received` throws `UNIQUE constraint failed` instead of returning CONFLICT (W05-R29). No duplicate effect. |
| Q4 | with two policy gates on one owner, gate B's next call overwrites gate A's epoch revocation (8 → 7). It is lost after restart (W05-R28). |
| Q5 | a deleted, invalid or runtime-deleted key, a removed witness and an orphan key on a fresh DB all quarantine. Restoring the original key restores `established`. |
| Q6 | restoring an earlier witness file to simulate a lost rename quarantines, with 1 send total |
| Q7 | a crafted restored snapshot, an old backup with the witness and key deleted, and a reopen after the witness is deleted all stay quarantined, with 1 send total |
| Q9 | the same request and the same effect, 100 times with a restart every 10: 1 run, 100 duplicate replies, 1 send |
| Q12 | after the clock moves forward a year and back, the grant stays unusable (fail-closed high-water mark) |
| Q13 | `approveCompensation` accepts the configured approver identity from any caller (W05-R32) |
| Q14 | `compose.ts --check` and an unknown argument both exit 0 with no output. `compose.ts` never reads argv. `profile.json` does not pin `features.generated.ts`. |
| Q15 | a witness damaged while the owner runs causes `dispatch` to cancel the reserved effect and release its budget. Restoring the witness leaves the owner quarantined (W05-R30). |
| Scale | submit p95 is 27.7 to 37.0 ms from 500 to 3,000 runs |
| P2 reconstruct | 1,000 armed occurrences and 256 queued runs, 16 of them held: reopen and recover take 148.9 ms against the 30 s budget. Synthetic, this machine only. |
| Lockfile variants | the W02 digest is preserved. A trailing newline, a version bump, an extra dependency and a duplicated block are all rejected by Python and TypeScript. |

## New findings

| ID | Severity | Status | Summary |
|---|---|---|---|
| W05-R26 | high | open | A crash after the intended pending witness write and before commit permanently quarantines the owner |
| W05-R27 | high | open | The W05 compose check path required by the final plan is a no-op |
| W05-R28 | medium | open | Several W04 policy gates on one owner overwrite each other's checkpoint, so a revocation is lost on restart |
| W05-R29 | low | open | Reusing a business key while an effect is `received` throws instead of returning CONFLICT |
| W05-R30 | low | open | Quarantine detected inside `dispatch` cancels the reserved effect instead of refusing it |
| W05-R31 | low | open | The witness rename is not flushed to the directory, so power loss can turn into permanent quarantine |
| W05-R32 | low | open | The approver identity in `approveCompensation` is asserted by the caller |

### W05-R26 (high): a crash before commit, after the intended pending write, permanently quarantines the owner

Files: `apps/owner/index.ts` (`mutate`, `checkContinuity`).

The W05-R19 fix has `mutate` write a second pending record inside the transaction before `COMMIT`. That record is `{...pending, digest: <intended>, authoritySeq: <intended>, dbSeq: <intended>}`. It keeps `previousDigest` and `previousSeq`, but it overwrites `digest` and `authoritySeq` with the post-commit values.

If the process stops before the commit becomes durable, the database stays at the previous state. On restart, `checkContinuity` correctly takes the previous-state branch. It then writes `{...record, phase: 'final'}`, which carries the intended digest and sequence instead of the previous ones. The next check therefore fails, either the second `checkContinuity` or `continuityStillHolds` in the first mutation. The reason given is "database was restored from an older snapshot" or "protected witness changed since this owner last wrote it". No API leaves this state, so dispatch, occurrence execution and compensation stay disabled.

Evidence:

- Q1 uses the acceptance fault itself, `main.ts submit --fault before-commit`. The witness ends at authority sequence 3 with the intended digest while the DB is at 2, and it is still quarantined after a second restart.
- In the crash matrix, every "after the intended pending write" point quarantines. So does the commit-window swap to the exact pre-transaction state, which W05.md says is accepted.
- The test "AW05 crash before commit leaves no partial inbox, event or outbox state" checks counts and a retried submit, which is still allowed in quarantine. It never checks `continuity()`, so it passes.

The pre-R19 pending record carried the previous digest, which is why this did not happen before. The failure is fail-closed: no duplicate, and expired grants stay expired. However, it breaks the required "crash before transaction commit" and "safe recovery" cases. The window covers the commit's fsync, which is where a power loss is most likely to land. W05.md's statement that "a pending transition is completed only when the database matches the previous state exactly, or matches the intended committed digest and sequence exactly" does not hold for the previous-state case.

Fix: in the previous-state branch, finalize with `digest: record.previousDigest`, `authoritySeq: record.previousSeq` and the current `dbSeq`, or use `witnessSnapshot('final')`. Add `continuity().state === 'established'` assertions to the crash-before-commit test, plus a crash-point test for the window between the intended pending write and the commit.

### W05-R27 (high): the compose check path required by the final plan is a no-op

Files: `tools/intake/compose.ts`, `tools/intake/profile.json`, `acceptance/W05.test.mjs`.

The final plan's W05 entry has acceptance ID COMPOSE and the decision "Enforce a real compose check". Its verification array includes `node tools/intake/compose.ts --check`. DELIVERY.md says "W05 must expose the actual check path, compare generated bytes to the signed profile, reject stale, cyclic and unauthorized input and prove no service starts during import. Cases PARITY and COMPOSE exclude no-op success."

The COMPOSE row in REQUIREMENTS.csv has this oracle: "Reject both. Clean profile exactly regenerates expected imports without starting any service." Its forbidden observations are "Empty command runner, import side effect, skipped cycle or stale output." READINESS.md adds: "W05 implements observable compose checking … A zero exit without assertions or a skipped mismatch is a blocker."

The current state:

- `compose.ts` exports a function and never reads argv, so `--check`, like any other argument, exits 0 without checking anything (Q14).
- `features.generated.ts` is compared with the generator inside one W05 test, but it is not pinned in `profile.json`, which is the signed profile.
- Rejecting a changed allowlist and a cycle is tested only on the bare `compose()` function in W01, not through a W05 check path.
- Nothing proves that import starts no service.

The W05 evidence folder records `codegen-check.txt` for contracts, but no compose check. The engineering `status.json` lists the v2 command set for W05, while W06 and W11 already list `compose.ts --check`.

Runtime composition itself is real: the owner loads both factories and creates the W04 gate through them. W05-R09 is therefore resolved, but COMPOSE is not met.

Fix: add a `--check` entry that regenerates the imports and compares the bytes with a digest pinned in the signed profile. It should reject a changed allowlist, cycles and stale output with a non-zero exit, and import the composition in a child process that asserts no listener or timer is started. Add the command and its seeded rejections to the W05 evidence.

### W05-R28 (medium): several policy gates on one owner lose a revocation on restart

File: `apps/owner/index.ts` (`createPolicyGate`).

Each `createPolicyGate` call builds an independent in-memory W04 gate. After every call it writes its whole checkpoint to the single `policyCheckpoint` row, so the last writer wins.

In Q4, gate A revokes the epoch (7 → 8) and the row stores 8. Gate B's next call, which was even `describeKey`, writes its stale epoch 7 back. After restart the epoch is 7, so grants of the revoked epoch are valid again. Recorded occurrences and consumed state can be lost the same way, which allows a duplicate occurrence.

The W05-R20 fix holds for one gate. However, the API allows several gates, and nothing documents or enforces a single instance. Fix: create one gate per owner and return it on repeated calls, or reload and merge under the owner's write lock before every persist.

### W05-R29 (low): reusing a business key while an effect is `received` throws instead of returning CONFLICT

`reserveEffect` checks for an active business key with `state IN ('reserved', 'sent', 'held', 'settled')` and omits `received`. The unique index does include `received`, so the insert fails with "UNIQUE constraint failed: effect.businessKey" and the caller gets an exception rather than `CONFLICT` (Q3). No duplicate is created, and the witness is restored. W05.md's list of index states also omits `received`.

### W05-R30 (low): quarantine detected inside `dispatch` cancels the reserved effect

When `continuityStillHolds()` fails inside `mutate` during a dispatch, the consume body still runs through the quarantine path. `grantUsable` returns false there, so `cancelUnsent` cancels the effect and releases its reservation (Q15). The user's pending action is lost, although nothing was sent. W05.md says that dispatch is refused while reconciliation is required. The final plan's recovery rules say to retain the user's work and do no automatically destructive cleanup. Fix: refuse without changing state when continuity is lost.

### W05-R31 (low): the witness rename is not durable, so power loss can lead to permanent quarantine

`writeDurable` fsyncs the temporary file and renames it. It does not flush the directory entry, and on Windows it does not use write-through. After power loss, the witness can therefore revert to an earlier record while the database commit, made with synchronous FULL, survives. Q6 and the commit-window probe show that this outcome is fail-closed. Because no API leaves `reconciliation-required` (P14), the owner then stays quarantined until manual repair. W05.md's "flushes that file" is accurate for the file contents only.

### W05-R32 (low): the approver identity is asserted by the caller

`enrollApprover` is now limited to configured approvers (W05-R21 resolved). However, `approveCompensation` accepts `approver: 'approver-1'` from any caller without a credential (Q13). This matches the caller-asserted principals elsewhere in this layer. The separate approval must be bound to an authenticated W04 identity before personal or live use.

## Status of earlier findings

| ID | Severity | Status | Evidence |
|---|---|---|---|
| W05-R01 | high | resolved | P6, F7 and Q8 refuse the second owner. A copied witness is quarantined. |
| W05-R02 | high | resolved | P3: compensation after revocation, Stop and stopped admission is DENIED, with 0 sends |
| W05-R03 | high | resolved, low residual W05-R32 | P4 refuses self-approval. F3 refuses an unconfigured approver. |
| W05-R04 | high | resolved | P5: a mismatched digest stays held. P15: a never-sent cancelled effect is not settled. |
| W05-R05 | medium | resolved for the window after commit; see W05-R26 for the window before commit | crash matrix "before final write": `established`, effect held, 0 sends |
| W05-R06 | medium | resolved | P1 |
| W05-R07 | medium | resolved | P2 and F2-keyed: both permits end at grant expiry |
| W05-R08 | medium | resolved | P7 and P7-keyed |
| W05-R09 | medium | resolved for runtime composition; the COMPOSE check path is W05-R27 | tests 26 and 31, F5 |
| W05-R10 | medium | resolved | submit p95 at most 37 ms up to 3,000 runs. Reconstruct takes 149 ms with 1,000 occurrences and 256 runs. |
| W05-R11 | medium | resolved | P10 |
| W05-R12 | medium | open, assigned to W46 | P8: a whole restore gives 2 sends. P9-keyed: the adjacent-key forgery is accepted. |
| W05-R13 | medium | resolved | P13: arming with a foreign key is refused (STALE) |
| W05-R14 | low | resolved | P12: the reservation is released |
| W05-R15 | low | resolved | P11 and F6 |
| W05-R16 | low | resolved | P16, P17-keyed, F4 |
| W05-R17 | low | resolved by documentation | W05.md |
| W05-R18 | low | resolved by documentation | W05.md deviation note |
| W05-R19 | medium | resolved, but the fix introduced W05-R26 | F1-keyed is quarantined with 1 send. The previous-state branch is broken. |
| W05-R20 | medium | resolved for one gate; see W05-R28 | F5: 7 → 8 stored in quarantine |
| W05-R21 | medium | resolved, low residual W05-R32 | F3-keyed and the test |
| W05-R22 | medium | resolved | F2-keyed: excess 0 ms |
| W05-R23 | low | resolved, low residual W05-R29 | F6, Q11 |
| W05-R24 | low | resolved | F4 and Q7c. It removes every grant that is not revoked, including expired and consumed ones. That is broader than "active" and fails closed. |
| W05-R25 | low | resolved | Q10 and source inspection |

## W05.md accuracy

- **Overstated:**
  - "A pending transition is completed only when the database matches the previous state exactly, or matches the intended committed digest and sequence exactly." The previous-state case is not completed correctly (W05-R26).
  - The R19 bullet under "Changes after the follow-up independent review" is accurate for the forward branch only.
- **Incomplete:**
  - The R20 bullet holds for one gate (W05-R28).
  - The behaviour section says dispatch is refused while reconciliation is required, but quarantine detected inside dispatch cancels the effect (W05-R30).
  - The partial unique index list omits `received` (W05-R29).
  - The R24 bullet says "active" grants, but the code removes every grant that is not revoked.
- **Not mentioned:** the COMPOSE check path (W05-R27).
- **Accurate:**
  - Personal data stays disabled, and `toolchains.json` has `personalData.enabled: false`.
  - The W04-R10 and W05-R12 limits.
  - The C75 deviation, and the rollback procedure, which stops admission, retains uncertain keys and keeps the restore quarantined.

## COPY-FIRST provenance

- Strict parity matched the six W05 unit blobs: C14 `c20a7612`, C15 `c2b4ea23`, C16 `a5a85e04`, C18 `3abf0ce2`, C35 `f121c0ee` and C75 `a5f58e66`. The four Zain blobs were also checked directly with `git rev-parse` in `D:\Zain-Dev` at `dac15f2`.
- `apps/owner/notices/T3-Code-LICENSE.txt` is identical, after line-ending normalization, to Zain `third_party/t3code/LICENSE` at `dac15f2`. Zain's `NOTICE` records the T3 Code MIT attribution.
- `rights.json` records the four adaptations. The source headers in `store.ts`, `consumer.ts` and `reader.ts` name their pinned blobs.
- C18 and C35 are reference only, and nothing is imported.
- C19, C23 and C26 stay "not admitted", with their admission issues listed separately in W05.md.

## W04-R10

Status: **open, not fully resolved.**

What holds:

- Expired grants stay expired after restart, after removal of the checkpoint and after clock rollback, both in the owner and in the composed W04 gate (tests and Q12).
- A missing, damaged or invalid witness or key fails closed.
- Old backups are quarantined.
- An epoch revocation made while reconciliation is required is persisted for a single gate (W05-R20 resolved).

What remains open:

- W05-R12: a whole-machine restore and an adjacent-key forgery are not detected. This is assigned to W46.
- W05-R28: with several gates, a revocation can be lost on restart.
- W05-R26 and W05-R31 are fail-closed availability defects in the continuity protocol that W46 will reuse.

W04-R10 must stay not fully resolved until W46 provides the protected monotonic witness and that work passes independent verification.

## Artifacts

All of these are in `probes-final/`:

- [verification.txt](probes-final/verification.txt)
- outputs of the unchanged earlier probes: `*-original-out.json`, `scale-out.json` and `lockprobe-out.txt`
- the keyed copies `probes-keyed.mjs` and `followup-keyed.mjs`, with their outputs
- the new probes `crash-matrix.mjs`, `crash-child.mjs`, `final.mjs`, `midsession-quarantine.mjs` and `p2-reconstruct.mjs`, with their outputs

The earlier review files, `probes/` and `probes-followup/` are unchanged. The review modified no implementation, test, fixture, lockfile, intake or documentation file.
