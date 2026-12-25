# One workspace, one execution owner

Retain the independent OpenWorker-derived Windows presentation, PocketPal-derived mobile flows and the provisionally selected A host. Adopt modular, local-first interfaces (option D). The implementation baseline is the existing ZeBot tree. There is no requirement to install a donor application. Do not import a second runtime, journal, auth store or scheduler. Keep a replaceable host boundary.

|Responsibility|Decision point|Other participants|
|---|---|---|
|User and workspace identity|W04 policy verifies membership and subject. W05 commits workspace changes.|OS sign-in attests a user, never authorizes an operation by itself.|
|Agent identity, roles and delegation|W11 versioned definitions under W05|Rooms, prompts and models can propose assignments only.|
|Device identity and operation consent|W19 registry, enforced by W04 and each executor|W46 fences owner transitions and rollback. A witness cannot issue tasks.|
|Connection metadata and model grants|W14 service connections, W31 model profiles. W04 checks use.|W13 holds a disposable session. Vault provider stores secrets.|
|Memory and attachments|W12 lifecycle, W05 commits references and tombstones|W26 shared projections, W23 source spans, derived indexes disposable.|
|Task state, holds, outbox, approvals and execution receipts|W05 is the **only** durable business writer for a workspace|W09 proposes wakes. W08 projects decisions. W46 corroborates recovery. W21 transports, W42 supervises a surface.|
|External truth|The selected official service or device attests its own outcome|W05 reconciles before recording terminal success. No inference from a timeout.|

### Data flow

Typed, spoken, scheduled and supervised browser requests normalize to the same W03 command. Authenticate → compare workspace epoch, expected revision and idempotency key → derive permitted read set → plan recipients and cost → obtain review if necessary → reserve atomically under all parents → commit outbox → recheck at dispatch → collect scoped observation and receipt → reconcile → project result. W04 rechecks on reads, returns and release. No model, plugin, page, desktop view or helper directly mutates the owner. A proposed tool call returns to the same path.

A disconnected phone may own a separate local workspace. A paired replica can compose a local draft, never an independent commit to the shared workspace. Transfer ownership only through W46 after retiring the old authority and reconciling holds. If unreachable and proof is insufficient, permit local drafting, keep shared mutations pending and display last acknowledged sequence. No time-based election. The user's designated always-on machine is optional.

### Existing seams and integration debt

apps/owner/index.ts and packages/fencing are the durable authority target. Local openChat, openTeam, mobile localPhone and desktop memory stores currently have independent persistence paths. Keep those frontends functional. Route shared mutations through an owner command adapter, project local caches by sequence and freeze old writers before cutover. Do not assume that local SQLite persistence already satisfies W05. No dual-write period. The migration oracle is crash at every outbox boundary, stale windows and two simultaneous controllers with one receipt or explicit unknown.

Preserve [V2 wire and limit contracts](../../zebot/master-plan-v2/contracts.md), [engineering gates](../../zebot/execution/engineering-gates.json) and [pinned final contracts](https://github.com/TheHalfmoon/ZeBot/blob/1081db05ec18b636fd1541f176468c13dd113215/docs/zebot/final-plan/ARCHITECTURE.md) except superseded layout and status. Use the narrower of any overlapping permissions, durations and budgets. See API-CONTRACTS.md for the extension and DATA-MODEL.md for storage.
