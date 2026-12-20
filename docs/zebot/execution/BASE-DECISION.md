# ZeBot base decision

**Use a combination of existing products.** Nod supplies the desktop conversation and connection views. Orca Bots supplies phone chat rows and the composer. Zain supplies routing, team logic and the two candidate transaction engines. Addat and Orcel cover device trust and final control. **The execution host is pending.** No downstream application screens have been implemented.

[Files, symbols, versions and blob IDs](base-decision.json) · [Original shortlist](https://github.com/TheHalfmoon/ZeBot/blob/97cfcb202c41637b84d6143827c6dc3a4b3699b3/docs/zebot/execution/BASE-DECISION.md) · [Status](status.json)

## Application choices

These selections guide extraction. Before copying any additional source, admit its exact files, tests, dependencies and notices. No UI may introduce a second scheduler or credential store.

### Desktop · Nod

BotChat filters history and active turns by bot and supports returning to a message. Orca desktop separately needs project detection, host mirrors and window ownership. Keep history, progress, attachments and result navigation. Replace direct API requests and the module cache keyed by bot.id with a local client partitioned by workspace, principal, bot and thread.

[BotChat](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/web/pages/bot-chat.tsx) · [Chat](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/web/pages/chat.tsx) · [streamsForChat](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/web/lib/streams.ts)

W30 and W44. Switch between accounts with the same bot ID and reopen an Arabic thread with Build offline.

### Phone · Orca Bots

The React Native rows, draft audience, mentions, photos and room identities are separable. The complete screen imports a workspace execution host. Extract presentation and recipient preview. Replace first-member upload targeting and host navigation with explicit destinations and a local seat. Keep C63 reference-only.

[MobileBotChatRow](https://github.com/stablyai/orca/blob/722a7adc9dba4f39e99c08256b2c108075e22e20/mobile/src/bots/MobileBotChatRows.tsx) · [useMobileBotGroupComposer](https://github.com/stablyai/orca/blob/722a7adc9dba4f39e99c08256b2c108075e22e20/mobile/src/bots/use-mobile-bot-group-composer.tsx) · [botGroupRoomKey](https://github.com/stablyai/orca/blob/722a7adc9dba4f39e99c08256b2c108075e22e20/mobile/src/bots/bot-group-room-host.ts) · [identity-tests](https://github.com/stablyai/orca/blob/722a7adc9dba4f39e99c08256b2c108075e22e20/mobile/src/bots/bot-group-room-host.test.ts)

W35 and W44. Start without a peer, inspect a local result, then pair, revoke and test RTL.

### Conversations and Build · Zain and Nod

The bilingual prefix classifier recognizes code requests and holds mixed actions. Its coding-only fallback cannot own ordinary chat. Carry send lifecycle, voice interruption and intent hints into the Nod view. Add a correction ID, scoped consent for mixed tasks and a local fallback. Keep ordinary history out of Build.

[routeZeBot](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/web/src/components/chat/zeBot.ts) · [useComposerSend](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/web/src/components/chat/useComposerSend.ts) · [VoiceInputController](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/packages/client-runtime/src/voice-input/controller.ts) · [BotChat](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/web/pages/bot-chat.tsx)

W08, W18, W20 and W30. Correct speech by text across devices. Complete the report while coding is deferred.

### Persistent teams · Zain

createTeam checks delegation edges and a named instance and emits a workspace and bot scope. It rejects an unavailable route. Keep role checks and budget logic. Persist profile revisions, membership, ownership and delegated reservations in the chosen owner. Partition by principal, account and channel.

[createTeam](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/zebot/BotTeam.ts) · [ModelRouteBudgetTracker](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/modelGateway/ModelRouteBudget.ts) · [CommandReceiptStoreV2](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/orchestration-v2/CommandReceiptStore.ts)

W11, W31 and W38. Race reassignment with a queued send. Refuse stale role and profile revisions.

### Memory · Nod

The edit path already rejects bad sources, incorrect quotes, secrets and capacity overruns. OpenBot projections depend on its channel database. Extract validation and review UI. Substitute owner storage, scoped recall, consent, expiry and deletion. Source quotes grant no authority.

[applyOps](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/server/memory-ops.ts) · [personalSecret](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/server/memory-tree.ts) · [Memory](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/web/pages/memory.tsx) · [memory-tests](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/tests/memory-application.test.ts)

W12 and W32. Refuse an invented citation and test erasure after restore.

### Tools and connections · Nod and Hermes

Nod separates contract samples from paginated discovery. Hermes supplies retry classification. Retain approved manifest readers, connection views, cursor handling and retry classification. Isolate SDK sessions, recheck scope at dispatch and verify each write. Exclude implicit hosted access and autonomous retries.

[loadAppCatalog](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/server/app-catalog.ts) · [catalogItem](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/providers/composio/integrations.ts) · [classify_retry_safety](https://github.com/NousResearch/hermes-agent/blob/2819be45678626c000b584c6755068c55085e5bd/tools/mcp/policy.py) · [createDiscoveredTransport](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/providers/discovered/remote.ts) · [ManualMcpDialog](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/web/components/manual-mcp-dialog.tsx) · [connection-tests](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/tests/integrations.test.ts)

W13–15, W33 and W34. Test read and write separately per account. Reject schema changes after approval.

### Provider routing · Zain

Separate instance IDs can use the same model. Disabled raw configuration overrides an enabled entry. A provider selector alone proves no secret isolation. Resolve bot credentials locally, pin a route per run and expose the actual responder and cost. Require consent for private history and explicit fallback.

[createTeam](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/zebot/BotTeam.ts) · [ModelRouteBudgetTracker](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/modelGateway/ModelRouteBudget.ts) · [ProviderInstanceRegistry](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/provider/ProviderInstanceRegistry.ts)

W11, W30, W31 and W35. Run four bots with separate routes including a local endpoint and two accounts on one provider.

### Device control · Addat and Orcel

Addat provides identity and leases. Orcel can check the final native target. Chat transport alone cannot do either. Retain planning, registry, lease, browser destination and final policy checks. Bind authority to a task and epoch. Require independent readback and exclude the JobStore writer.

[DevicePlanner](https://github.com/TheHalfmoon/Zain/blob/dac15f2df131f5e6c1074fd84d999c76ee749e29/apps/server/src/zebot/DevicePlanner.ts) · [PolicyEngine](https://github.com/TheHalfmoon/Orcel/blob/de38c940dab9c067828168f4408f14f3dda63654/crates/orcel-policy/src/lib.rs) · [ValidatedDestination](https://github.com/TheHalfmoon/Orcel/blob/de38c940dab9c067828168f4408f14f3dda63654/crates/orcel-provider-browser/src/lib.rs) · [DesktopShapeQualification](https://github.com/TheHalfmoon/Orcel/blob/de38c940dab9c067828168f4408f14f3dda63654/crates/orcel-provider-uia/src/lib.rs) · [Registry](https://github.com/TheHalfmoon/addat/blob/0b4aef79e66d0433f2479ca5dbef3eeea121d561/core/contract/registry.go) · [LeaseWindow|WithAuthority](https://github.com/TheHalfmoon/addat/blob/0b4aef79e66d0433f2479ca5dbef3eeea121d561/core/contract/lease.go) · [BoundHost](https://github.com/TheHalfmoon/addat/blob/0b4aef79e66d0433f2479ca5dbef3eeea121d561/core/fleet/inventory.go)

W19, W21, W42 and W46. Reject a lost device and stop on focus change.

## Why the whole applications were excluded

- **OpenBot** — Keep agent spaces, profile editing and channel coordination as behavioral targets. The phone binds an agent to a server ID. Some joined-server integrations transfer keys to the host. The public PolyForm Noncommercial terms require a separate commercial distribution disposition. Founder authorization recorded. No OpenBot code imported.
- **Orca** — BotHomeChat depends on worktree detection. MobileBotGroupChat imports workspace clients and reconnect hooks. Keep the phone presentation subset. Orca Bots is a feature in this pinned tree.
- **Nod** — Avoid its bot-only cache key, existing runtime and implicit account assumptions. Retain its independent client and validation paths.
- **Hermes** — Sessions-only still installs a manual execution handler. Keep individually reviewed policy functions.
- **Zain** — Build-oriented activation and the coding-only fallback would make a poor entry point for ordinary chat.

## Evidence and limits

On 20 December 2026 public Nod and OpenBot heads matched the audited pins. Orca had advanced to 7b58288b98d42012c6a0c402f857a2aa80521726 and Hermes to d298a7013015bf588aa60f7a45cb0057aa569880. Repeat the diff before any upgrade.

With ZEBOT_SOURCE_ZB pointing to the approved Zain checkout, run node docs/zebot/execution/inspect-app-donors.mjs. This runs original C02 and C08 after verifying both blobs. Four route selections, four independent bot keys, three isolation assertions and four composer outcomes passed. Removing one account left its sibling on the same model available. Arabic and English commands both reached coding intent. This is a donor probe without provider traffic.

Grok's multimodal conversation, Grok Bot's continuing cloud tasks and Dots' personal computer are behavior references. Ze retains explicit local ownership. Standalone phone startup, provider request isolation, cross-device correction, rendered RTL and an end-to-end Build outage are untested. Reverse a layer if it needs an IDE or peer, transfers a local secret, adds a writer or fails its device tests. Preserve user records with the owner.

## Execution host

W02 compares A minimal Zain activation, B standalone service, C Hermes gateway and D Orcel JobStore. No winner until the fixed safety and resource gates pass. W03 remains blocked.
