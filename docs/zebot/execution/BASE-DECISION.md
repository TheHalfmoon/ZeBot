# ZeBot base decision

**Use a combination of existing products.** Nod supplies the desktop conversation and connection views. Orca Bots supplies phone chat rows and the composer. Zain supplies routing, team logic and the two candidate transaction engines. Addat and Orcel cover device trust and final control. **The execution host is pending.** No downstream application screens have been implemented.

[Files, symbols, versions and blob IDs](base-decision.json) · [Original shortlist](https://github.com/TheHalfmoon/ZeBot/blob/97cfcb202c41637b84d6143827c6dc3a4b3699b3/docs/zebot/execution/BASE-DECISION.md) · [Status](status.json)

**خلاصة القرار** اخترنا واجهات Nod لسطح المكتب ومكوّنات Orca Bots للهاتف، ومنطق Zain للفرق وتوجيه النماذج، وAddat وOrcel للتحقق من الأجهزة والتحكم بها. ما زال اختيار محرّك التشغيل معلّقًا حتى اجتياز اختبارات الأجهزة الفعلية.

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

**No host qualified.** A and B survived the synthetic safety checks. Physical P1 evidence is missing. C and D failed the single-authority screen before performance testing. These results keep W03 and all its dependents closed.

The tested code is [0d21a05](https://github.com/TheHalfmoon/ZeBot/commit/0d21a05c33c5defc6ce3a53e3fcd77673f891628). [Run summaries and prior failures](W02.json) · [Redacted raw samples](W02-observations.csv) · [Reuse and notices](reuse.md) · [Commands and dependencies](status.json)

| Host | Entry and observed result | Maintenance boundary |
|---|---|---|
| A | Minimal Zain Layer.launch with in-process view ports. Synthetic pass, no physical P1 | Five adapted shared donor modules and one reduced activation graph. No separate app-to-owner protocol. |
| B | Local Effect service with two external IPC views. Synthetic pass, no physical P1 | Same five adapted modules and one local message interface. Product protocol remains unversioned. |
| C | Hermes start_gateway preflight. Automatic cron off. The bootstrap retains cron_run_now_verb on the control socket. No live gateway started. | Would require removing the manual control path and integrating the session writer. Uncosted. |
| D | Orcel JobStore persist_and_apply. Three offline durable_jobs tests passed. append_shared persists a separate journal outside the SQLite decision. | Would require replacing the journal transaction boundary. Uncosted. |

A and B share C12, C14, C15, C16 and C76 adaptations, unchanged C11 and C75, plus a synthetic due query. Controller and peer instrumentation are common test code. Neither host has a final package or a complete maintenance score. Do not break ties on these estimates.

| Device and host | Runs | Start p95 ms | Decision p95 ms | Reopen p95 ms | Settle p95 ms | Peak recovery KiB |
|---|---:|---:|---:|---:|---:|---:|
| Windows A | 180 | 591.83 | 8.25 | 667.59 | 14.52 | 111348 |
| WSL A | 180 | 524.85 | 11.16 | 533.65 | 10.9 | 133356 |
| Windows B | 180 | 449.36 | 8 | 425.02 | 13.41 | 110516 |
| WSL B | 180 | 545 | 15.18 | 573.69 | 11.92 | 133392 |

Each comparison used 10 runs per cut and 100 replay deliveries per run. Both hosts had zero duplicate target writes and zero writes after revocation. Killing the owner after consume held the permit without resubmission. Killing it after a write led to one reopened file. The unavailable-lookup case held the single unconfirmed artifact. The planted 9501 amount was rejected. Losing a previously verified file produced a hold, with no retry. Null, missing and malformed inputs were refused before spending. Each host faced another simultaneous owner launch, a killed relay, closed views, version upgrade and a schema reversal. These are real process and SQLite faults with a synthetic filesystem peer. The UI is instrumented CLI views only.

Times are development observations on one i5-13420H laptop with 16 GiB, including concurrent isolated profiles. Start and reopen include process launch. Decision measures in-host transaction time for the 170 cuts reaching acknowledgement. Settle excludes replay. Peak is owner RSS only. WSL shares this hardware. No cold, warm, idle, battery or total footprint claim follows. The initial failed comparison and earlier harness are separated in the evidence.

Run node labs/owner-spike/index.ts compare --offline --profile report-01 from the installed checkout. Individual trial commands appear in [base-decision.json](base-decision.json). For C set ZEBOT_SCREEN_C to a private locked Python environment with pyproject.toml, uv.lock and gateway/{run,run_bootstrap,run_sessions_only,cron_fire}.py at the specified pin. For D point ZEBOT_SCREEN_D to a reviewed disposable Orcel export with the Rust 1.97.1 cache. Missing roots return unmeasured. Never provide an active profile.

Within the ten engineer-day cap in ADR 01, test packaged A and B on an i5-1135G7 Windows 11 laptop and an M1 MacBook Air, both with 8 GiB and SSDs. Freeze OS, health, power, temperature and fixture. Run 30 rebooted starts, 100 warm starts, three paired 30-minute idle tests with one view, three paired eight-hour battery tests and the entire safety suite on each. Reject any safety failure immediately. Repeat a resource miss once, preserving the original unless an independent observer invalidates the setup. Rank measured passers only by changed modules plus maintained protocols, worst installed bytes, worst cold p95, then A, B, D, C. Repeat the dependency and ownership review for a non-B winner. See [qualification](../master-plan-v2/qualification.md).


### Reproduction and scope

Use the individual commands in [base-decision.json](base-decision.json) and preserve all returned JSON. A successful command records observations. Only the selected field communicates a decision. All final samples share the digest in [W02.json](W02.json). There are 720 comparison cases and 360 additional Windows trial cases. The 14-cut data is historical only. In those earlier runs the before-decision loop scanned for recovery without delivering an event. Its old replay count is corrected to zero. The new runner delivers the original event even when it lacks an approval and separately checks an altered binding. After independent review it also refuses malformed, null and missing input and rechecks successful receipts on startup. The reviewer passed 18 synthetic cases and four additional in-memory probes. The disk and process run is separate.

For a private runtime-only check, use git archive on the tested revision with package.json, pnpm-lock.yaml, pnpm-workspace.yaml, labs/owner-spike, tools/intake/package.json, tools/intake/notice-check.ts and fixtures. Extract to an empty directory. Put the reviewed platform Node binary and its license in bin. From this directory run pnpm install --offline --prod --frozen-lockfile --ignore-scripts using the reviewed store. Check that TypeScript and @types are absent. Run the following with the packaged binary.

~~~sh
node --input-type=module -e "import {trial} from './labs/owner-spike/controls.ts'; for(const host of ['A','B']) console.log(host,(await trial(host,1)).length)"
~~~

Only Effect was installed. Each candidate passed all 18 cases in each package, including 1,800 event deliveries. The combined lab contained 3,040 files per platform. Summed logical bytes were 162,177,718 on Windows and 207,174,094 in Ubuntu WSL. These include the lab, both variants, Node and package metadata. No GUI, installer, signed service, idle baseline or full descendant memory instrument was present. Do not score these figures in ADR 01.

For strict private parity, set ZEBOT_REQUIRE_SOURCE=1, the three Git roots ZEBOT_SOURCE_ZB, ZEBOT_SOURCE_AD, ZEBOT_SOURCE_OC and the two approved extracted roots ZEBOT_FILES_R023 and ZEBOT_FILES_R191. All 13 W02 pins and the additional Addat verifier matched. Clean public CI has no private roots. It checks the recorded pins and the admitted files and reports unavailable sources separately.
