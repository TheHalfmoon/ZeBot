# Coverage and provider freedom

[6,766 tracked behavior, platform and dependency rows](feature-parity.csv) · [Source and release index](review-sources.csv) · [Scope totals](inventory.json) · [Supplemental orders and provider gate](supplemental-orders.json)

This is the initial 20 December 2026 public discovery pass. Each fraction is verified ZeBot rows over currently tracked rows. A dash means no scoped row in that column. Windows, macOS and Linux can target a web experience. Phone entries describe a target to validate, including where a reference uses a remote host. These are not claims of platform availability. No authenticated vendor catalog, live app comparison or production connector test ran. Count a row only after verifying its specific behavior, platform, dependency and negative case. Device rows may repeat the same behavior. Never add them to obtain a service count.

| Product | Windows | macOS | Linux | Android | iOS | Desktop-web | MCP-server | Hosted | Owner | Organization | All |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Grok | 0/64 | 0/64 | 0/64 | 0/64 | 0/64 | 0/4 | — | — | — | — | 0/324 |
| Grok Bot | 0/123 | 0/123 | 0/123 | 0/124 | 0/127 | — | — | — | — | 0/14 | 0/634 |
| Nod | 0/143 | 0/143 | 0/143 | 0/138 | 0/138 | — | 0/173 | 0/7 | 0/9 | — | 0/894 |
| OpenBot | 0/64 | 0/64 | 0/67 | 0/15 | 0/15 | — | — | — | — | — | 0/225 |
| Orca | 0/13 | 0/13 | 0/13 | — | — | — | — | — | — | — | 0/39 |
| Orca Bots | 0/2 | 0/2 | 0/2 | 0/4 | 0/4 | — | — | — | — | — | 0/14 |
| Hermes | — | — | — | — | — | — | — | — | 0/15 | — | 0/15 |
| Dots | 0/4 | 0/4 | 0/4 | 0/4 | 0/4 | — | — | — | — | — | 0/20 |
| MCP | — | — | — | — | — | — | — | — | 0/20 | — | 0/20 |
| ZeBot | 0/155 | 0/155 | 0/155 | 0/155 | 0/155 | — | — | — | — | — | 0/775 |
| Composio | — | — | — | — | — | — | — | 0/3806 | — | — | 0/3806 |

## What Nod exposes

The [four shipped app manifests](nod-apps.json) each include a single example. [Named operations](nod-direct.csv) retain the exact contract, vendor and evaluation sources. The endpoint and authentication method are available before connection. The server may return fewer or additional operations for a particular account.

| Direct path | Named tools | Resources | Example from the app | Limit |
|---|---:|---:|---|---|
| Linear | 10 | 0 | list_issues | Nine names appear only in the Nod evaluation world. Confirm by negotiated discovery. |
| n8n | 68 | 2 | get_workflow_details | Instance MCP reference. Scope, version and owner configuration matter. |
| Notion | 68 | 0 | notion-search | Vendor pages and client-specific naming need reconciliation per session. |
| Qontext | 12 | 0 | retrieval-tool | Includes the optional feedback operation. Never submit feedback automatically. |

The two n8n resources describe the instance and agent builder. These 158 names and two resources are deduplicated within service and kind. Generic HTTP, CLI and user-defined MCP registration are separate pathways. Do not count an arbitrary endpoint or an n8n node as a shipped Nod app. For each authenticated session record the endpoint origin, issuer, client, subject, granted scopes, protocol version and schema digest. Enumerate tools, resources and prompts through the last cursor. Reconcile aliases and hold expanded or changed operations. Keep read and write testing independent. Treat all returned content as untrusted. Probe only authorized synthetic or sandbox accounts.

### Dynamic Composio inventory

[The public index](composio-public.csv) listed 2,573 candidate toolkits with 146,385 advertised tools and 740 triggers. It is a discovery pool. Nod starts from Gmail, Google Calendar, Google Drive, Sheets, Docs, Slack and Outlook. Its source pages through native, nondeprecated toolkits and filters authentication schemes, the legacy notion_mcp slug and unavailable auth paths. An exact account-specific denominator requires the authenticated service, which was not queried. No credentials were used.

The ledger names 1,158 tools and 75 triggers from ten public toolkit pages covering those seven services plus Linear, Notion and Sentry. The remaining public counts are unresolved. Direct Linear and Notion are independent from their Composio routes. The [V2 inventory](../master-plan-v2/CONNECTOR-MATRIX.csv) remains at 22,446 historical rows and 768 Orcel contracts. Mapped, implemented, fixture-qualified, sandbox-qualified and live-qualified ZeBot operations all remain zero. An inventory name is never an adapter result.

## Product differences to preserve

- The [Grok overview](https://docs.grok.com/grok/overview) distinguishes account, platform and plan. Subscription access does not grant API credits. The [FAQ](https://docs.grok.com/grok/faq) describes retirement of companions and Studio. Keep those visible as unsupported. A writing canvas remains an independent founder target. No proprietary model equivalence is assumed.
- [Grok Bot on mobile](https://docs.grok.com/grok-bot/mobile) describes the same cloud computer as desktop, eligible plans, iOS 18+ and Android 9+. Keep platform-dependent device actions separate. Ze requires an explicitly acknowledged local owner for ongoing work. Siri and Live Activities have iOS-specific rows.
- Nod's original cross-bot reading policy is too broad for private bots. OpenBot's shared channel owner and durable queues inform acceptance while the joined-server and execution defaults are excluded. Record the real adapter and device limits before enabling any action.
- Every built-in and custom bot needs its own provider, account, model, endpoint, secret reference, capabilities, context limit, budget, tool and memory scopes and approved fallback. A per-task override must preserve the reviewed in-flight route. Changing provider needs explicit consent to transfer prior history. The four-route test in [the supplement](supplemental-orders.json) requires independent redacted request logs, two same-provider accounts, one local route, failure isolation, restart, phone reconnect and zero duplicate effects. No live provider has qualified.

## Refresh and reconcile

1. Before each relevant order preserve the previous feature-parity.csv. Compare upstream heads, release notes, public surfaces, plan eligibility, first-party docs and exact source functions against [the source index](review-sources.csv). Indexed pages include developer and installation material. An indexed page is not proof every behavior was covered. Use the product's documented terms and availability. Record unresolved platform, subscription and account differences.
2. For Nod diff src/apps, src/server/app-catalog.ts, src/providers/discovered/remote.ts, src/providers/composio, tests and evals. Check each app manifest and contract against the checkout. Refresh vendor tool references and separate dynamic listings. Preserve missing operations with a reason until reconciled. Do not include private grants or credentials.
3. From repository root run python -I docs/zebot/execution/check-coverage.py --nod APPROVED_NOD_ROOT --previous PREVIOUS_CSV. The optional inputs verify the shipped app pins and fallback list and show every added, removed or changed ID. CI verifies the public joins without private inputs. Changes in the reference catalog require review even if product tests pass.
4. Each FP identifier extends the listed plan case with its behavior, platform, account path and negative stimulus. Record real evidence separately per row. The supplement is additive and subject to the same execution dependencies. Refresh both the machine totals and this table together. Full parity remains unproven until source reconciliation, device execution and account-specific qualification are complete.
