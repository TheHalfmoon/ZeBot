# W04 confirmation independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W04, identity and capability checks
Base: `90df0c350a8bed4de1c7c87696db65041fd0ed1a` on `codex/zebot-engineering`, with W04 uncommitted
Date: 2026-12-21
Follows: [independent-review-final.md](independent-review-final.md)

## Decision: pass

No critical, high or medium finding is open. Both remaining high findings from the final review are resolved:

- **W04-R04, redaction time:** the JSON check is now computed once per text. The 1 MiB assignment inputs that took 3 to 34 s now take 24 to 192 ms, and halving the input halves the time. Probes of every new code path take at most 123 ms. The timing test and `authorization-timing.json` include the crafted inputs, and the linear-time sentence in W04.md is now accurate.
- **W04-R13, duplicate slots:** the slot key is workspace, schedule and local time. Arming schedule-1 at 01:30 under `US/Eastern`, `EST5EDT`, `America/Toronto`, `America/Nassau`, `America/Chicago` or `UTC` returns CONFLICT. Fold 1 is refused, so a repeated local time resolves once at its first instant, as contracts.md requires. A missed slot cannot be armed again, even under another zone after a restart.

W04-R17 and W04-R18 are also resolved. All verification commands pass: W04 18/18, full suite 74/74, strict parity for W01 to W04, and the type check, which now includes `packages/policy/types-check.ts`. Earlier fixes show no regression, observer traces reproduce exactly, and provenance is clean.

The redaction changes introduced two new **low** leaks, W04-R19 and W04-R20, described below.

## Status of earlier findings

| ID | Was | Now | Basis |
|---|---|---|---|
| W04-R01 | critical | resolved | No regression. Delegation to self, of an unheld capability, to an unlisted sibling and across workspaces is denied. The child grant expires with its source grant. |
| W04-R02 | critical | resolved | No regression. A revoked owner cannot run, and an epoch collision across workspaces gives STALE. |
| W04-R03 | high | resolved | No regression. Rollback blocks scheduled work and new connections. |
| W04-R04 | high | resolved | Linear: at most 192 ms on every 1 MiB crafted input. The input that took 30 to 34 s now takes 24 to 28 ms. |
| W04-R05 | low | resolved | No regression across all earlier samples. |
| W04-R06 | medium | resolved | No regression. Forged, copied and foreign connections are denied. |
| W04-R07 | medium | resolved | The timing test includes the crafted inputs, and the slot test covers distinct equivalent zones. |
| W04-R08 | low | resolved | The four-active limit holds. |
| W04-R09 | low | resolved | Gap times and a mismatched `dueAt` are still refused. Fold handling follows W04-R13. |
| W04-R10 | low | deferred as documented | A restart without a checkpoint still returns ok. W04.md assigns this to W05 and W46. |
| W04-R11 | low | resolved | A null child gives INVALID, and a null or string owner gives STALE, with no transport call. |
| W04-R12 | low | accepted as documented | `red.txt` is unchanged, and the other evidence matches fresh runs. |
| W04-R13 | medium | resolved | CONFLICT under six zones, fold 1 refused, and a missed slot stays consumed. America/Chicago 00:30 also lands on 05:30Z but is a different civil time. It runs separately, which is the documented design because the input has no ordinal. |
| W04-R14 | medium | resolved | No regression. A run grant for an unrelated scope does not execute. |
| W04-R15 | low | resolved | No regression. Unlisted principals are denied. |
| W04-R16 | low | resolved | No regression. `client` is frozen with seven methods, and connections expire after 15 idle minutes or on close. |
| W04-R17 | low | resolved | The gate type includes `client` and `closeConnection`. `types-check.ts` runs in tsc, and the external strict probe now compiles. |
| W04-R18 | low | resolved | Prose about "token" and "basic" is unchanged. Values on the next line and after a full-width colon are hidden. "Bearer" still hides the next word by design, which fails safe. |

## New findings

| ID | Severity | File | Finding |
|---|---|---|---|
| W04-R19 | low | `packages/policy/keyring.ts` (`hideWords`) | Regression from the W04-R18 fix. Basic and Token values are hidden only when the previous whitespace-separated word is exactly `Authorization:`, optionally quoted. These leak the credential: `{"Authorization": "Basic dXNlcjpwYXNzd29yZA=="}`, `{"headers": {"Authorization": "Token …"}}`, `Authorization:Basic …`, `Authorization=Basic …` and `Proxy-Authorization: Basic …`. The final-round code hid the JSON forms. W04.md says these values are hidden after Authorization. |
| W04-R20 | low | `packages/policy/keyring.ts` (`hideSecrets`, `hideAssignments`) | Side effect of the W04-R04 fix. The JSON check now covers the whole text, so one brace anywhere cuts unquoted values at `,` or `;` on every line. `Config is {see below}\npassword=correct horse, battery staple` gives `password=[hidden], battery staple`. Compute the flag per line, still in linear time. |

The reply-field allowlist is still the primary control for both findings.

## Provenance

All three donor blobs match their pins. There are no shared runs of 40 characters in any W04 file, including the new `types-check.ts`. The only 24-character overlap is the generic `request.capability, request.` in `grants.ts`, as before. `vendor/` has no tracked files, and `rights.json` is unchanged, with C19, C23 and C26 "not admitted". No unadmitted donor source was copied.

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
| Reviewer probes in `%TEMP%/w04-review-probes` (`probe5.mjs`, `probe2.mjs`, `probe4.mjs`, `r11b.mjs`, `traces2.mjs`, `overlap.mjs`) | no regressions; W04-R04, R13, R17 and R18 confirmed resolved; W04-R19 and W04-R20 reproduced; observer traces reproduced exactly |
| `tsc --strict` on a probe file outside the repository that uses `createPolicy(...).client` | exit 0 |

No implementation, test, fixture or evidence file was changed. Nothing was committed or pushed.
