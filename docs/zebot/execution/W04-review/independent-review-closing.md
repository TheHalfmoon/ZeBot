# W04 closing independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W04, identity and capability checks
Base: `90df0c350a8bed4de1c7c87696db65041fd0ed1a` on `codex/zebot-engineering`, with W04 uncommitted
Date: 2026-12-21
Follows: [independent-review-confirmation.md](independent-review-confirmation.md)

## Decision: pass

No critical, high or medium finding is open. All verification commands pass: W04 18/18, full suite 74/74, strict parity for W01 to W04, and the type check. Every earlier probe gives the same result as in the confirmation review, observer traces reproduce exactly, and provenance is clean.

- **W04-R20 is resolved.** The JSON check is now made per line. A brace on another line no longer cuts `password=correct horse, battery staple` at the comma.
- **W04-R19 is partially resolved and stays open at low severity.** These Authorization forms are now hidden: spaced JSON, `Authorization:Basic`, `Authorization=Basic`, `Proxy-Authorization`, single-quoted schemes and YAML. Compact JSON still leaks the credential. Examples are `{"Authorization":"Basic dXNlcjpwYXNzd29yZA=="}`, which is exactly what `JSON.stringify` produces, and `headers={'Authorization':'Basic …'}`. The no-space word is `{"Authorization":"Basic`, and a quote sits between the colon and the scheme. Neither expression in `hideWords` allows that quote.
- **Redaction stays linear.** On every 1 MiB crafted input, `hideSecrets` takes at most 354 ms. That includes new inputs aimed at the authorization expressions and at many short structured lines. Halving the leading-spaces input halves the time.

## Status of earlier findings

| ID | Was | Now | Basis |
|---|---|---|---|
| W04-R01 | critical | resolved | No regression |
| W04-R02 | critical | resolved | No regression |
| W04-R03 | high | resolved | No regression |
| W04-R04 | high | resolved | At most 354 ms on all crafted 1 MiB inputs. `authorization-timing.json` predates the per-line change, but reviewer measurements match it in scale. |
| W04-R05 | low | resolved | No regression |
| W04-R06 | medium | resolved | No regression |
| W04-R07 | medium | resolved | The new Authorization and per-line cases are covered. The compact JSON form is not. |
| W04-R08 | low | resolved | No regression |
| W04-R09 | low | resolved | No regression |
| W04-R10 | low | deferred as documented | A restart without a checkpoint still returns ok, as assigned to W05 and W46. |
| W04-R11 | low | resolved | No regression |
| W04-R12 | low | accepted as documented | Transcripts were regenerated and match fresh runs. Observer traces reproduce. |
| W04-R13 | medium | resolved | No regression. Six zones give CONFLICT, fold 1 is refused, and a missed slot stays consumed. |
| W04-R14 | medium | resolved | No regression |
| W04-R15 | low | resolved | No regression |
| W04-R16 | low | resolved | No regression |
| W04-R17 | low | resolved | No regression. The external strict probe compiles. |
| W04-R18 | low | resolved | No regression. A new fail-safe side effect is accepted: "The authorization token expired yesterday." hides "expired". |
| W04-R19 | low | **partially resolved** | Compact JSON and Python dictionary headers still leak Basic and Token values. |
| W04-R20 | low | resolved | Per-line check. A brace on the same line still stops values at `,` or `;`, which matches the final-round behaviour. |

## Open finding

| ID | Severity | File | Finding |
|---|---|---|---|
| W04-R19 | low | `packages/policy/keyring.ts` (`hideWords`) | `{"Authorization":"Basic dXNlcjpwYXNzd29yZA=="}` and `{"headers":{"Authorization":"Token …"}}` are returned unchanged. Allow an optional quote before the scheme in the `attached` expression, and add the `JSON.stringify` form to PB23. W04.md's statement that Authorization forms are recognized with quotes and separators does not yet hold for this form. The reply-field allowlist is still the primary control. |

## Provenance

All three donor blobs match their pins. There are no shared runs of 40 characters, and the only 24-character overlap is the generic `request.capability, request.` in `grants.ts`. `vendor/` has no tracked files, and `rights.json` is unchanged, with C19, C23 and C26 "not admitted". No unadmitted donor source was copied.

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
| Reviewer probes in `%TEMP%/w04-review-probes` (`probe6.mjs`, `probe5.mjs`, `probe2.mjs`, `probe4.mjs`, `r11b.mjs`, `traces2.mjs`, `overlap.mjs`) | no regressions; linear redaction; W04-R20 resolved; W04-R19 compact JSON leak reproduced |
| `tsc --strict` on a probe file outside the repository that uses `createPolicy(...).client` | exit 0 |

No implementation, test, fixture or evidence file was changed. Nothing was committed or pushed.
