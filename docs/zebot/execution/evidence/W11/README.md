# W11 synthetic identity evidence

The engineering target is scoped model selection and delegation. The owner runs the authenticated editor and team on local contract receivers. The regular development profile has no provisioned account registry. This evidence cannot qualify hosted credentials, billing, durable production session issuance or cross-device operation.

| Cases | Observation | Evidence |
| --- | --- | --- |
| AW11 and PB12 | Removed model, changed account, permission loss and budget exhaustion block unapproved dispatch or release. The owner holds uncertain attempts. Distinct receivers exclude sibling-private notes. | [Desktop protocol cases](../../desktop-01443/cases.txt) |
| PB01–03, PB05, PB08–11 | Role selection intersects tool permissions and limits the handoff to the chosen profile. The roster includes main, chief, secretary, personal, travel, shopping, operations and custom. | [Fixture](../../../../../fixtures/W11.json) and [scoped tests](../../desktop-01440/cases.txt) |
| PB18–22 | Four 30-unit children compete for 100. Three reservations, one redacted release and no sibling facts. | [Local observer](../../desktop-01440/cases.txt) |
| PN19 and PN22 | Three explicit intents share a parent budget. Four roles on two accounts dispatched 100 times at 0.811 ms p95. Queue-inclusive provisional p95 was 73.26 ms. | [Provisional measurement](../../desktop-01440/cases.txt) |
| Packaged adverse path | Removing West during response held 30 units. The next East check never reached its receiver. North remained available. | [POST counts and settlement](../../desktop-01443/chat-accounts.json) |
| Rollback | In the W04 desktop team, single-assistant mode suppressed three active delegates, denied queued and later delegations and preserved two direct Ze responses. Ambiguous attempts remained held. | [Rollback test](../../desktop-01443/cases.txt) |

C02 role planning, C11 budget and C12 provider selection are adapted as documented in [team provenance](../../../../../packages/teams/README.md). C34, C47 and C54 are deferred references. Conditional PocketPal P06 remains with mobile integration. No mobile runtime is included in the desktop service.

Independent reviewer identity42 passed the bounded identity checks on c4a0ea45 with 27 focused tests. The review requested authenticated rollback, packaged failure cases and assembled receipts. The rows above address those gaps. Formal P6, production authority and paid accounts remain separate.

## Reproduction

Use detached engineering commit [e420f1d1](https://github.com/TheHalfmoon/ZeBot/commit/e420f1d1b57984b39d03e0f4e6117c0d7a21c06c), Windows x64 and Node 26.12.1 with the approved SDK stage. The last change only extracts fixture data. The packaged runtime was built from [b26f77b0](../../desktop-01443/README.md).

Run the following from a clean checkout with the frozen offline store. Use the pinned pnpm 12.14.0 CLI. Use [source recovery](../../SOURCE-RECOVERY.md) to restore local source roots for strict parity.

```powershell
pnpm install --offline --frozen-lockfile --ignore-scripts
node tools/intake/index.ts check --offline
node node_modules/typescript/bin/tsc --noEmit
node tools/intake/compose.ts --check
node --test --test-concurrency=1 "acceptance/*.test.mjs"
node tools/intake/parity.ts --order W11 --offline
```

[Sources and receipt digests](sources.json) identify pinned units, dependency evidence and selected traces. [Strict parity](../../desktop-01443/parity.json) covers the six active orders. Retain upstream notices and distribution holds.

For the [red](red.txt) and [green](green.txt) transcripts, feed the same test file W11.test.mjs from e420f1d1 to Node on stdin from each checkout's acceptance directory, first at 735ec37a and then at e420f1d1. Use node --test-name-pattern="PN19 configured specialist" --input-type=module - with UTF-8 input. Each run executed one matching test. The retrospective baseline failed and the current code passed. Absolute paths were removed.


At e420f1d1 identity42 independently reran 15 account and desktop tests and confirmed the bounded synthetic identity gate conditional on clean verification and evidence retention. No critical synthetic finding remained.
