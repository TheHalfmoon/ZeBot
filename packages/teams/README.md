# Team routing boundary

The trusted workspace owner supplies verified synthetic profiles, an authenticated policy decision on the entire path and current evidence handles, a release check for each output handle and an adapter enforcing the supplied ceilings. Never bind these callbacks to client code. The adapter must resolve credential references inside its own isolation boundary. One team instance per workspace writer. Use synthetic records only until storage qualification. The selector never returns raw provider text or grants inherited from a template.

Reservations use integer tokens and micro-units per token. Each request counts against every ancestor. Ambiguous completion retains its full reservation. No automated replay or release. A profile revision aborts affected tasks. Single-assistant mode cancels delegation while preserving direct Ze requests.

## Budget session

One budget session spans the lifetime of a workspace's ledger in the supplied database. Each bot ID accumulates its own usage and that of its descendants. The main bot therefore carries the shared cap. Settled usage and unresolved holds both count. A new request, conversation, profile revision or process restart does not reset the cap when reopening the same database. An in-memory database lasts only until it closes. There is no automatic rollover.

## Source modifications

TheHalfmoon/Zain at dac15f2df131f5e6c1074fd84d999c76ee749e29 under AUTH-1, with [upstream notice](T3-Code-LICENSE.txt). Keep private pending redistribution review.

- C02 apps/server/src/zebot/BotTeam.ts copied into roles.ts. Renamed createTeam to createPlanner, exported types, added roles and tightened path length to three.
- C11 apps/server/src/modelGateway/ModelRouteBudget.ts adapted in reserve.ts. Replace in-memory post-turn token increments with immediate multi-scope SQLite holds and settlement. Use the request deadline for timeout.
- C12 apps/server/src/provider/ProviderInstanceRegistry.ts adapted entry equality and enabled checks in index.ts. Compare full normalized records, require explicit enablement and defer secret resolution to the adapter. No Effect runtime copied.

New integration covers ancestor intersections, policy and release callbacks, explicit rollback, revocation checks and output filtering. The tests exercise the owner boundary with synthetic adapters. Live model contracts, encrypted storage, scheduler load, durable role lifecycle, independent identity review and provider reconciliation remain separate qualification work.

## Authenticated provider dispatch

Use one `authenticatedTeam` from `providers.ts` per owner-controlled workspace session. It reuses W04 ConnectionRegistry, SessionTable, Keyring and hideSecrets as well as the C02, C11 and C12 adaptations above. Owner code supplies the authenticated bridge connection, request policy, pinned endpoint registry, conservative input token bound, scoped key resolver and quarantined artifact writer. The resolver must bind the principal, workspace, bot, account, exact endpoint, model, version and key reference. No credentials belong in the profile, prompt or result. Counters still aggregate across the workspace database, so opening a second connection cannot reset a hold.

The Zain catalog under crates/engine/zain-provider-metadata/src/catalog.rs and zain-provider-core/src/anthropic.rs were inspected at the pin above. The catalog describes protocol families and the latter targets subscription OAuth. ZeBot needs a bounded, non-streaming API-key transport without subscription flags. The new Node transport handles OpenAI Chat Completions and Anthropic Messages, disables redirects, caps replies at 1 MiB, checks the exact returned model and reconciles reported usage before release. It refuses unsupported cached usage, tool calls and truncated replies. Use exact model revisions, synthetic prompts and a conservative flat per-token ceiling. The owner must verify the input bound before sending. Filter provider text as untrusted data in all subsequent consumers.

Run `node --test "acceptance/W11*.test.mjs"` for the two independent HTTP loopback receivers, revocation, redirect denial, invalid identity and existing budget tests. No hosted account, OS vault integration, pricing reconciliation, separate process isolation or production use is qualified here.

The owner can supply preferences(db, workspace, authority) to authenticatedTeam. Save a choice at expected revision zero or replace it at the current revision. Only the route digest and revision persist beside the workspace and bot IDs. Resolve against the current authorized registry on reopen. Rebuild the team and authenticate again after any change. Stale sessions cannot silently switch accounts or models.
