# Follow-up independent review: W02 Gate A changes after the initial review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. This follow-up checks the Gate A changes the implementation session made after [independent-review.md](independent-review.md). This session changed no source, test or evidence file, did not overwrite the initial review, and wrote only this report and `independent-review-followup.json`.

## Decision

**Pass.** There are still no unresolved critical correctness findings for candidates A and B.

- **F1 is fixed** as specified, though a related crash path from before the changes remains (N1).
- **F2 is fixed**, but the change adds a fail-open path: a critical finding with an unrecognized candidate label is ignored by every candidate (N2). N2 should be fixed before the per-candidate fields are relied on.
- **F12 is corrected.**
- **Safety:** no change lets a candidate with a safety failure be selected.
- **Current outcome:** with either review, the Gate A command selects A, and B stays rejected because its evidence records a process leak.

## Bindings

| Item | Value | How I checked it |
|---|---|---|
| Updated package manifest | `cab51606cff036e7fabd2d9d61e8b6fc57982cf1f30ba7892beca623d7aebcf4` | SHA-256 computed by me. All 278 listed files match their sizes and digests. |
| Initial package manifest | `e4e7fa1bc56c4554e44aedded37204cc1180ece05647f48337b81b4d3ebf9ba7` | `package-manifest-initial.json` hashes to the value bound by the initial review. |
| Changes since the initial manifest | `labs/owner-spike/ui/qualify.ts`, `acceptance/W02.ui.test.mjs` and `docs/zebot/execution/W02-CANDIDATE-A.md` changed. The two initial review files and `package-manifest-initial.json` were added. Nothing was removed. | Compared the two manifests file by file. This matches `changesSinceInitialReview`. |
| Evidence manifest A | `0a35f3c4968fcb7f5dfb34ac3dcbbd72bf9340558959cee3af9c7fb4a67c2183` | Recomputed; unchanged. |
| Evidence manifest B | `cd17f601996f9e01a8974a1bef50b2075bcd5d697c514b876020a31d10b14782` | Recomputed; unchanged. |
| Historical harness and wrapper | `a539d0a6…7490` and `e9bb1739…ba19` | Both unchanged. `qualify.ts` is excluded from the wrapper digest by design. |
| Initial review files | `independent-review.json` and `independent-review.md` | Their sizes and digests match the updated manifest, and their content is unchanged. |

## 1. F1: incomplete competitor on the command line. Fixed, with a related path remaining

The command line now reads `candidate-inventory.json` and `installed-bytes.json` through a guarded strict parse. Missing, malformed or non-object content becomes `{}`, so the comparison values become `NaN`, while `gateA` still records the evidence problem.

I probed this against temporary copies of the real evidence, using a temporary passing review. In every case the command exited 0, selected A, and preserved B's failed result with specific reasons:

| Probe on B's evidence | Reasons preserved for B |
|---|---|
| `candidate-inventory.json` malformed (`{`) and `installed-bytes.json` with a duplicate key | malformed evidence for both files, both manifest-digest mismatches, and the process leak |
| `candidate-inventory.json` missing | "missing evidence: candidate-inventory.json" and the process leak |
| `installed-bytes.json` is an array | "malformed evidence: installed-bytes.json is not an object", the digest mismatch and the process leak |
| `evidence-manifest.json` malformed | the malformed manifest, the process leak, and "independent review does not bind the candidate evidence manifest" |

When A's own inventory was missing, A failed with "missing evidence: candidate-inventory.json" and nothing was selected. The fix does not let an incomplete candidate pass.

The comparison now uses the same strict parser as `gateA`. A candidate that passes has well-formed inputs, so the ranking is unchanged: A, complexity 0, 385,641,661 bytes, p95 582.52 ms. The new acceptance test covers a missing competitor inventory and installed-bytes file on the command line.

**N1, residual.** A `null` entry in a competitor's fault ledger still crashes the whole command with exit 1 and no selection:

- `rows: [null]` fails with `TypeError: Cannot read properties of null (reading 'writers')`.
- A `null` in `graphical` fails with `... (reading 'pass')`.

`checkFaults` tolerates these entries, but the requirement checks in `gateA` (`rows.every`, `cutOk`, `graphicalOk`, `graphical.every`) dereference them without an `isObject` guard. This existed before the change. It fails closed, but it is the same class of problem as F1, so the correction rule is not yet fully met.

## 2. F2: findings scoped per candidate. Fixed, with a new fail-open path

`gateA` now uses `candidateDecisions[candidate]` when present, otherwise `decision`. It counts an unresolved critical finding against a candidate when the finding is not an object, has no `candidates` array, has an empty array, or lists that candidate.

