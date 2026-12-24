# W03 independent review request

Review the uncommitted W03 implementation in this repository on branch `codex/zebot-engineering`, based on `fa63aeff905cc8471463f5ec481f7548ffe15f08`.

The reviewer must be separate from the implementation session. Record the reviewer identity exactly as observed. Do not change implementation files during review. Write findings to `docs/zebot/execution/W03-review/`.

## Requirements

The order is W03 in `docs/zebot/master-plan-v2/WORK-ORDERS.json`. The acceptance test is AW03 in `docs/zebot/master-plan-v2/ACCEPTANCE-TESTS.json`. The wire rules are in `docs/zebot/master-plan-v2/contracts.md`.

Acceptance: reject duplicate JSON keys, ambiguous IDs, stale revisions, incompatible majors and lossy uint64. An old client with no optional features reads status only. No coercion or partial update.

## Files

- `packages/contracts/`: schema, generator, templates, generated TypeScript decoder, vectors, package manifest
- `native/codec/`, `native/binding/`: generated Rust and Go decoders and vector tests
- `acceptance/W03.test.mjs`, `fixtures/W03.json`
- `tools/intake/profile.json`, `tools/intake/parity.ts`, `.gitignore`
- `docs/zebot/execution/W03.md`, `docs/zebot/execution/W03-evidence/`

## Questions

1. Does each acceptance condition hold, including rejection before any state change?
2. Do the TypeScript, Rust and Go decoders agree on the shared vectors, and are there inputs where they could differ?
3. Are strict parsing rules complete for duplicate keys, UTF-8, limits, identifiers and integers?
4. Do revision, epoch, duplicate receipt and status-only rules match contracts.md?
5. Does generated output stay tied to the schema, and does the drift check detect edits?
6. Is COPY-FIRST provenance accurate, including the restrictions on source shipment?
7. Do intake checks still reject unexpected manifests and dependencies?

## Verification commands

Use Node 26.12.1, pnpm 12.14.0, Go 1.27.4 and Rust 1.97.1.

```
node tools/intake/index.ts check --offline
pnpm install --offline --frozen-lockfile --ignore-scripts
node node_modules/typescript/bin/tsc --noEmit
node --test acceptance/W03.test.mjs
node --test "acceptance/*.test.mjs"
go -C native/binding test -mod=readonly ./...
cargo test --locked --offline --manifest-path native/codec/Cargo.toml
node packages/contracts/codegen.ts --check
node tools/intake/parity.ts --order W03 --offline
```

On this Windows machine, keep `PATH` below 8,191 characters. A longer `PATH` prevents the command processor from finding `node`.

## Report

Give a decision of `pass` or `fail`, list unresolved critical findings separately from noncritical findings, and list the commands that were run with their results.
