# W04 follow-up independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W04, identity and capability checks
Base: `90df0c350a8bed4de1c7c87696db65041fd0ed1a` on `codex/zebot-engineering`, with W04 uncommitted
Date: 2026-12-21
Follows: [independent-review.md](independent-review.md)

## Decision: pass

Both earlier critical findings are resolved, and reviewer probes confirm this. No critical finding is open, so the order passes under the review rule. All verification commands pass: W04 16/16, full suite 72/72, strict parity for W01 to W04. Provenance remains clean.

Two **high** findings remain open and should be fixed before redaction or scheduling is relied on:

- **W04-R04 is not resolved.** The URL scan is now linear, but `hideWords` adds a new quadratic case. The trim `/["'),.;]+$/g` rescans trailing punctuation from every start position. `hideSecrets` took 24.8 s on 160,000 closing parentheses followed by a letter. That extrapolates to about 18 minutes at the 1 MiB `MAX_TEXT` bound. The linear-time acceptance case does not include this input, and the W04.md sentence "The redaction scans run in linear time" is not accurate.
- **W04-R13 (new): a different zone spelling arms the same slot again.** The slot key uses the raw zone string, but Intl accepts aliases and ignores case. Schedule-1 at 2026-11-01 01:30, fold 0, was armed as `America/New_York`, `US/Eastern` and `america/new_york`. All three resolved to 05:30Z and all three executed, so the observer saw three runs for one slot.

## Status of earlier findings

| ID | Was | Now | Basis |
|---|---|---|---|
| W04-R01 | critical | resolved | These are all denied with no transport call: self-delegation, delegating a capability the parent does not hold directly, and a child that is not enrolled or is in another workspace. Child grants are bound to the child's identity, expire with the source or delegation grant, and cannot be re-delegated. |
| W04-R02 | critical | resolved | Occurrences record their workspace and the arming principal. With two workspaces at epoch 7, revoking ws-team stops the owner, and a ws-other principal gets STALE. |
| W04-R03 | high | resolved | Arming needs a connection and a schedule/arm grant, and running needs a schedule/run grant. After rollback, runs and arming are denied and no new connection opens. |
| W04-R04 | high | **unresolved** | See above. |
| W04-R05 | medium | partially resolved | Quoted JSON keys, Basic and Bearer values, JWTs, "password is" and URL credentials are now hidden. Low-severity gaps remain: an escaped quote inside a JSON value, `Token` authorization, multi-word values, `https://:secret@`, an `@` inside a password, and `pwd=`. |
| W04-R06 | medium | resolved | Identity comes from a WeakMap-issued connection. Forged fields, plain objects, copied connections and connections from another gate are all denied. |
| W04-R07 | medium | resolved | Exact codes and an observer occurrence count are asserted, and new cases cover the earlier findings. The timing case still misses the W04-R04 input. |
| W04-R08 | low | resolved | Children must be enrolled, and a fifth active child is denied. |
| W04-R09 | low | resolved | Fold and gap resolution are verified, and a mismatched `dueAt` returns INVALID. See W04-R13. |
| W04-R10 | low | deferred as documented | Still reproduces without a checkpoint. W04.md assigns it to W05 and W46. |
| W04-R11 | low | resolved | Malformed input returns INVALID, or STALE for a malformed owner, with no transport call. |
| W04-R12 | low | accepted as documented | `red.txt` is unchanged and its limits are stated in W04.md. The other evidence was regenerated and matches fresh runs. |

## New findings

| ID | Severity | File | Finding |
|---|---|---|---|
| W04-R13 | high | `packages/policy/index.ts`, `timezone.ts` | Zone aliases and case variants create separate slots for the same schedule slot, so the slot ran three times. Key the slot on workspace, schedule and the resolved instant, or the civil date plus ordinal, using the canonical zone. |
| W04-R14 | medium | `packages/policy/index.ts` | An occurrence does not record its scope or arm grant. A schedule/run grant for `scope-unrelated` ran an occurrence armed under scope-alpha. |
| W04-R15 | low | `packages/policy/grants.ts` | Any enrolled principal in the workspace can be a child, including the sibling specialist principal-beta, which then dispatched in scope-alpha. This is within the parent's authority, so it is not an escalation. Consider declared child principals. |
| W04-R16 | low | `packages/policy/index.ts`, `session.ts` | `openConnection`, `rollback`, `revokeEpoch`, `setWallClock`, `checkpoint`, `snapshot` and `occurrence` sit on the same object as the request methods. Any holder can open a connection for any enrolled principal, and `snapshot()` exposes principals and epochs. Connections never expire. |

## Provenance

All three donor blobs match their pins, and no shared runs of 40 characters were found in any W04 file, including the new `timezone.ts`. The only 24-character overlap is the generic `request.capability, request.operation`, as before. The rewritten redaction shares behavioural ideas with C23 but no text. `vendor/` is untracked, and `rights.json` is unchanged with C19, C23 and C26 "not admitted".

## Commands

| Command | Result |
|---|---|
| `node tools/intake/index.ts check --offline` | pass, 4 packages |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | pass |
| `node node_modules/typescript/bin/tsc --noEmit`, `pnpm exec tsc --noEmit` | pass |
| `node --test acceptance/W04.test.mjs` | 16/16 |
| `node --test "acceptance/*.test.mjs"` | 72/72 |
| `node tools/intake/parity.ts --order W04 --offline` (strict), and W01, W02, W03 | pass |
| Parity for W04 with the OC checkout missing | exit 1 |
| `python -I docs/zebot/execution/check-recovery.py` | pass |
| `node packages/contracts/codegen.ts --check` | no drift |
| Reviewer probes in `%TEMP%/w04-review-probes` (`probe2.mjs`, `probe3.mjs`, `traces2.mjs`, `overlap.mjs`) | earlier fixes confirmed; W04-R04 and W04-R13 to W04-R16 reproduced; observer traces reproduced exactly |

No implementation, test, fixture or evidence file was changed.
