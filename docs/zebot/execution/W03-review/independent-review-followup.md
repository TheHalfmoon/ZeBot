# W03 follow-up independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session

Order: W03 · Versioned contracts. Branch `codex/zebot-engineering`, base `fa63aeff905cc8471463f5ec481f7548ffe15f08`, uncommitted changes.

## Decision: pass

The critical finding from the first review (W03-R01, close copying from Orcel `canonical.rs`) is resolved. The ten noncritical findings W03-R02 to W03-R11 are also resolved. All verification commands pass. The TypeScript, Rust and Go decoders agree on all 209 adversarial cases. No regression and no new critical issue was found. Three low-severity findings remain (W03-R12 to W03-R14).

The first report (`independent-review.json` and `independent-review.md`) is unchanged.

## First-review findings

| Finding | Status | How I verified it |
|---|---|---|
| W03-R01 (critical): Rust canonical writer and two TypeScript messages copied from Orcel `canonical.rs` | Resolved | The Rust and Go writers are rewritten with different structure and names, and the TypeScript messages are new. My overlap recheck found no shared run of 40 or more characters from `canonical.rs` in `lib.rs`, `codec.go` or `wire.ts`. The only remaining run is a generic 46-character digit-check idiom from `lossless_u64.rs`. All donor blobs match their pins. |
| W03-R02: status-only Inspect accepted any projection | Resolved | Projection is now an enum. Status-only Inspect with `status` is admitted; `events` and `snapshot` are DENIED in all three languages. Projections such as `Status`, `status ` and `""` are INVALID. |
| W03-R03: Verify accepted a null revision | Resolved | Verify is no longer a read. A null revision is INVALID, a stale revision is STALE, and the exact revision is admitted. |
| W03-R04: Rust and Go limits and window kinds were hard-coded | Resolved | Limits are substituted from the schema, and `windowKinds` is read from it. Changing `maxNesting` to 16 in a temporary copy made `--check` report drift in five generated files; regeneration set the Rust and Go constants to 16. |
| W03-R05: admission access was fail-open, and TypeScript accepted a truthy `readPermission` | Resolved | A missing, null, misspelled or uppercase access value is DENIED. `readPermission` values `"true"`, `1` or a missing value are DENIED in all three languages. |
| W03-R06: strict parity did not require W03 donors | Resolved | Removing `ZEBOT_SOURCE_OC`, `ZEBOT_SOURCE_R074` or `ZEBOT_SOURCE_ZB` from my session makes parity exit 1 with "missing donor". |
| W03-R07: provenance wording and unchanged files | Resolved | The W03.md table matches the strategies in the copy-first matrix (extract, interface, SDK, SDK) and the C15 disposition. The unchanged `package.json`, `pnpm-lock.yaml` and `rights.json` are explained. |
| W03-R08: evidence gaps | Resolved, with W03-R14 left over | W03.md now explains P2 and records decode timing. The 15 evidence files in `evidence/W03` are byte-identical to the committed copies. That directory was already ignored by `.gitignore` before W03. The red baseline is explained. The observer question remains as W03-R14. |
| W03-R09: `vectors.json` was outside the drift check | Resolved | `--check` rebuilds the vectors. A tampered `vectors.json`, or a changed fixture that was not rebuilt, is reported as drift. |
| W03-R10: version bounds | Resolved | Only `supportedVersions` (1.0) is accepted. Commands and replies stamped 1.1 are UNSUPPORTED, negotiation over 1.1 alone is UNSUPPORTED, 1.0 plus 1.1 selects 1.0, and fractional minors are INVALID. |
| W03-R11: monotone null revisions and required hello lists | Resolved | Stop, Revoke and TakeOver with a null revision are INVALID; with a stale revision they are admitted. A hello without feature lists decodes and negotiates status-only access. A null feature list is INVALID. |

## Remaining noncritical findings

- **W03-R12 (low), `packages/contracts/build-vectors.mjs`:** boundary vectors use literal limits instead of the schema:
  - nesting 32 and 33 at lines 53–54;
  - list 500 and 501 at lines 55–56;
  - Inspect limit 501 at line 65.

  After changing `maxNesting` to 16 and regenerating, `--check` passed, but `go test` failed on "nesting 32". The gap fails closed, but a limit change also needs a manual vector edit.
- **W03-R13 (low), `rollback.txt`:** while only 1.0 is supported, `rollbackVersion` cannot succeed in the shipped configuration, so the rehearsal records only the refusal. The success path is covered only by the synthetic 1.1-to-1.0 call in `acceptance/W03.test.mjs`, lines 209–213. This is consistent with the contract and W03.md says so. A real rehearsal is needed when a second version ships.
- **W03-R14 (low), `W03.md`:** AW03 asks for an independent fixture observer, and W03.md states that there is none. The three decoders come from one generator and one schema. Recording how the shared vectors satisfy the observer requirement, or adding a small observer that does not depend on codegen, would close this.

Commands and replies stamped with an unlisted minor of major 1 are now rejected. That is stricter than the contract's "unknown major" wording, but it matches version pinning, so I do not count it as a finding.

## Commands

| Command | Result |
|---|---|
| `node tools/intake/index.ts check --offline` | pass |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | pass, pnpm 12.14.0 |
| `tsc --noEmit` | pass |
| `node --test acceptance/W03.test.mjs` | 13/13 |
| `node --test "acceptance/*.test.mjs"` | 56/56 (PATH deduplicated in the reviewer session only) |
| `go -C native/binding test -mod=readonly -count=1 ./...` | pass, Go 1.27.4 |
| `cargo test --locked --offline --manifest-path native/codec/Cargo.toml` | 2/2, Rust 1.97.1 |
| `node packages/contracts/codegen.ts --check` | no drift, including vectors |
| `node tools/intake/parity.ts --order W03 --offline` | C15, C24, C58, C59 and AD matched |
| Parity with one W03 source variable removed (session only) | exit 1, "missing donor" |
| Vector and fixture tamper tests in a temporary copy | drift reported, exit 1 |
| Schema `maxNesting` test in a temporary copy | drift reported; regeneration updates Rust and Go; see W03-R12 |
| Differential harness, 209 cases, TypeScript, Rust and Go | 0 differences |
| Ledger, event, rollback and immutability probes | all behave as the contract requires |
| Donor overlap recheck | 0 runs of 40 or more characters from `canonical.rs` |
| Provenance and evidence-copy comparison | match |

The temporary harnesses and copies are outside the repository. I did not modify implementation files, commit or push. SHA-256 hashes of the reviewed files are in `independent-review-followup.json`.
