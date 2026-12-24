# Team routing boundary

The trusted workspace owner supplies verified synthetic profiles, an authenticated policy decision on the entire path and current evidence handles, a release check for each output handle and an adapter enforcing the supplied ceilings. Never bind these callbacks to client code. The adapter must resolve credential references inside its own isolation boundary. One team instance per workspace writer. Use synthetic records only until storage qualification. The selector never returns raw provider text or grants inherited from a template.

Reservations use integer tokens and micro-units per token. Each request counts against every ancestor. Ambiguous completion retains its full reservation. No automated replay or release. A profile revision aborts affected tasks. Single-assistant mode cancels delegation while preserving direct Ze requests.

## Budget session

For authenticated teams the owner derives the budget scope from the W04 workspace, principal, epoch and issued session generation. The first authorized reservation starts the Zain C11 30-minute clock. A second handle, reopened database, bot revision or new connection cannot extend the window. The ledger records the highest observed time. An expired window requires fresh session issuance. Time moving behind the recorded high water mark denies dispatch. This does not protect against replacing the whole ledger.

Every bot pays for its descendants against its own token and cost ceilings. A fresh owner-issued generation starts a new window for settled usage. Unresolved holds, legacy rows and requests from the unscoped low-level team API still count across generations. Request IDs remain unique within the workspace. Keep this ledger outside the W05 database until its tables are integrated with the authority digest.

## Source modifications

TheHalfmoon/Zain at dac15f2df131f5e6c1074fd84d999c76ee749e29 under AUTH-1, with [upstream notice](T3-Code-LICENSE.txt). Keep private pending redistribution review.

- C02 apps/server/src/zebot/BotTeam.ts copied into roles.ts. Renamed createTeam to createPlanner, exported types, added roles and tightened path length to three.
- C11 apps/server/src/modelGateway/ModelRouteBudget.ts adapted in reserve.ts. Replace in-memory post-turn token increments with immediate multi-scope SQLite holds and settlement. Retain the donor default duration and first-use clock in SQLite alongside request deadlines.
- C12 apps/server/src/provider/ProviderInstanceRegistry.ts adapted entry equality and enabled checks in index.ts. Compare full normalized records, require explicit enablement and defer secret resolution to the adapter. No Effect runtime copied.

New integration covers ancestor intersections, policy and release callbacks, explicit rollback, revocation checks and output filtering. The tests exercise the owner boundary with synthetic adapters. Live model contracts, encrypted storage, scheduler load, durable role lifecycle, independent identity review and provider reconciliation remain separate qualification work.

## Authenticated provider dispatch

Use one `authenticatedTeam` from `providers.ts` per owner-controlled workspace session. It reuses W04 ConnectionRegistry, SessionTable, Keyring and hideSecrets as well as the C02, C11 and C12 adaptations above. Owner code supplies the authenticated bridge connection, request policy, pinned endpoint registry, conservative input token bound, scoped key resolver and quarantined artifact writer. The resolver must bind the principal, workspace, bot, account, exact endpoint, model, version and key reference. No credentials belong in the profile, prompt or result. A profile change requires rebuilding the authenticated team. The low-level edit API is never returned by authenticatedTeam.

The Zain catalog under crates/engine/zain-provider-metadata/src/catalog.rs and zain-provider-core/src/anthropic.rs were inspected at the pin above. The catalog describes protocol families and the latter targets subscription OAuth. ZeBot needs a bounded, non-streaming API-key transport without subscription flags. The new Node transport handles OpenAI Chat Completions and Anthropic Messages, disables redirects, caps replies at 1 MiB, checks the exact returned model and reconciles reported usage before release. It refuses unsupported cached usage, tool calls and truncated replies. Use exact model revisions, synthetic prompts and a conservative flat per-token ceiling. The owner must verify the input bound before sending. Filter provider text as untrusted data in all subsequent consumers.

