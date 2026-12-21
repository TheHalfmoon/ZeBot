# W04 independent review request

Review W04, identity and capability checks, against its work order in `docs/zebot/master-plan-v2/WORK-ORDERS.json`, acceptance cases AW04, PB23 and PE13 in `docs/zebot/master-plan-v2/ACCEPTANCE-TESTS.json`, and `docs/zebot/master-plan-v2/contracts.md`.

Implementation:

- `packages/policy/index.ts`, `session.ts`, `grants.ts`, `keyring.ts`, `package.json`
- `acceptance/W04.test.mjs`
- `fixtures/W04.json`
- `tools/intake/profile.json`, `tools/intake/parity.ts`
- `docs/zebot/execution/W04.md`
- `docs/zebot/execution/W04-evidence/`

Check:

1. Sibling bot, shared name, changed subject, revoked epoch, expired grant and a stolen handle from a sibling principal are denied before any network or transport call.
2. Grants deny by default, and delegation cannot exceed the shared budget or grant a sibling scope.
3. Replies and logs contain no secret or private fact from another scope.
4. An occurrence is recorded once, an expired slot remains missed after restart and clock rewind, and a prior owner cannot run it.
5. Rollback revokes session generations and disables bridge access.
6. COPY-FIRST provenance is accurate, and unadmitted donor source is not copied.
7. Evidence matches the current files, and earlier completed orders remain intact.

Write the result to `docs/zebot/execution/W04-review/independent-review.json` and `independent-review.md`. Include reviewer identity, decision, unresolved critical findings, other findings and commands run. Do not change implementation files.