Probes against the real evidence:

| Review content | Result |
|---|---|
| Finding scoped to B | A passes and is selected; B also fails on the review. Correct. |
| Finding scoped to A | A fails; nothing selected. Correct. |
| Unscoped string finding | Both fail. Correct. |
| Object finding without `candidates` | Both fail. Correct. |
| `candidates` given as the string `"A"` | Both fail. Correct, fails closed. |
| `candidateDecisions` with A fail and B pass | Nothing selected. B is still rejected for safety. Correct. |
| Top-level `decision: "fail"` with a B-scoped finding and no `candidateDecisions` | Both fail. Correct. |

**N2, new, major but not critical: unrecognized candidate labels are ignored.** A finding whose `candidates` array names no real candidate, such as `["a"]` or `["Candidate A"]`, applies to neither candidate. I reproduced both labels: A passed and was selected despite an unresolved critical finding. Before the change, every listed finding blocked. A reviewer's labelling mistake now silently removes a critical finding, so this check is weaker than before.

It does not affect the current reviews, which list no unresolved critical findings. It also cannot override an evidence-based safety rejection. It should still be fixed by doing one of the following:

- Count a finding against every candidate when its `candidates` array contains no recognized candidate (`"A"` or `"B"`).
- Reject such a review as malformed.

**N3, minor: precedence of per-candidate decisions.** A review with top-level `decision: "fail"` and `candidateDecisions: {A: "pass"}` passes A. That is the intended per-candidate mechanism, but the precedence is not documented, and REVIEW-REQUEST.md still describes a single decision. Recommendations:

- Document that `candidateDecisions` overrides `decision`.
- Validate that `candidateDecisions` uses only the keys `A` and `B` with the values `pass` and `fail`.

## 3. F12: corrected

`W02-CANDIDATE-A.md` now states that the Gate A evidence records 0 surviving processes for A and 5 for B. It says the three rechecks found 0 for B, and that the recorded B result is preserved and keeps B rejected. The comparison table still shows 0 and 0 under "Measure from the preserved Windows evidence", which is the development evidence. The new paragraph directly below the table resolves the contradiction. Labelling that table "development evidence" would make it clearer.

## 4. New critical problems, weakened checks, safety selection

- **New critical problems:** none.
- **Unchanged logic:** `safetyPattern`, the evidence checks, `selectGateA` (`eligible = passed && !rejectedForSafety`) and the earlier assertions in the acceptance test are unchanged. That includes the producer-written review, the open finding, the stale manifest binding, the unsafe candidate and the partial parity.
- **Safety selection:** a candidate with a safety failure still cannot be selected. B is not selected even when a review marks it `pass` (probe S1).
- **Weakened check:** the review check is weaker in the case of an unrecognized candidate label (N2).

The initial review's other findings (F3 to F11, F13 and F14) were not part of this change and remain open as recorded.

## Commands run

All commands ran with the pinned Node v26.12.1 and the pnpm package directory first on `PATH`.

| Command | Result |
|---|---|
| Node script: digests of every file in the updated manifest, both package manifests, both evidence manifests, and a file-by-file comparison with the initial manifest | 278 of 278 files match. Updated manifest `cab51606…ebcf4`. Evidence manifests unchanged. Only the 3 listed files changed and 3 review files were added. |
| Read the changed sections of `qualify.ts`, `acceptance/W02.ui.test.mjs` and `W02-CANDIDATE-A.md` | Described above |
| Probe script in `%TEMP%` (deleted afterwards): 18 runs of `qualify.ts --scope gate-a --select` on temporary copies of the evidence with temporary reviews | Results in sections 1 and 2. N1 and N2 reproduced. |
| `node --test "acceptance/*.test.mjs"` | 43 of 43 pass |
| `node labs/owner-spike/ui/qualify.ts --scope gate-a --evidence-root docs/zebot/execution/W02-gate-a-evidence --performance …/performance-assessment.json --source-parity …/source-parity-W02.json --review docs/zebot/execution/W02-gate-a-review/independent-review.json --select` | Exit 0. A selected and passes with no reasons. B fails on the process leak and the reversible-boundary requirement. |
| Same command with `--review docs/zebot/execution/W02-gate-a-review/independent-review-followup.json` | Exit 0 and A selected. A passes with no reasons and the review verified. B fails on the process leak and the reversible-boundary requirement. |
| `wrapperDigest()` and `digest()` | Wrapper `e9bb1739…ba19` and harness `a539d0a6…7490`, both unchanged |
