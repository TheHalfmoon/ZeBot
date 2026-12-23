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
