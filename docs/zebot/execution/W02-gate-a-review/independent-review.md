# Independent review: W02 Gate A critical correctness

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session. This session did not produce the implementation or the evidence, and it changed no source, test or evidence file. It wrote only this report and `independent-review.json`.

Date: 21 December 2026. Machine: the Windows development PC that holds the repository, using the pinned Node v26.12.1 and Electron 44.10.1 from the W02 sources.

## Decision

**Pass.** There are no unresolved critical correctness findings for candidates A and B.

This decision covers critical correctness only. It does not override the failures recorded in the evidence. Candidate B stays rejected by the Gate A evaluator because its manifest-bound process tree records 5 processes that survived exit (finding F8). Once this review is supplied, the evaluator selects candidate A. I confirmed this with a temporary review in a copy of the evidence; see "Commands run".

The noncritical findings below should be fixed. F1 is a real defect in the selection logic that the correction decision explicitly rules out. It fails closed, so it cannot cause a wrong selection, and the current evidence does not trigger it.

## Bindings

| Item | Value | How I checked it |
|---|---|---|
| Historical harness | `a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490` | `digest()` returns this value. Both inventories and both fault ledgers record it. |
| Evidence manifest A | `0a35f3c4968fcb7f5dfb34ac3dcbbd72bf9340558959cee3af9c7fb4a67c2183` | SHA-256 computed by me. All 9 listed files match their digests, and no file in the folder is unlisted. |
| Evidence manifest B | `cd17f601996f9e01a8974a1bef50b2075bcd5d697c514b876020a31d10b14782` | SHA-256 computed by me. All 9 listed files match, and no file is unlisted. |
| Package manifest | `e4e7fa1bc56c4554e44aedded37204cc1180ece05647f48337b81b4d3ebf9ba7` | SHA-256 of `package-manifest.json`. All 275 listed files match their recorded byte counts and SHA-256 digests. |
| Graphical wrapper | `e9bb1739d70dd95a258b7a34f84d53a887be704ff45dafbc0486eb4fc828ba19` | The current `wrapperDigest()` equals the value in both candidate inventories. The current `dist/w02-ui` matches all 109 inventoried files byte for byte. |
| Startup evidence | A `300bbe04…27f2`, B `fe77b4d1…113d` | Both match the `sourceSha256` values in `performance-assessment.json`. |

## Review by scope item

