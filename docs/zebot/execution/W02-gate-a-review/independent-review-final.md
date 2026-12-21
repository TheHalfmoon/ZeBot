# Final independent review: W02 Gate A changes after the follow-up review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. This review checks the Gate A changes the implementation session made after [independent-review-followup.md](independent-review-followup.md). This session changed no source, test or evidence file, did not overwrite the earlier reviews, and wrote only this report and `independent-review-final.json`.

## Decision

**Pass.** There are no unresolved critical correctness findings for candidates A and B.

- **N1 is fixed.** Null or non-object entries in a fault ledger or graphical checks fail that candidate without crashing, and a passing competitor is still selected.
- **N2 is fixed.** Findings with unknown or malformed candidate scopes apply to every candidate.
- **N3 is fixed in the code.** The top-level decision must be `pass`, candidate decisions are validated, and a per-candidate pass cannot override a top-level failure. The review request does not yet document these fields (R1).
- **F12 is fully corrected.**
- **Checks and safety:** no change weakens a check or lets a candidate with a safety failure be selected.
- **Current outcome:** the Gate A command selects A. B stays rejected because its evidence records a process leak.

## Bindings

| Item | Value | How I checked it |
|---|---|---|
| Current package manifest | `17f947eb6ecbb4379faad0f5507b5946cf1be4612141a8f3ecfeee3a6dd6f3c1` | SHA-256 computed by me. All 281 listed files match their sizes and digests. |
| Follow-up package manifest | `cab51606cff036e7fabd2d9d61e8b6fc57982cf1f30ba7892beca623d7aebcf4` | `package-manifest-followup.json` hashes to the value bound by the follow-up review. |
| Changes since the follow-up manifest | `labs/owner-spike/ui/qualify.ts`, `acceptance/W02.ui.test.mjs` and `docs/zebot/execution/W02-CANDIDATE-A.md` changed. The two follow-up review files and `package-manifest-followup.json` were added. Nothing was removed. | Compared the two manifests file by file. This matches `changesSinceFollowupReview`. |
| Evidence manifest A | `0a35f3c4968fcb7f5dfb34ac3dcbbd72bf9340558959cee3af9c7fb4a67c2183` | Recomputed; unchanged. |
| Evidence manifest B | `cd17f601996f9e01a8974a1bef50b2075bcd5d697c514b876020a31d10b14782` | Recomputed; unchanged. |
| Historical harness and wrapper | `a539d0a6…7490` and `e9bb1739…ba19` | Recomputed with `digest()` and `wrapperDigest()`; both unchanged. |

## Method

I read the changed parts of `gateA` and the command-line path, plus the helpers they call (`loadEvidence`, `checkFaults`, `checkInventory`, `checkCandidate`, `checkRenderer` and `isObject`). I then ran 42 probes of the real `qualify.ts --scope gate-a --select` command against temporary copies of the real evidence. Wherever I changed an evidence file, I rebuilt that candidate's evidence manifest and bound the probe review to it, so each failure came from the change itself, not from a digest mismatch. I deleted the probe script and its copies afterwards.

## 1. N1: non-object ledger entries. Fixed

`gateA` now replaces any non-object row or graphical entry with `{}` before the requirement checks run. Those checks therefore fail instead of throwing. `checkFaults` also reports each malformed row by index.

| Probe | Result |
|---|---|
| B: one `null` row added | Exit 0, A selected. B fails with "malformed evidence: fault-ledger.rows[180]" and the execution-ownership requirement. |
| B: one `null` graphical check added | Exit 0, A selected. B fails on the graphical-interaction requirement. |
| B: rows and graphical checks that are numbers, strings, arrays and booleans | Exit 0, A selected. B fails with each malformed row and both requirements. |
| B: every row and graphical check replaced by `null` | Exit 0, A selected. B fails with every row, every cut and every graphical check reported. |
| B: `rows` an object and `graphical` a string | Exit 0, A selected. B fails with both fields reported as incomplete. |
| B: `null` entries in installed-bytes, candidate-inventory, renderer-inventory and process-tree | Exit 0, A selected. B fails on the inventory entries. |
| B: `effects.json` an array; `fault-ledger.json` is `null` | Exit 0, A selected. B fails with "is not an object" and every dependent requirement. |
| A: one `null` row, or one `null` graphical check | A fails, nothing is selected (exit 2). |

The new acceptance test covers null ledger entries in a competitor on the command line.

## 2. N2: finding scopes. Fixed

A finding is now limited to particular candidates only when it is an object with a non-empty `candidates` array whose every entry is exactly `"A"` or `"B"`. Anything else applies to every candidate.

| Finding scope | Result |
|---|---|
| `["a"]`, `["Candidate A"]`, `["B","x"]`, `[null]`, `[["B"]]` | Both fail |
| String `"B"`, an object, `[]`, no `candidates` field | Both fail |
| A bare string finding, or a `null` finding | Both fail |
| `["A"]` | A fails; nothing selected |
| `["A","B"]` | Both fail |
| `["B"]` or `["B","B"]` | Only B fails; A selected |