Run `node --test "acceptance/W11*.test.mjs"` for the two independent HTTP loopback receivers, revocation, redirect denial, invalid identity and existing budget tests. No hosted account, OS vault integration, pricing reconciliation, separate process isolation or production use is qualified here.

Use authenticatedPreferences(db, workspace, access) with an issued W04 session and explicit owner configure callback. Select a full reviewed registry route at expected revision zero or replace it at the current revision. Every read and write rechecks workspace identity, authorization and the owner key reference. The root account must match the session. Set access.preferences to this store to enable persisted selection. The dispatch path rebinds the persisted rows to its own authenticated connection, checks revisions and rejects stale choices. The lower-level preferences function is trusted setup code only. Only the route digest and revision persist beside the workspace and bot IDs. A missing registry row cannot be silently substituted.

The optional pricing record accepts a positive integer revision and non-negative input and output rates in integer micro-units per token. Each rate must fit the route's microUnitsPerToken ceiling. The full request reserves against that ceiling. Settlement adapts Zain usagePricing.ts costByCategory at the pin above, blob 158a86520c3d20d9ac3f7edcca8aab938e485e66, by multiplying verified input and output counts separately. Routes without split pricing settle at the flat rate. Preserve the T3 Code notice. No cache, dynamic pricing, currency conversion, media or billing qualification is implied.

## W11 local chat route

local.mjs adapts the Zain streamHasContent and postCancelledStream patterns from apps/server/src/modelGateway/CapabilityReportHarness.ts at dac15f2df131f5e6c1074fd84d999c76ee749e29, blob 6788f4406776dd92c3c267debb159d5dd3ef6b6e. Retain the [T3 Code notice](../../apps/owner/notices/T3-Code-LICENSE.txt). The original probe consumes completed responses. The desktop must deliver incremental NDJSON and SSE and cancel the request on Stop. It reuses the bounded provider response pattern, confirms the selected model, rejects redirects and advertised remote Ollama models and uses fixed loopback addresses. A local listener remains trusted. Local model metadata does not guarantee backend isolation. LM Studio has protocol fixture coverage only. Hosted routes, billing, team reservations and delegation are outside this chat adapter.

## Local compatibility contract checks

The W11 authenticated owner adapter now also recognizes the following OpenAI-compatible contract shapes on numeric loopback hosts only. Configure each instance with a distinct owner-approved account, endpoint, key reference, model and price. Compatibility here means a single text response with assistant role, finish reason stop, and matched token counts. Nonzero cache reads or writes, mixed tool payloads, refusals and incomplete responses cannot settle as simple text.

| Provider key | Required path |
| --- | --- |
| deepseek, xai, openai-compatible | /v1/chat/completions |
| openrouter | /api/v1/chat/completions |
| gemini | /v1beta/openai/chat/completions |

Reuse the existing C11 budget and C12 registry checks, W04 identity, W11 OpenAI request and response validation and local.mjs direct Node transport. Validate the provider, endpoint shape and version before holding any part of the chain budget and again before dispatch. Loopback calls use one direct request without redirects or global fetch. No automatic fallback or endpoint guessing is allowed. Metering is conservative and does not reconcile provider invoices.

Run node --test "acceptance/W11*.test.mjs" with pinned Node. The receivers are local HTTP test services. The test exercises different paths, synthetic account headers, explicit output caps, rejection before credential lookup, same-session revocation and a loopback proxy sentinel. It does not establish live provider behavior, advertised model catalogs, networked credentials, native Gemini protocol support or the desktop account interface. These owner modules are outside the 0.12.0-dev portable dependency list.

## Removing an authenticated provider selection

The trusted owner supplies canDisconnect(principal, workspace, bot) separately from configure. Without an explicit true result the management methods deny access. The callback is checked against the current W04 session scope. Use binding(bot) to retrieve only configured and revision. Use disconnect(bot, revision) after confirming the specific bot in that workspace. This operation works when the original registry entry is missing. It retains a monotonically increasing selection revision. Reconnecting requires a new choose operation with that revision, current policy and a usable credential reference. Never treat a disconnected record as a new bot at revision zero.