1. **Execution ownership: pass.** `guard.ts` holds `BEGIN IMMEDIATE` with `busy_timeout=0` on `writer.lock`. In every harness row, a second process received `{type:'busy',sqlite:5}` before the row could be written, giving 180 of 180 rows with `writers: 1` per candidate. The evidence check "second launch refused" calls `startOwner` in-process (F5), so I launched a real second Electron instance against a held profile. For both A and B, the second instance exited with code 1 and printed "another owner holds this profile", and every process of the first instance stayed alive.
2. **Transaction integrity: pass.** `observer.ts` asserts the net values `[6500,3000]` and a total of 9500 for every verified artifact, and 9501 for the planted forged fault. Its negative controls refuse 5 out of 5 cases. All 10 `forged-total` rows end `rejected`, and all 10 `after-verify` rows end `verified`. My own graphical run produced exactly one artifact, `{"effect":"evt1","currency":"SAR","net":[6500,3000],"total":9500}`, for each candidate. The `verifiedTotal` field in `effects.json` is a constant rather than a measurement (F3).
3. **Authorization: pass.** In every run, `decide()` refuses five altered views: epoch, revision, file, binding and principal. The `changed-input`, `null-input`, `malformed-input` and `missing-input` cuts end `conflict` with `attempts: 0` and `spent: 0` in 40 of 40 rows. The graphical check "changed input is refused before any decision" records 0 decisions. See F13 for the exact meaning of "before any decision".
4. **Cancellation without a write: pass.** All 10 `cancelled` rows end `cancelled` with 0 attempts. The owner-host cancellation check leaves 0 artifacts, and the acceptance tests reproduce it for both A and B.
5. **Duplicate prevention: pass.** Every row records 100 replays, and the replay loop asserts that the state does not change. `observer.ts` refuses a second artifact. `attempts` never exceeds 1. The receipt primary key with `ON CONFLICT DO NOTHING` and the `spent=0` claim stop a second dispatch. The graphical check "repeated approval does not create a second effect" passes.
6. **Recovery: pass.** All nine recovery cuts reach the expected state in 10 of 10 repeats. Unknown outcomes (`after-consume`, `lost-result`, `no-lookup`) stay `held` and are never retried. The harness kills the owner with SIGKILL at each cut. See F4 for the runtime difference for candidate A.
7. **Revocation and expiry: pass.** All 10 `revoked` and 10 `expired` rows end correctly with 0 attempts. `consume` refuses a revoked effect, a changed epoch and `now >= deadline` before it reads the input or dispatches.
8. **Graphical interaction: pass.** The evidence holds 19 of 19 graphical checks for each candidate. I reran `--ui-test` on Electron 44.10.1, and it passed all 15 of its checks for A and for B. Those checks include the native keystroke, the two controllers, closing every window during a pending decision, reattachment and the verified Arabic report. See F14 for the limits of the keystroke check.
9. **Source identity: pass.** Strict parity reproduced exactly: 13 pinned units plus AD in `localBlobMatches`, nothing in `unavailable`, exit 0. `parity.ts` checks each donor's git blob at its pinned commit, and `ZEBOT_REQUIRE_SOURCE=1` fails on any missing donor. See F11.
10. **Reversible runtime boundary: pass.** A and B implement the same `Endpoint` shape, `handle(Intent)` and `close()`, over the `Intent` and `OwnerView` types in `owner-host.ts`. The view port in `preload.ts` exposes five intents and no store access. The evaluator's own check is only a proxy (F10).
11. **Gate A evaluation and selection: pass with defects.** `selectGateA` ranks only candidates that passed and were not rejected for safety. Failed results are preserved with their reasons, and an exact tie falls to A then B. On the real evidence, B's failure does not block A. Defects: the command-line path crashes when a competitor's inventory or installed-bytes file is missing or malformed (F1, reproduced), and one review decision applies to every candidate (F2).
12. **Concurrent owner and window startup: pass.** The IPC handlers are registered, and `ownerReady = startCandidateOwner()` is assigned, in the same synchronous turn before any window is created. Every IPC call that reaches the owner (`zebot:view`, `broadcast`, the test helpers) awaits `ownerReady` first. The renderer shows the input only after its first `state()` call returns. In all 418 staged startup samples, `inputRendered` comes after `ownerReady`. If startup fails, the view never receives state and the default mode exits. On a busy result for B, `close()` stops only the second instance's own service child, so the real owner is untouched; my second-launch test confirms this. See F6 and F7.
13. **Candidate B process tree: not resolved; B stays rejected.** See F8. The record (5 survivors) is manifest-bound, and the evaluator rejects B for it. Three later checks by the implementation session and three of mine found 0 survivors. The recheck file has no collecting script in the package and is not manifest-bound, so it cannot supersede the record.
14. **Candidate B failed first-installation launches: not a correctness failure.** See F9. The two failures are 15-second view timeouts while B's owner service was still starting on a freshly copied package. A view cannot change state before the owner is ready, so nothing could have been written.

## Findings

### F1. Major, noncritical: an incomplete competitor can block selection in the command-line path (item 11)

In `qualify.ts`, `--scope gate-a --select` reads each candidate's `candidate-inventory.json` and `installed-bytes.json` with unguarded `readFileSync` and `JSON.parse` after calling `gateA`. If either file is missing or malformed for one candidate, the process throws before `selectGateA` runs. Nothing is selected and no results are preserved. This breaks two rules in GATE-CORRECTION section 1: a competitor with incomplete evidence must not prevent selection of a candidate that passed, and every failed result must be preserved.

I reproduced it in a temporary copy of the evidence with a temporary passing review. With B intact, A was selected (exit 0). After I deleted B's `installed-bytes.json`, the command failed with `ENOENT` and exit 1. The failure is fail-closed and does not occur with the current evidence.

Fix: treat unreadable comparison inputs as `NaN` for that candidate, let `gateA` record the reasons, and add a test for an incomplete competitor.

### F2. Moderate: review findings are not scoped per candidate (item 11)

