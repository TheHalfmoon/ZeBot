# W03 independent review

Reviewer: Separate Cursor review subagent (Claude Opus), independent review session
Order: W03, Versioned contracts
Branch: `codex/zebot-engineering`, base `fa63aeff905cc8471463f5ec481f7548ffe15f08`, uncommitted changes
Date: 2026-12-21

## Decision: fail

The engineering is solid. All nine verification commands pass. The TypeScript, Rust and Go decoders agree on the 109 shared vectors and on 174 of 175 adversarial inputs written for this review. The one difference is in the internal admission context, not the wire format. Each AW03 condition holds at the decoder and admission layer, and rejection happens before any state change.

The order fails on provenance. The Rust canonical JSON writer is a close, partly verbatim derivative of Orcel `canonical.rs` (C24). C24 is recorded as "not admitted" in `tools/intake/rights.json` and as "no source shipment" in the copy matrix. `W03.md` states that no source text from those units was copied. This is the only critical finding, and it is small to fix.

## Unresolved critical findings

**W03-R01: C24 source text shipped despite the "no source shipment" restriction, and W03.md misstates provenance.**
Files: `packages/contracts/templates/codec.rs.txt`, which generates `native/codec/src/lib.rs`; `packages/contracts/templates/wire.ts.txt`, which generates `packages/contracts/wire.ts`; `docs/zebot/execution/W03.md`.

The review compared the generated files with Orcel `crates/orcel-contracts/src/canonical.rs` at `de38c940`. The donor blob `d3f7df48` matches its pin. The two share about 892 characters across 10 verbatim runs, covering `write_value` and `write_string`:

- the same function names and signatures;
- the same match arms in the same order;
- the same `encode_utf16` key sort;
- the same `\u{:04x}` control escape;
- the same comma-joining loops.

`wire.ts` also repeats the donor's error strings "canonical JSON refuses non-integer numbers" and "canonical JSON refuses integers beyond 2^53 - 1". No source header, license, NOTICE or modification log is retained.

Remedy: either rewrite the canonical writer clean-room in the templates and regenerate, or obtain and record admission for this C24 text with attribution. In either case, correct the provenance paragraph in `W03.md`. No copying was found from C15, the other C24 files (`lib.rs`, `lossless_u64.rs`), C58 (`client.ts`, `versionNegotiation.ts`) or C59 (`server.ts`).

## Noncritical findings

| ID | Severity | Area |
|---|---|---|
| W03-R02 | medium | Status-only access allows any Inspect projection |
| W03-R03 | medium | Verify is treated as a read and admits a null revision |
| W03-R04 | medium | Native limits are not derived from the schema |
| W03-R05 | low | Admission context fails open |
| W03-R06 | low | Strict parity does not require OC or R074 sources for W03 |
| W03-R07 | low | Smaller provenance and scope inaccuracies |
| W03-R08 | low | Evidence is incomplete against the work order |
| W03-R09 | low | `vectors.json` is outside the drift check |
| W03-R10 | low | Negotiation is not bounded by `supportedVersions` |
| W03-R11 | low | Monotone kinds admit a null revision, and older-shaped hellos are rejected |

- **W03-R02.** Status-only access is enforced by command kind only. A status-only session can admit Inspect with `projection: "events"`, `afterSeq: "0"` and `limit: "500"`; this was reproduced. contracts.md defines the Inspect reply as "events plus next cursor or filtered snapshot". The rule that an old client reads status only therefore depends on a future owner interpreting a free-text projection field. Consider an enumerated projection, with only the status projection allowed in status-only sessions.
- **W03-R03.** Verify is in `readKinds`, so it admits a null `expectedRev` even though it carries result fields. contracts.md places those fields on "the submitting side of Receipt or Verify" and says other mutations require an exact revision. Receipt, which carries the same fields, does require an exact revision. Confirm the intent, or move Verify to the exact-revision path.
- **W03-R04.** The frame, nesting, list, safe-integer and signed-64 limits, and the list of window-bearing kinds, are hard-coded in the Rust and Go templates. TypeScript reads them from the schema. In a temporary copy, changing `maxNesting` to 16 and regenerating made TypeScript reject depth 20, while Rust and Go kept 32 and `codegen.ts --check` still reported no drift. Hand edits to generated files are detected (verified for `wire.ts`, `lib.rs` and `codec.go`).
- **W03-R05.** In all three languages, a missing or misspelled `context.access` grants full access, because only the exact string `status-only` restricts. TypeScript also accepts any truthy `readPermission`, such as the string `"true"`, while Rust and Go require boolean `true`. This was the only cross-language difference found.
- **W03-R06.** In `parity.ts`, `ZEBOT_REQUIRE_SOURCE=1` throws on a missing checkout only for W02 or keys ZB and AD. For W03, a missing OC or R074 checkout would appear under "unavailable" with exit code 0. The reviewed run matched every pin.
- **W03-R07.** `W03.md` calls C58 and C59 interfaces, but the matrix strategy is "SDK". C15 has strategy "extract", staging path `vendor/ZB/...`, and disposition "reviewed for W02 synthetic host only". W03 adapts its behaviour without extraction or a disposition update. The work order lists `package.json`, `pnpm-lock.yaml` and `rights.json` under modify; none changed, and only the lockfile is explained.
- **W03-R08.** The evidence includes no measured budget, and does not say that qualification.md P2 (a durability budget) does not apply. There are no redacted observer traces. The evidence path is `docs/zebot/execution/W03-evidence` rather than `evidence/W03/`. The red baseline shows only a module-not-found failure, not failing assertions.
- **W03-R09.** `vectors.json` regenerates byte-identically from `build-vectors.mjs`, but nothing enforces that.
- **W03-R10.** `schema.supportedVersions` lists only 1.0, yet negotiation and decoding accept any 1.x minor. Rolling back from the real current version 1.0 returns UNSUPPORTED, and the rehearsal uses synthetic 1.1 hellos. `negotiate` and `EventStream.apply` accept pre-parsed JavaScript objects without integer checks; for example, minor 0.5 was negotiated.
- **W03-R11.** Stop, Revoke and TakeOver admit a null `expectedRev`. contracts.md says they ignore a stale revision; it does not say the revision may be omitted. A hello that omits `optionalFeatures`, which is how an older client might look, is rejected as INVALID instead of being given status-only access.

