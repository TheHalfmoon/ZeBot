# W04 final independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W04, identity and capability checks
Base: `90df0c350a8bed4de1c7c87696db65041fd0ed1a` on `codex/zebot-engineering`, with W04 uncommitted
Date: 2026-12-21
Follows: [independent-review-followup.md](independent-review-followup.md)

## Decision: pass

No critical correctness, safety or provenance finding is open, so the order passes under the review rule. Reviewer probes show no regression in the earlier critical fixes. W04-R14, W04-R15 and W04-R16 are resolved, and every redaction gap listed under W04-R05 in the follow-up review is now hidden. All verification commands pass: W04 18/18, full suite 74/74, strict parity for W01 to W04. The observer traces reproduce exactly, and provenance is clean.

Two findings remain open and should be fixed before redaction or scheduling is relied on:

- **W04-R04 (high) is still unresolved.** The trailing-punctuation trim from the follow-up review is now linear. 1 MiB of closing parentheses, quotes or letters takes 6 to 33 ms. The rewritten assignment scanner is quadratic instead. In `hideAssignments` (`keyring.ts` line 102), the check `/^\s*[{[]/.test(line.slice(0, index)) || line.slice(valueEnd).includes('}')` runs once for every unquoted assignment, and each time it rescans the line prefix and the rest of the line. A 1 MiB reply made of `token=a,` assignments ending in `}` takes about 3 s. With 400,000 spaces before the assignments it takes 30 to 34 s, and at half that size it takes 8 s. Without the final `}`, the same input takes 5 ms. `authorization-timing.json` does not cover this input, and W04.md still says "The redaction scans run in linear time".
- **W04-R13 is only partly resolved (now medium).** Aliases and letter case now map to one canonical zone and return CONFLICT. However, the slot key still includes the zone, so a different real zone with the same instant counts as a new slot. Schedule-1 at 2026-11-01 01:30, fold 0, was armed under `America/New_York`, `EST5EDT`, `America/Toronto` and `America/Nassau`. All four resolved to 05:30Z, all four executed, and the observer recorded four runs. contracts.md defines the slot as the schedule ID plus the civil date and ordinal, and says consumed slots carry across zone edits.

## Status of earlier findings

| ID | Was | Now | Basis |
|---|---|---|---|
| W04-R01 | critical | resolved | No regression. Self-delegation and delegation of a capability the parent does not hold are denied, with no transport call. A child must now also be named in the grant's `children` list. |
| W04-R02 | critical | resolved | No regression. Revoking ws-team stops the owner. A ws-other principal at the same epoch number gets STALE. |
| W04-R03 | high | resolved | No regression. Arming and running need grants and a connection, and rollback blocks both. |
| W04-R04 | high | **unresolved** | The old trim case is fixed, but `hideAssignments` has a new quadratic case. See above. |
| W04-R05 | low | resolved | Escaped quotes, `Token`, multi-word values, an empty URL user, `@` in a URL password and `pwd=` are all hidden. Remaining precision issues are recorded as W04-R18. |
| W04-R06 | medium | resolved | No regression. Forged, copied and foreign connections are denied. |
| W04-R07 | medium | resolved | 18 cases now. The timing case misses the W04-R04 input, and no case arms one slot under two distinct zones. |
| W04-R08 | low | resolved | Four children are active, and the fifth is denied. |
| W04-R09 | low | resolved | No regression in fold and gap handling. |
| W04-R10 | low | deferred as documented | Re-checked with fresh connections. Late, rewound and checkpoint-restart requests are EXPIRED. A restart without a checkpoint still returns ok, as W04.md states. |
| W04-R11 | low | resolved | No regression for malformed input. |
| W04-R12 | low | accepted as documented | `red.txt` is unchanged. Other evidence, including the new `parity-W01.txt` and `parity-W02.txt`, matches fresh runs. |
| W04-R13 | high | partially resolved, now medium | Aliases are fixed. Distinct canonical zones with the same instant still arm and run the slot again. |
| W04-R14 | medium | resolved | An occurrence records its arm scope. The scope-unrelated run grant no longer executes it. |
| W04-R15 | low | resolved | Unlisted principals, including principal-beta and child-7, are denied, and so is the parent itself. |
| W04-R16 | low | resolved | `client` is frozen and has only the seven request methods. A connection is denied after 15 idle minutes on the gate clock, after `closeConnection` and after a clock jump. |

## New findings

| ID | Severity | File | Finding |
|---|---|---|---|
| W04-R17 | low | `packages/policy/index.ts` | `client` and `closeConnection` are attached with `Object.assign`, so they are missing from the return type of `createPolicy`. A strict TypeScript consumer gets TS2339 and TS2551. The repository type check passes only because the tests are `.mjs`. |
| W04-R18 | low | `packages/policy/keyring.ts` | Redaction precision. The word after `token`, `basic` or `bearer` is hidden in ordinary prose. For example, "the token budget and the basic plan" becomes "the token [hidden] and the basic [hidden]". "secret: the meeting moved…" hides the rest of the line. This fails safe. Two narrow misses remain: a value on the line after `password=`, and a full-width colon after `password`. |

## Provenance

All three donor blobs match their pins. There are no shared runs of 40 characters in any W04 file. The only 24-character overlap is the generic `request.capability, request.` in `grants.ts`, as before. `canonicalZone()` is a short Intl wrapper with no donor unit. `vendor/` has no tracked files, and `rights.json` is unchanged, with C19, C23 and C26 "not admitted". No unadmitted donor source was copied.

## Commands

| Command | Result |
|---|---|
| `node tools/intake/index.ts check --offline` | pass, 4 packages |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | pass |
| `node node_modules/typescript/bin/tsc --noEmit`, `pnpm exec tsc --noEmit` | pass |
| `node --test acceptance/W04.test.mjs` | 18/18 |
| `node --test "acceptance/*.test.mjs"` | 74/74 |
| `node tools/intake/parity.ts --order W04 --offline` (strict), and W01, W02, W03 | pass |
| Parity for W04 with the OC checkout missing | exit 1 |
| `python -I docs/zebot/execution/check-recovery.py` | pass, 1080 cases |
| `node packages/contracts/codegen.ts --check` | no drift |
| Reviewer probes in `%TEMP%/w04-review-probes` (`probe2.mjs`, `probe4.mjs`, `isolate.mjs`, `traces2.mjs`, `overlap.mjs`) | no regressions; W04-R04, W04-R13 and W04-R18 reproduced; observer traces reproduced exactly |
| `tsc --strict` on a probe file outside the repository that uses `createPolicy(...).client` | exit 2 (W04-R17) |

No implementation, test, fixture or evidence file was changed. Nothing was committed or pushed.
