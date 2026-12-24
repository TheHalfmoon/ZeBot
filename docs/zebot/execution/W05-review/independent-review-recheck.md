# W05 independent recheck · Durable owner and journal

**Decision: fail.**

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. I did not write the implementation and did not change any implementation, test, fixture, lockfile, intake, documentation or earlier review file. I wrote only this file, `independent-review-recheck.json` and `probes-recheck/`.

Scope: the uncommitted tree on `codex/zebot-engineering` (base `6c076a06075228f577417c524099b4ef3f4d1744`) after the changes listed in `docs/zebot/execution/W05.md` under "Changes after the final independent review". Toolchain: Node v26.12.1, pnpm 12.14.0 and Python 3.14.7 from the pinned PATH, with the strict source environment (`ZEBOT_REQUIRE_SOURCE=1`).

## Summary

Six of the seven claimed changes hold, and the seventh holds for dispatch only.

- **W05-R26 (resolved).** A crash before commit now leaves continuity established. In the crash matrix, 0 of 54 crash points end quarantined; 9 did before the change.
- **W05-R27 (resolved).** The COMPOSE check is real, and real changes on disk are rejected as well as the built-in seeds.
- **W05-R28, W05-R29 and W05-R32 (resolved).** One policy gate per owner, CONFLICT for a received business key, and credential-checked approval all hold.
- **W05-R30 (dispatch only).** Dispatch refuses without cancelling the effect. Compensation does not behave as W05.md says.
- **W05-R31 (partly resolved).** The SQLite witness still commits by unlinking a journal file, which can roll back after a power loss.

The gate fails for two reasons:

1. **W05-R33 (high).** A compensation left in state `reserved` is sent by the generic `dispatch()` method. That path never checks that the effect is a compensation, so it skips the original-grant check and the permit bound. The probe sent the compensation after the original grant had been revoked, with a permit 1,500 ms past the grant's expiry. `compensate()` cannot finish or cancel such an effect. The path existed before this round and I missed it in the final review. The W05-R30 change now makes it reachable without a crash.
2. **W05-R34 (medium).** W05.md says that when continuity is lost during a compensation, "the call is refused and the reserved effect and its reservation stay unchanged". In fact `compensate()` returns `ok: true, executed: true` with outcome `reconciliation-required`, consumes the approval and leaves the compensation reserved. This is a documented fix that does not hold.

There are two further medium findings. The compose import check hangs on a started service and passes some timers and listeners (W05-R35). The W05 evidence transcripts predate this round and contain no compose transcript (W05-R36). No probe produced a duplicate external effect.

## Verification commands

The full transcript is in `probes-recheck/verification.txt`, produced by `probes-recheck/run-verification.ps1`.

| Command | Exit | Result |
|---|---|---|
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Lockfile up to date |
| `pnpm install --offline --frozen-lockfile --ignore-scripts --ignore-pnpmfile` | 0 | Final-plan form, lockfile up to date |
| `pnpm exec tsc --noEmit` | 0 | No errors |
| `node --test acceptance/W05.test.mjs` | 0 | 38 tests, 38 pass, 0 fail, 0 skipped |
| `node --test "acceptance/*.test.mjs"` | 0 | 112 tests, 112 pass, 0 fail, 0 skipped |
| `node tools/intake/parity.ts --order W01..W05 --offline` | 1 | The range form is not a supported argument ("unsupported parity scope"), as in the earlier reviews |
| `node tools/intake/parity.ts --order W01` to `W05`, each separately, `--offline` | 0 each | All units matched; W05 matched C14, C15, C16, C18, C35 and C75 under strict sources |
| `node tools/intake/index.ts check --offline` | 0 | Pass |
| `python -I docs/zebot/execution/check-recovery.py` | 0 | 1080 current cases across 6 runs. Physical P1 pending. |
| `node tools/intake/compose.ts --check` | 0 | 4 checks: regenerated imports, pinned digest, byte equality, import in a child process |
| `compose.ts --check --seed changed-allowlist` | 1 | `ineligible feature @zebot/policy` |
| `compose.ts --check --seed cycle` | 1 | `cyclic dependency @zebot/contracts` |
| `compose.ts --check --seed stale-output` | 1 | Digest mismatch and regenerated-bytes mismatch |
| `compose.ts --check --seed unknown-seed` | 1 | `unknown seed unknown-seed` |
| `compose.ts` with no arguments, `--bogus`, `--check --bogus` | 2 | Usage or unsupported-argument message |