`gateA` fails any candidate whose review lists unresolved critical findings, whichever candidate the findings concern. A critical finding against a rejected competitor would therefore block the candidate that passed. Recommend per-candidate decisions and per-candidate finding lists.

### F3. Moderate: constant fields in `effects.json` (items 2 and 5)

`collect.ts` writes `verifiedTotal: 9500`, `maxArtifactsPerEffect: 1`, `networkRequests: 0` and `buildDependency: false` as literal values, and `qualify.ts` checks those values. Those checks cannot fail. The properties themselves are verified elsewhere: by the observer assertions in every harness row, by the calibrated negative controls, by the graphical report check, and by my reruns of the harness and the graphical test. `networkObservation` honestly states that there was no packet capture. Recommend deriving these fields from measurements or labelling them as declarations.

### F4. Moderate: the fault ledger was not produced on candidate A's shipped runtime (items 1 to 7)

Both fault ledgers come from the historical harness: `labs/owner-spike/service.ts` on Node v26.12.1 with SQLite 3.54.0. Candidate B's service runs on that same pinned Node. Candidate A's owner runs inside Electron's embedded Node v24.22.1 with SQLite 3.53.4. The owner logic (`zain.ts`), the lock (`guard.ts`) and the SQLite layer are the same code. I checked that both runtimes take the same SQLite code paths: `isTransaction` and `setAuthorizer` are present, and both SQLite versions are at least 3.51.

I accept this for the provisional Gate A. A's graphical run on the real runtime reached a verified total of 9,500 with one artifact. Crash recovery at the 18 cuts on A's own runtime is still unmeasured. Recommend running the cut harness under Electron before Gate B.

### F5. Minor: two graphical-ledger checks run in-process (items 1 and 4)

"Second launch refused while owner holds profile" and "cancellation without write" come from in-process `startOwner` calls in `collect.ts`. They exercise neither a second application launch nor B's service path. My real second-launch test covers the gap for ownership.

### F6. Minor: profile writes before ownership is claimed (items 1 and 12)

`startOwner` creates `target/` and, if it is absent, writes the fixture `selected.json` before it claims `writer.lock`. A refused second launch also opens a window and Chromium's `electron-profile` inside the same profile before it exits, because Electron's `requestSingleInstanceLock` is not used. The owner's database is unaffected. Recommend claiming the lock first and adding the single-instance lock.

### F7. Minor: a failed initial state request leaves the view blank (item 12)

If the view's first `state()` call rejects, the view stays blank and never retries. This is acceptable because the default mode exits when owner startup fails.

### F8. Major for candidate B only, enforced by the gate: process-tree record (item 13)

B's Gate A `process-tree.json` records `survivingAfterQuit: 5` out of a 6-process tree, 3 seconds after the root process was forcibly killed. The record does not say which processes survived.

That result has not reproduced since. B's development evidence recorded 0. The implementation session's three rechecks found 0 at 3, 10 and 30 seconds. My three B runs and one A run also found 0. The cause is undetermined. One possibility is the heavy unrelated CPU load noted in the performance assessment.

The B owner service has no `disconnect` handler. After its parent dies, it relies on the event loop draining, which works only because the SQLite worker threads unref when idle. Recommend an explicit shutdown on `disconnect`.

This is not a transaction-correctness defect: the single writer is preserved even if an orphaned service keeps holding the lock. B stays rejected until new manifest-bound evidence passes.

### F9. Minor: B's first-installation failures (item 14)

`B-install-6` and `B-install-7` timed out after 15 seconds waiting for the input. Successful first-installation launches show B's `ownerReady` at 1,252 to 11,841 ms. This is a startup liveness and performance failure, and it is correctly preserved (`notReady: 2`). However, `startup.ts` counts the failed samples' time-to-error in `n` and `p95`, so B's first-installation p95 of 16,606.56 ms is a failure time, not a readiness time. Recommend reporting failures separately.

### F10. Minor: the boundary check is a proxy (item 10)

The evaluator's "reversible runtime boundary" requirement only checks `survivingAfterQuit === 0`. Recommend a direct check of the shared `Endpoint` interface.

### F11. Minor: hand-recorded inputs are not digest-bound (item 9 and the performance assessment)

