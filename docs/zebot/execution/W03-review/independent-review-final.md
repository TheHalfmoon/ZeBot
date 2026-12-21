# W03 final independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session

Order: W03 · Versioned contracts. Branch `codex/zebot-engineering`, base `fa63aeff905cc8471463f5ec481f7548ffe15f08`, uncommitted changes.

## Decision: pass

W03-R12 is resolved. The boundary vectors for nesting, lists, the Inspect limit, the hello frame and the frame header now come from `v1.schema.json`. The acceptance test reads the exported limits. `codegen --check` rebuilds the vectors with the schema present, so a limit change is reported as vector drift. All verification commands pass. There are no unresolved critical findings. Two low findings carry over unchanged from the follow-up review (W03-R13 and W03-R14), and the new frame-limit check found one more low finding (W03-R15).

The earlier reports (`independent-review.*` and `independent-review-followup.*`) are unchanged.

## What changed since the follow-up review

Only four files changed: `acceptance/W03.test.mjs`, `packages/contracts/build-vectors.mjs`, `packages/contracts/codegen.ts` and `packages/contracts/vectors.json`. The generated decoders, the schema, the fixtures, `W03.md` and the evidence are byte-identical to the follow-up state.

- `build-vectors.mjs` reads `limits` and `commands.Inspect.limit.max` from the schema. The oversized frame header is now written from `limits.maxFrame + 1`, which produces the same bytes as before (`0x00100001`).
- `codegen.ts` copies `v1.schema.json` into the scratch directory it uses during `--check`.
- `vectors.json` still has 123 cases with identical content. The only change is that `hello frame above 1 MiB` became `hello frame above 1048576` and moved from index 84 to 77. This matches the claim.
- `acceptance/W03.test.mjs` uses `contracts.MAX_NESTING`, `MAX_LIST` and `MAX_FRAME` for its boundaries. Its test names are identical to the recorded evidence.

## Schema limit tests (temporary copies)

- **`maxNesting` 16 and `maxList` 200:** before regeneration, `--check` reported drift in five generated files and in `vectors.json`. After regenerating the code and vectors, the vectors were nesting 16/17 and list 200/201. `--check` then passed, as did Go, Rust and the W03 acceptance test (13/13). This closes W03-R12.
- **`maxList` 100:** the native suites failed only because each one parses the 123-case `vectors.json` with its own list limit. This is an artifact of the chosen value.
- **`limits.maxFrame` 524288 and Inspect `limit.max` 300:** the Inspect and frame-header vectors followed the schema. The `hello frame above 524288` vector failed in all three languages, because the hello decoders enforce the separate literal `hello.maxFrame.max` (1048576). After I also set `hello.maxFrame.max`, the fixture hellos, which declare `maxFrame: 1048576`, became invalid. Every mismatch fails loudly (W03-R15).

## Remaining noncritical findings

- **W03-R13 (low), `rollback.txt`, unchanged:** only 1.0 is supported, so rollback cannot succeed in the shipped configuration and the rehearsal records only the refusal. The success path is covered only by the synthetic 1.1-to-1.0 call in the acceptance test.
- **W03-R14 (low), `W03.md`, unchanged:** AW03 asks for an independent fixture observer. W03.md says there is none, and the three decoders come from one generator and one schema.
- **W03-R15 (low), `v1.schema.json`:** the frame limit lives in three places: `limits.maxFrame`, the literal `hello.maxFrame.max` and the fixture hellos. Changing one without the others fails all three test suites. Derive `hello.maxFrame.max` from `limits.maxFrame`, or assert that they are equal.

## Commands

| Command | Result |
|---|---|
| `node tools/intake/index.ts check --offline` | pass |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | pass, pnpm 12.14.0 |
| `tsc --noEmit` | pass |
| `node packages/contracts/codegen.ts --check` | no drift, including vectors |
| `node --test acceptance/W03.test.mjs` | 13/13 |
| `node --test "acceptance/*.test.mjs"` | 56/56 (PATH deduplicated in the reviewer session only) |
| `go -C native/binding test -mod=readonly -count=1 ./...` | pass, Go 1.27.4 |
| `cargo test --locked --offline --manifest-path native/codec/Cargo.toml` | 2/2, Rust 1.97.1 |
| `node tools/intake/parity.ts --order W03 --offline` | C15, C24, C58, C59 and AD matched |
| `build-vectors.mjs` in an unmodified temporary copy | 123 vectors, byte-identical |
| Nesting and list limit test in a temporary copy | drift reported, then all suites pass after regeneration |
| Frame and Inspect limit test in a temporary copy | Inspect and frame header follow the schema; hello frame fails loudly (W03-R15) |
| Differential harness, 209 cases, TypeScript, Rust and Go | 0 differences |
| Ledger, event, rollback and immutability probes | unchanged, correct |

The temporary harnesses and copies are outside the repository. I did not modify implementation files, commit or push. SHA-256 hashes of the reviewed files are in `independent-review-final.json`.