The `pnpm-lock.yaml` digest `c05e5cb9…e9ec` still matches `profile.json`. The `features.generated.ts` digest `92c94278…0078` matches the new `composition.sha256`. `git status` was the same before and after the review, apart from the new review files.

An unknown `--seed` value exits 1 with a failure message rather than 2. W05.md says unknown arguments exit 2, which holds for unknown flags. This is cosmetic.

## Claimed changes W05-R26 to W05-R32

| ID | Claim | Result | Evidence |
|---|---|---|---|
| W05-R26 | Recovery from the previous state finalizes with the previous digest and sequence | **Resolved.** `main.ts submit` with the before-commit, after-database-commit and after-commit faults all reopen `established`, stay established after a second restart, and accept or deduplicate the retry. In the crash matrix, 0 of 54 crash points are quarantined (9 were before). | N1, Q1, Q2, crash matrix |
| W05-R27 | `compose.ts --check` compares with the pinned digest, rejects seeds and unknown arguments, and checks import side effects | **Resolved for the composition checks.** In a temporary copy of the tree, real changes on disk are rejected with exit 1: a stale generated file, a narrowed allowlist, a cycle, an unverified requested feature, a generated file and pinned digest changed together, a missing generated file and a profile with no composition entry. **The side-effect part is incomplete:** see W05-R35. | N3, N4, commands |
| W05-R28 | One policy gate per owner | **Resolved.** Repeated `createPolicyGate` calls return the same object, and the epoch revocation from 7 to 8 survives restart. | Q4, N11, acceptance |
| W05-R29 | A received business key returns CONFLICT | **Resolved.** Reuse returns CONFLICT in the reserved, held, received and settled states. A cancelled key can be reused. | Q3, N10 |
| W05-R30 | Continuity lost during dispatch or compensation refuses without cancelling | **Resolved for dispatch:** refused, effect `reserved`, reservation `held`, 0 sends. **Not resolved for compensation:** see W05-R34 and W05-R33. Minor: dispatch returns `DENIED` when continuity is lost during the call and `UNAVAILABLE` once quarantine is known. | midsession, N5, N10 |
| W05-R31 | The witness is a SQLite file updated in place with synchronous FULL | **Partly resolved.** The rename is gone. The witness uses `journal_mode=DELETE`, so each commit happens when the rollback journal is unlinked, which is again a directory-entry change. A journal was present before every observed witness `COMMIT` and gone after it. SQLite documents that without EXTRA, "a single transaction that commits right before a power loss might get rolled back upon reboot", and EXTRA cannot flush the directory entry on Windows either. The outcome still fails closed: a reverted witness leads to `reconciliation-required` (Q6, commit-window). | N7, Q6, [SQLite PRAGMA synchronous](https://www.sqlite.org/pragma.html#pragma_synchronous) |
| W05-R32 | `approveCompensation` requires the configured credential | **Resolved for the synthetic layer.** The configured credential is approved. These variants are all DENIED: no credential, a wrong, empty, prefix or non-string credential, another approver's credential, credentials not configured, and an approver missing from `approvers`. Binding to an authenticated W04 identity remains a documented prerequisite. | Q13, N9 |

The legacy `authority-witness.json` case holds. A fresh database or an upgraded directory that contains only the legacy file reopens as `reconciliation-required`, not as a fresh installation. A deleted witness row, a dropped table, a garbage file and a trigger that silently ignores witness updates all fail closed (N8).

## New findings

### W05-R33 · high · A reserved compensation is sent by `dispatch()` without its compensation checks

`dispatch()` in `apps/owner/index.ts` (lines 661 to 733) never checks the effect's `kind`. A compensation effect with an outbox row passes because its `grantRef` is NULL, so the original-grant check is skipped. Its permit is `now + 2 s` because `grantExpires` defaults to infinity. The approval or decision expiry is never consulted. `dispatchCompensation` performs these checks, but `compensate()` calls it only on the first call. A later `compensate()` returns `duplicate: true, outcome: 'reserved'`, and `recover()` leaves reserved compensations alone. A compensation that reaches `reserved` without being dispatched is therefore stranded, except through `dispatch()`.

Ways a compensation is left `reserved`:
- A crash between the reservation commit and the dispatch commit: 6 of the 18 compensate crash points in the matrix (before #3 to after #5).
- Continuity lost during `compensate()` (N5), which the W05-R30 change now leaves reserved instead of cancelled.

Probe N6 left a compensation reserved and restarted (continuity `established`), then revoked the original grant (`grantUsable` false). `dispatch('comp-1')` returned `sent: true` and the executor was called once. With an original grant expiring 500 ms later, the permit ran to 1,500 ms past the grant's expiry. This breaks the W05-R02 requirement (compensation dispatch checks the original grant) and the W05-R22 bound through a second entry point. It is an external effect after a durable revocation.

This path predates this round; the final review's crash matrix replayed only `compensate()` and missed it.

Fix: make `dispatch()` refuse `kind = 'compensation'`, or route it through `dispatchCompensation`. Have `compensate()` resume a reserved compensation through the same checks, or cancel it and release its approval. Add an acceptance case covering a crash between reservation and dispatch.

### W05-R34 · medium · Compensation under continuity loss reports execution and consumes the approval; the W05.md R30 claim does not hold for compensation

N5 tested two cases.

- **Witness damaged before `compensate()`.** The reservation `mutate` detects the change and runs its body on the quarantine path, which does not update the witness. It records the decision, marks `approval-1` as used and inserts `comp-1` as `reserved`. `dispatchCompensation` then refuses, and `compensate()` returns `{ok: true, executed: true, outcome: 'reconciliation-required'}`.
- **Witness damaged between reservation and dispatch.** The result is the same, and a retry returns `duplicate: true, outcome: 'reserved'`.

No send happened in either case, but the caller is told the compensation executed. The approval is spent, and the stranded effect is exposed to W05-R33.

Fix:
- Return `ok: false, executed: false` with `UNAVAILABLE` when the outcome is `reconciliation-required`.
- Check continuity before the reservation `mutate`, so the approval is not consumed in quarantine.
- Correct W05.md.

### W05-R35 · medium · The compose import side-effect check hangs on a started service and passes some timers and listeners

`importSideEffects` in `tools/intake/compose.ts` runs `spawnSync` with no timeout, and the child script never exits explicitly. N4 replaced `@zebot/policy` with test packages in a temporary tree. The generated text and pinned digest were unchanged, so only this check applies.

| Package behaviour on import | Result |
|---|---|
| Starts a TCP server listening | `compose.ts --check` never returns (the probe killed it after 60 s) |
| Starts a ref'd interval | Never returns (killed after 60 s) |
| Spawns a child process | Detected, exit 1 |
| Starts an unref'd interval | Exit 0 with "started no service, listener or timer" |
| Schedules an unref'd timer that later listens | Exit 0 with the same message |
| Registers a `SIGINT` listener | Exit 0 with the same message |

A hang is not a zero exit. It still gives no assertion output, and W05.md says the check confirms that the import "starts no service, listener or timer". The two first-party packages in the composition currently have no side effects.

Fix:
- Add a timeout to the child and end the child explicitly.
- Compare `process.getActiveResourcesInfo()` including unref'd handles, or use `async_hooks` to record every handle created.
- Count every process event's listeners.
- Add a seeded side-effect fixture.

### W05-R36 · medium · The W05 evidence predates the reviewed tree and has no compose transcript

The files in `docs/zebot/execution/W05-evidence/` are dated 8:03 PM. The implementation files changed at 9:08 PM. `w05-test.txt` records 29 tests and `acceptance.txt` records 103, against 38 and 112 now. No transcript of `compose.ts --check` or its seeded rejections is recorded.

The W05 order's completion requires attached evidence, including a red/green transcript. `READINESS.md` requires seeded rejection and independent positive evidence for the compose check. This review's `verification.txt` is independent evidence, but the implementer's evidence should be regenerated from the tested tree.

### W05-R31 (low, partly resolved)

See the table above. Use `journal_mode=TRUNCATE`, `PERSIST` or `WAL` for the witness, so its commit point does not depend on a directory entry, or document the remaining rollback window.

## Earlier findings W05-R01 to W05-R25

| ID | Status |
|---|---|
| R01, R04, R06, R07, R08, R10, R11, R13, R14, R15, R16, R24, R25 | Resolved. The ported probes P1 to P17 and F1 to F8 reproduce the final-review results. |
| R02 | Resolved for `compensate()` (P3: DENIED, 0 sends). Bypassed through `dispatch()`: W05-R33. |
| R03, R21 | Resolved. Their residual W05-R32 is resolved for the synthetic layer. |
| R05, R19 | Resolved. The window before commit (W05-R26) is fixed. |
| R09 | Resolved. W05-R27 is resolved; the side-effect residual is W05-R35. |
| R12 | Open, assigned to W46. P8: 2 sends after restoring the database and witness together. P9: a witness forged with the adjacent key is accepted. |
| R17, R18 | Resolved by documentation. |
| R20 | Resolved. W05-R28 is resolved. |
| R22 | Resolved for `compensate()` (F2: 0 ms excess). Bypassed through `dispatch()`: W05-R33, 1,500 ms excess. |
| R23 | Resolved. W05-R29 is resolved. |

## Required cases and the 100-replay rule

| Case | Result |
|---|---|
| Crash before commit, after commit, after dispatch and before acknowledgement | All pass |
| Lost acknowledgement, missing receipt, concurrent ownership | All pass |
| Clock rollback, expired grants, corrupted checkpoints, revoked sessions | All pass |
| Incompatible versions, interrupted migrations, old backups, personal data disabled | All pass |
| COMPOSE | Passes, with the side-effect check incomplete (W05-R35) |
| 100 replays with a restart every 10 | 1 run, 100 duplicate replies, 1 send |
| Crash matrix replays | 100 replays after every crash point: no point exceeded one send |
| Dispatch fault modes (N2) | 1 send in total, effect held |

## W04-R10

W04-R10 remains **open and not fully resolved**. These parts now hold:
- Expiry survives a restart, a missing checkpoint and clock rollback.
- A missing, damaged or invalid witness or key fails closed.
- Old backups are quarantined.
- Revocations persist through the single policy gate (W05-R28 resolved).
- Recovery from a crash before commit no longer quarantines (W05-R26 resolved).

These parts remain open:
- W05-R12: a whole-machine restore and a forgery with the adjacent key, assigned to W46.
- W05-R33: a reserved compensation sent after the original grant was revoked and past its expiry.
- The W05-R31 power-loss window, which fails closed.

W04-R10 stays not fully resolved until W46 provides the protected monotonic witness and that work is independently verified.

## Provenance

Parity under strict sources matched the pinned blobs for C14, C15, C16, C18, C35 and C75. These files have not changed since the final review:
- `rights.json`
- the T3 notice
- W05.md's provenance table

## Probes

All probes are in `probes-recheck/`. The originals in `probes/`, `probes-followup/` and `probes-final/` are unchanged. The ported copies keep each probe's intent and change only how the witness is accessed and how approvals are configured. Each copy's header lists its changes.

| File | Purpose |
|---|---|
| `witness-util.mjs` | Reads and writes the `{record, mac}` content in `authority-witness.sqlite`, and holds the acceptance credential `{'approver-1': 'synthetic-approver-credential-1'}` |
| `probes-recheck.mjs` | Copy of `probes-keyed.mjs` (P1 to P17); P9 forges the SQLite witness |
| `followup-recheck.mjs` | Copy of `followup-keyed.mjs` (F1 to F8), with the SQLite witness and credentials |
| `commit-window-recheck.mjs` | Copy of `commit-window.mjs` |
| `midsession-recheck.mjs` | Copy of `midsession-quarantine.mjs`; also re-dispatches after the witness is restored |
| `final-recheck.mjs` | Copy of `final.mjs` (Q1 to Q14); Q13 also tries wrong, empty and configured credentials |
| `crash-matrix.mjs`, `crash-child.mjs` | Copies of the final crash matrix with credentials, a second-restart check and a compensation-state check |
| `recheck-new.mjs` | New probes N1 to N11 |
| `run-verification.ps1`, `verification.txt` | The command run and its transcript |

Each probe's output is in the matching `*-out.json` file.