A disconnected peer is excluded from the next team graph along with inbound delegation edges. A missing main route prevents reconstruction. Recreate the team after rebinding. A stale instance cannot resume sending through the old route. The owner checks saved revisions across the request path before transport and result release. A request already dispatched may still consume usage. Disconnect does not remove the underlying credential, cancel unrelated work or confer permission to use a different account.

These methods belong to the authenticated service. Keep its access object, registry and database outside the renderer. The portable 0.13.7 development app uses a separate local adapter. See [tests](../../acceptance/W11.providers.test.mjs) and [Windows results](../../docs/zebot/execution/desktop-0137/bindings.txt).

## Windows loopback credentials

The owner can pass windowsTestCredentials(...).key into authenticatedTeam. Provisioning generates random synthetic material only. No secret entry or renderer interface exists. The slot uses the W04 caller, a bot and a complete provider identity. Both route eligibility and keyring authority are checked again after unwrapping. The synthetic header string cannot be reliably erased from the JS heap.

COPY-FIRST reuses the [Nod-derived Windows wrapper](../memory/PROVENANCE.md), the ordinary file reader from W06 and the W46 coordinator's SQLite compare-and-swap. The added code supplies W11 route binding and revocation. The trusted owner must keep the private directory and independent anchor outside each other's restore sets. The local head does not resist rollback of both stores. A restored or orphaned envelope without a matching head cannot be used. Explicit disconnect permission allows tombstoning even a removed route or interrupted enrollment. Provision a new reference after revocation. File cleanup is best effort. No hosted provider, hardware or desktop identity qualification follows from these tests.

A Windows credential lookup returns the header value with a synchronous validity check. The authenticated team checks the envelope digest and retained coordinator head before sending and again before releasing any answer. Revocation during a request withholds the answer and retains verified usage. A missing file or unavailable coordinator cannot publish private path diagnostics. Existing static synthetic test receivers may still return a string and have no independent lease.

## Live desktop window checks

The private chat worker asks its Electron parent whether the original authenticated top-level document is still valid. This reuses W06 reportBridge and W04 channel lifetime checks. The check contains a one-use random identifier only. A renderer command cannot answer it. Each model discovery, Ollama metadata lookup, prompt dispatch and completed stream must pass. Long-running teams recheck on each step. The parent also checks the session while idle. Only normal authenticated UI operations renew the sliding 15-minute lifetime. A stop requested by the user can retain a partial answer. Losing the host discards the current partial response. Already streamed text or work sent to a trusted local runtime cannot be recalled.

This is a live document and worker lifetime check for local adapters. It does not establish OS user identity, remote account authority or permission to use a hosted model. The separate authenticated owner API and its credential checks still apply there.

## Group message history

The desktop uses W30-style chronological keyset pages of 50 posts. One extra row indicates whether earlier history exists. Content is scoped to the saved roster revision and active recipients. The renderer retains up to 16 explicitly checked posts across pages and clears them on team change. New posts return to the most recent page. Only sequence numbers are submitted as task context. The owner re-reads the selected rows and checks every recipient, including reviewers. No additional history is implicitly delivered.

## Desktop bot identities for authenticated preferences

The trusted chat store resolves Ze or a stored desktop UUID. A bot- prefix maps every custom UUID to the W11 role and preference grammar without renaming conversations, rosters, memory or local choices. Use the same mapping when provisioning authorized routes. desktopProviderEditor reuses the W04-bound providerEditor and exposes view, select and clear with opaque, one-use options. The owning service must supply the authorized store, session, route registry and account display names. Selection binds a reference. Clearing it does not revoke the underlying account.

The test uses local protocol peers and real desktop bot creation, reopen and isolated selection. The portable picker remains local. Its IPC document check is insufficient for provisioning an OS identity or enrolling credentials.
