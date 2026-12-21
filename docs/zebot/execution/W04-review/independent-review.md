# W04 independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W04, identity and capability checks
Base: `90df0c350a8bed4de1c7c87696db65041fd0ed1a` on `codex/zebot-engineering`, with W04 uncommitted
Date: 2026-12-21

## Decision: fail

All seven verification commands pass, and the cases the acceptance file tests do hold. Reviewer probes found two critical authorization defects that the tests do not cover:

1. **W04-R01, self-delegation escalation (critical).** A principal that holds only a `delegation/reserve` grant can delegate to itself and gain `effect/dispatch` authority it was never granted. `GrantBook.reserve` checks the scope and the native ceiling. It does not check that the parent holds the delegated capability, and it does not refuse a child ID equal to the parent principal. In the probe, direct dispatch was denied. Then `delegate({child: 'principal-alpha', capability: 'effect', operation: 'dispatch'})` succeeded, and dispatch with the minted grant reached the transport. This breaks deny-by-default, PB23 "forbid lateral grant", product.md ("The parent grants a subset of its own envelope") and contracts.md ("Intersect ... delegation chain ... Denial anywhere wins"). W04.md's statement that a child receives a subset is not accurate for capabilities.
2. **W04-R02, occurrence authority not bound to a workspace (critical).** Occurrences have no workspace. `arm()` checks the epoch against the hard-coded `'ws-team'` or any workspace's current epoch, and `runOccurrence()` accepts any workspace's current epoch. In the probe, with a second workspace at epoch 7, `revokeEpoch('ws-team')` moved ws-team to 8. The old owner could still run the ws-team occurrence with epoch 7, and the observer recorded the transport call. The single-workspace control correctly returns STALE. This defeats PE13's "no prior owner can run it" for scheduled work.

## Other findings

| ID | Severity | File | Finding |
|---|---|---|---|
| W04-R03 | high | `packages/policy/index.ts` | `arm()` and `runOccurrence()` take no authenticated request and check no grant. After `rollback()` reports bridge access disabled, an occurrence still ran and called the transport, and a new arm was accepted. |
| W04-R04 | high | `packages/policy/keyring.ts` | `URL_CREDENTIALS` backtracks quadratically. `hideSecrets` took 61.8 s on 200,000 characters and about 6.5 s on 40,000 characters of `a.` or `a-`. Reply text is untrusted transport content, and frames can be up to 1 MiB. |
| W04-R05 | medium | `packages/policy/keyring.ts`, PB23 test | JSON-quoted keys (`"api_key": "..."`), Basic auth, JWTs and prose passwords pass through the `text` field unchanged. The field allowlist works; the test covers only `token=`. |
| W04-R06 | medium | `packages/policy/session.ts`, `index.ts` | `authenticatedPrincipal` and `channel` travel in the same caller-supplied request as untrusted fields. A stolen handle sent with the victim's principal and channel identifiers is accepted unless the bridge fills those fields from the verified connection. This boundary is not explicit in the API or W04.md. |
| W04-R07 | medium | `acceptance/W04.test.mjs` | The tests miss R01 to R05. AW04 accepts any of three denial codes for each case. PB23's parallel children are sequential microtasks. PE13's "recorded once" relies on the module's own count instead of asserting an observer count of 1. |
| W04-R08 | low | `packages/policy/grants.ts` | Budget is reserved for children that cannot use the grant, such as a sibling principal with a different subject. Child IDs are not checked against enrolled principals, and the four-concurrent limit is not enforced. |
| W04-R09 | low | `packages/policy/index.ts` | `arm()` trusts the caller's `dueAt` and `deadline` and does not resolve zone, local time and fold into an instant. |
| W04-R10 | low | `packages/policy/index.ts` | A restart without a checkpoint and with an earlier clock makes an expired grant valid again, and the checkpoint is unauthenticated. W04.md already assigns durable storage to W05 and W46. |
| W04-R11 | low | `packages/policy/index.ts` | A `null` request throws `TypeError` instead of returning INVALID. It still fails closed with no transport call. |
| W04-R12 | low | `W04-evidence/` | `red.txt` shows only module-not-found and post-dates the implementation files. Evidence is outside `evidence/W04/`. The remaining evidence matches fresh runs, and `observer-traces.json` was reproduced exactly. |

## What was verified

- **Check 1:** All of these return a denial with zero observer transport calls: a stolen handle from principal-beta, a sibling bot, a sibling account, the shared name "Specialist", a changed subject, workspace or bot revision, an unknown or sibling grant, an unknown capability, a stale epoch, a revoked epoch, an expired grant, an empty grant set, a locked profile and a locked application key.
- **Check 2:** Grants deny by default for the cases tested. Reservations never exceed the cap: four children of 30 against 100 give three reservations totaling 90, exactly 100 is accepted, the int64 maximum is refused, and the total survives restart. A sibling scope or a delegation capability is refused. This check is **not met** because of the capability escalation in W04-R01.
- **Check 3:** Denials and audit entries carry only codes. Replies drop `siblingPrivateFact` and `secretRef`. Snapshots omit `privateFact`. Redaction gaps and a slow regex are recorded in W04-R04 and W04-R05.
- **Check 4:** In-process and across a checkpoint restart, an occurrence is recorded once, a missed slot stays missed after clock rewind, and a prior epoch or owner key is refused. This check is **not met** across workspaces because of W04-R02.
- **Check 5:** Rollback revokes every session generation and denies retrieve, dispatch, message, delegate and keyReference, and this state survives a checkpoint restart. The scheduled path is not covered; see W04-R03.
- **Check 6:** All three donor blobs match their pins. There are no shared runs of 40 characters, and the only 24-character overlap is the generic `request.capability, request.operation`. The implementation is structurally independent: TypeScript, compared with Rust `PolicyEngine`, the Rust line scanner and the Go mutex `LeaseWindow`. `vendor/` is ignored and untracked, `rights.json` is unchanged with C19, C23 and C26 "not admitted", and W04.md's provenance table matches the matrix.
- **Check 7:** Evidence digests are recorded in the JSON. Parity for W01, W02 and W03 still passes, the full suite passes 67/67, and strict parity fails closed when the OC checkout is missing.

## Commands

| Command | Result |
|---|---|
| `node tools/intake/index.ts check --offline` | pass, 4 packages including `@zebot/policy` |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | pass |
| `node node_modules/typescript/bin/tsc --noEmit` and `pnpm exec tsc --noEmit` | pass |
| `node --test acceptance/W04.test.mjs` | 11/11 |
| `node --test "acceptance/*.test.mjs"` | 67/67 |
| `node tools/intake/parity.ts --order W04 --offline` (strict) | C19, C23, C26 and AD matched |
| Parity for W01, W02 and W03 (strict) | pass |
| Parity for W04 with the OC checkout missing | exit 1 |
| `python -I docs/zebot/execution/check-recovery.py` | pass |
| `node packages/contracts/codegen.ts --check` | no drift |
| Reviewer probes in `%TEMP%/w04-review-probes` | reproduced R01 to R06, R10 and R11; reproduced the evidence traces exactly |

The PATH was set to the pinned Node 26.12.1 and pnpm package directories and deduplicated to 2,565 characters. All strict-parity source variables were set. No implementation, test, fixture or evidence file was changed.

## Required to pass

Fix W04-R01 and W04-R02, and add acceptance cases for self-delegation, delegation of a capability the parent does not hold, and a multi-workspace epoch collision on an occurrence. W04-R03 and W04-R04 should be fixed in the same pass.