The `"strict": true` field in `source-parity-W02.json` is not emitted by `parity.ts`, and `qualify.ts` does not check the assessment's `sourceSha256` values. I reproduced parity exactly and verified both startup digests by hand.

### F12. Minor: contradiction in `W02-CANDIDATE-A.md`

Its comparison table gives B 0 surviving processes, a figure from the development evidence. The Gate A evidence records 5. Recommend updating the table.

### F13. Minor: wording, and how approval text is bound (item 3)

The four input-fault cuts change the input after the decision is recorded (`decisions: 1`), and the change is refused before dispatch. Refusal before any decision is covered separately: `decide()` refuses the five altered views, and the graphical check records 0 decisions.

Separately, the owner host approves the text previously submitted for a language, not the text sent with the approval. The executed effect is always the bound fixture proposal, so no wrong effect can occur. Recommend binding approval to the displayed text.

### F14. Information: limits of the graphical input checks (item 8)

The "native keystroke" is `webContents.sendInputEvent`, which goes through Chromium's input pipeline rather than operating-system input. The other graphical actions are scripted DOM clicks and value setters. This is acceptable for Gate A.

## Commands run

All commands ran with the pinned Node v26.12.1 and the pnpm package directory first on `PATH`.

| Command | Result |
|---|---|
| Node script: SHA-256 and byte count of every file in `package-manifest.json`, the manifest itself, and both evidence manifests | 275 of 275 files match. Package manifest `e4e7fa1b…9ba7`. Manifests A and B match the stated digests. |
| Node script: recompute every file digest inside both evidence manifests, and check ledger rows, graphical checks, effects, installed-byte totals, warm-launch p95 and startup stage order | No mismatches and no unlisted files. 180 of 180 rows are correct per candidate. 19 of 19 graphical checks pass. Installed totals equal the sum of their files. Warm p95: A 594.09 ms, B 1,084.23 ms. In all 418 staged samples, the owner is ready before the input renders. |
| `node --test acceptance/W02.ui.test.mjs` | 8 of 8 pass. |
| `node --test "acceptance/*.test.mjs"` | 43 of 43 pass. This includes running the 18-cut harness once for each of A and B. |
| `node labs/owner-spike/ui/qualify.ts --scope gate-a … --select` (the command from the request, without `--review`) | Exit 2 and nothing selected. A fails only on the missing independent review. B is rejected for safety: "process leak: 5 processes survived exit". |
| `node tools/intake/parity.ts --order W02 --offline` with the strict source variables | Exit 0. 13 pinned units plus AD matched, nothing unavailable. Identical to the recorded result. |
| Node script: compare current `dist/w02-ui` with both candidate inventories, and compute `wrapperDigest()` | 109 of 109 files identical. Wrapper `e9bb1739…ba19` matches. |
| Electron 44.10.1 `--idle` launched 3 times for B and once for A, root killed after 8 s, tree checked at 3, 10 and 30 s | 0 survivors in every run. |
| Electron 44.10.1 `--ui-test` for A and for B in temporary profiles | 15 of 15 checks pass for each, with exactly one artifact of total 9,500. |
| Electron 44.10.1 real second launch against a held profile, for A and for B | The second instance exits 1 and prints "another owner holds this profile". Every process of the first instance stays alive. |
| Electron-as-Node and pinned Node: report the Node version, SQLite version and the `isTransaction` and `setAuthorizer` APIs | Electron: v24.22.1 with SQLite 3.53.4. Pinned: v26.12.1 with SQLite 3.54.0. Both provide both APIs. |
| `qualify.ts --scope gate-a --select` on a temporary copy of the evidence with a temporary passing review: once with B intact, once with B's `installed-bytes.json` removed | Intact: A selected, exit 0. Removed: `ENOENT` crash, exit 1 (F1). The temporary folder was deleted. |
| Same Gate A command with `--review docs/zebot/execution/W02-gate-a-review/independent-review.json` | Exit 0 and A selected: complexity 0, 385,641,661 installed bytes, returning-user p95 582.52 ms. A passes with no reasons. B is not selected because of the process-leak record and the failed reversible-boundary check. |

All temporary profiles and copies were created under `%TEMP%` and deleted afterwards. Only processes started by this review were terminated.