## Answers to the review questions

1. **Acceptance conditions.** Each condition holds, and rejection comes before any state change. Duplicate keys are rejected at every depth, including keys that are equal after escape decoding and astral-character duplicates. Ambiguous IDs are rejected, including whitespace, separators, full-width and Arabic-Indic digits, zero-width characters, non-strings and 129-byte IDs. Stale revisions and epochs return STALE with `currentRev`. Unknown majors return UNSUPPORTED, including major 0 and huge majors, and this takes precedence over other errors. Lossy uint64 values are rejected, both as JSON numbers beyond 2^53−1 and as strings beyond 2^63−1. The old client gets `status-only` access and is limited to Inspect and ArmStatus, subject to W03-R02. `admit` left a deep-frozen owner state unchanged, and rejections return no partial value.
2. **Cross-language agreement.** The decoders agree on all 109 shared vectors and on 174 of 175 reviewer cases: grammar edge cases, invalid UTF-8 (overlong, CESU, above U+10FFFF, F5, truncated, BOM), surrogates, depth and list limits, the exact 1 MiB boundary, timestamps, digests, enums, replies, events, hellos, negotiation, admission ordering, command digests and canonical output. The only difference is W03-R05. Divergence could also appear if schema limits change (W03-R04).
3. **Strict parsing rules.** Duplicate keys, UTF-8, limits, identifiers and integers are complete for the wire. Text fields accept any string, including NUL, which contracts.md does not restrict.
4. **Revision, epoch, duplicate-receipt and status-only rules.** These match contracts.md except for W03-R02, W03-R03 and W03-R11. Ledger probes behaved as specified. Identical retries return the stored reply, even with reordered keys or a new traceId, after an epoch or revision change, or after expiry. Changed content, including `expiresAt` or `ext`, returns CONFLICT. Read permission and status-only access are rechecked first. The stored reply cannot be mutated by the caller.
5. **Generated drift.** The check detects edits to generated files, but native constants are not tied to the schema (W03-R04).
6. **COPY-FIRST provenance.** All pinned and cited blobs match, but the "no source text copied" claim fails (W03-R01). Smaller inaccuracies are listed in W03-R07.
7. **Intake protections.** These still work. On a temporary repository copy, adding a dependency to `packages/contracts/package.json` failed with "manifest digest mismatch", and adding `packages/extra/package.json` failed with "workspace manifest set changed".

## Commands and results

The PATH was deduplicated to 2,505 characters in the reviewer shell session only. Node 26.12.1, pnpm 12.14.0, Go 1.27.4 and Rust 1.97.1 were used, with all `ZEBOT_SOURCE_*` and `ZEBOT_FILES_*` variables set and `ZEBOT_REQUIRE_SOURCE=1`.

| Command | Result |
|---|---|
| `node tools/intake/index.ts check --offline` | pass |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` | pass, lockfile up to date |
| `node node_modules/typescript/bin/tsc --noEmit` | pass |
| `node --test acceptance/W03.test.mjs` | 13/13 pass |
| `node --test "acceptance/*.test.mjs"` | 56/56 pass |
| `go -C native/binding test -mod=readonly ./...` | pass, also with `-count=1` |
| `cargo test --locked --offline --manifest-path native/codec/Cargo.toml` | 2/2 pass |
| `node packages/contracts/codegen.ts --check` | no drift, 9 files |
| `node tools/intake/parity.ts --order W03 --offline` | C15, C24, C58, C59 and AD matched |
| Regenerate `vectors.json` in a temporary copy | byte-identical, 109 vectors |
| Codegen tamper and schema-limit tests in a temporary copy | tamper detected; schema-limit split not detected (W03-R04) |
| Differential harness, 175 cases, TypeScript, Rust and Go | 174/175 identical (W03-R05) |
| TypeScript ledger, event stream, rollback and immutability probes | as specified |
| Status-only Inspect with an events projection | admitted (W03-R02) |
| Donor blob and text-overlap check | blobs match; C24 `canonical.rs` overlap (W03-R01) |
| Intake tamper test on a temporary repository copy | both tampering cases rejected |

All adversarial scripts ran from temporary directories outside the repository. No implementation file was modified. File digests are listed in `independent-review.json`.
