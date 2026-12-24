# W04 recheck independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W04, identity and capability checks
Base: `90df0c350a8bed4de1c7c87696db65041fd0ed1a` on `codex/zebot-engineering`, with W04 uncommitted
Date: 2026-12-21
Follows: [independent-review-closing.md](independent-review-closing.md)

## Decision: pass

No finding is open. W04-R10 is deferred to W05 and W46, and W04-R12 is accepted, both as documented. All verification commands pass: W04 18/18, full suite 74/74, strict parity for W01 to W04, and the type check. Every earlier probe gives the same result, observer traces reproduce exactly, and provenance is clean.

- **W04-R19 is resolved.** The `attached` expression now allows an optional quote before the scheme. These forms are hidden:
  - `{"Authorization":"Basic …"}` and `{"headers":{"Authorization":"Token …"}}`.
  - Compact Bearer values.
  - `JSON.stringify` output, both compact and pretty-printed, including `Proxy-Authorization` and lower-case `authorization`.
  - Python dictionaries, with or without a space after the colon.

  PB23 covers the compact JSON and Python dictionary forms.
- **Redaction stays linear.** The expression is anchored at both ends. New 1 MiB inputs aimed at it take at most 139 ms, and every earlier crafted input takes at most 345 ms. The regenerated `authorization-timing.json` matches reviewer measurements in scale.

## Status of findings

| ID | Was | Now | Basis |
|---|---|---|---|
| W04-R01 | critical | resolved | No regression |
| W04-R02 | critical | resolved | No regression |
| W04-R03 | high | resolved | No regression |
| W04-R04 | high | resolved | At most 345 ms on every crafted 1 MiB input |
| W04-R05 | low | resolved | No regression |
| W04-R06 | medium | resolved | No regression |
| W04-R07 | medium | resolved | Compact JSON and Python dictionary cases added |
| W04-R08 | low | resolved | No regression |
| W04-R09 | low | resolved | No regression |
| W04-R10 | low | deferred as documented | A restart without a checkpoint still returns ok, as assigned to W05 and W46. |
| W04-R11 | low | resolved | No regression |
| W04-R12 | low | accepted as documented | Evidence was regenerated after the change and matches fresh runs. |
| W04-R13 | medium | resolved | No regression |
| W04-R14 | medium | resolved | No regression |
| W04-R15 | low | resolved | No regression |
| W04-R16 | low | resolved | No regression |
| W04-R17 | low | resolved | No regression |
| W04-R18 | low | resolved | No regression. Fail-safe over-hiding is accepted. |
| W04-R19 | low | resolved | Compact JSON, `JSON.stringify` and Python dictionary forms are hidden. |
| W04-R20 | low | resolved | No regression |

## New findings

None.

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
| Reviewer probes in `%TEMP%/w04-review-probes` (`probe7.mjs`, `probe6.mjs`, `probe5.mjs`, `probe2.mjs`, `probe4.mjs`, `r11b.mjs`, `traces2.mjs`, `overlap.mjs`) | no regressions; W04-R19 resolved; linear redaction; observer traces reproduced exactly |
| `tsc --strict` on a probe file outside the repository that uses `createPolicy(...).client` | exit 0 |

No implementation, test, fixture or evidence file was changed. Nothing was committed or pushed.