The acceptance test covers `["a"]`, `["Candidate A"]`, `["C"]` and `["B","unknown"]`.

## 3. N3: decision validation and precedence. Fixed in the code

The top-level `decision` must be exactly `pass`. `candidateDecisions`, when present, must be an object whose keys are `A` or `B` and whose values are `pass` or `fail`. A candidate's own `fail` adds a failure, so per-candidate decisions can only restrict the top-level result.

| Review content | Result |
|---|---|
| `decision: "fail"` with `candidateDecisions` A and B both `pass` | Both fail |
| `decision: "PASS"`, or no top-level decision | Both fail |
| `candidateDecisions` that are `null`, an array or a string | Both fail as malformed |
| Keys `C` or `a`; values `"Pass"` or `null` | Both fail |
| `candidateDecisions: {}` | A selected |
| `{B: "fail"}` | Only B fails; A selected |
| `{A: "fail", B: "pass"}` | Nothing selected, because B stays rejected for safety |
| Duplicate `decision` key | Rejected by the strict parser; both fail |

**R1, minor, documentation.** [REVIEW-REQUEST.md](REVIEW-REQUEST.md) still shows only a top-level `decision` and `unresolvedCriticalFindings`. It should document that `candidateDecisions` can only restrict the top-level decision, and that a finding is scoped only by a `candidates` array of `A` and `B`. The code fails closed for every malformed form, so this is not a correctness problem.

**R2, information.** An invalid candidate decision for one candidate fails the review for both. For example, `{A: "Pass"}` also fails B. This is conservative, because it treats the whole review as malformed.

## 4. F12: fully corrected

The comparison table in [W02-CANDIDATE-A.md](../W02-CANDIDATE-A.md) now has separate rows for surviving processes:

- in the preserved development evidence, A 0 and B 0;
- in the Gate A evidence, A 0 and B 5.

The paragraph below it reports the three rechecks and states that B remains rejected. The document no longer contradicts the Gate A evidence.

## 5. New critical problems, weakened checks, safety selection

- **New critical problems:** none.
- **Weakened checks:** none. `safetyPattern`, the evidence checks and `selectGateA` (`eligible = passed && !rejectedForSafety`) are unchanged. N2 and N3 strictly tighten the review check compared with the follow-up package.
- **Earlier tests:** every earlier acceptance assertion is still present and passing. That includes the producer-written review, the open finding, the stale manifest binding, the unsafe candidate, the partial parity, the scoped finding and the missing competitor inputs.
- **Safety selection:** a candidate with a safety failure was never selected in any probe. With a duplicate effect injected into A, nothing was selected. With that change plus B's process leak removed, B was selected, as the selection rule requires.
- **R3, minor, predates these changes, fails closed.** The command-line path reads the shared `--performance` file with plain `JSON.parse` for the ranking. A malformed file stops the command with exit 1 and a `SyntaxError`, and no result is preserved. This is a shared input, not a competitor's evidence, so no candidate can be selected wrongly. Reading it with the guarded strict parser would let `gateA` report it instead.

The initial review's other findings (F3 to F11, F13 and F14) were not part of these changes and remain open as recorded.

## Commands run

All commands ran with the pinned Node v26.12.1 and the pnpm package directory first on `PATH`.

| Command | Result |
|---|---|
| Node script: digests of every file in the current manifest, the manifest digests, both evidence manifests, and a file-by-file comparison with the follow-up manifest | 281 of 281 files match. Current manifest `17f947eb…f3c1`. Evidence manifests unchanged. Only the 3 listed files changed and 3 review files were added. |
| Probe script in `%TEMP%` (deleted afterwards): 42 runs of `qualify.ts --scope gate-a --select` on temporary copies of the real evidence | Results in sections 1 to 3 and 5. No crash from candidate evidence. |
| `node --test "acceptance/*.test.mjs"` | 43 of 43 pass |
| `node node_modules/typescript/bin/tsc --noEmit` | Exit 0, no errors |
| `node labs/owner-spike/ui/qualify.ts --scope gate-a --evidence-root docs/zebot/execution/W02-gate-a-evidence --performance …/performance-assessment.json --source-parity …/source-parity-W02.json --review docs/zebot/execution/W02-gate-a-review/independent-review-followup.json --select` | Exit 0 and A selected (complexity 0, 385,641,661 bytes, p95 582.52 ms). A passes with no reasons. B fails on the process leak and the reversible-boundary requirement. |
| Same command with `--review docs/zebot/execution/W02-gate-a-review/independent-review-final.json` | Exit 0 and A selected. A passes with no reasons and the review verified. B fails on the process leak and the reversible-boundary requirement. |
| Same command with `--performance` pointing to a temporary file containing `{` | Exit 1 with `SyntaxError` (R3) |
| `wrapperDigest()` and `digest()` | Wrapper `e9bb1739…ba19` and harness `a539d0a6…7490`, both unchanged |
