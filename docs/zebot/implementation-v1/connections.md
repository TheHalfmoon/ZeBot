# Integration qualification

Start with the [discovery contract](../master-plan-v1/connections.md), [trials](../master-plan-v1/connection-trials.md), [unit map](../master-plan-v1/reuse.csv) and [ownership totals](connector-owners.csv). Preserve source IDs. A directory listing, a connector, a tool and an operation have different denominators. The 22,446 rows represent inventory. Zero operations have live ZeBot qualification at this checkpoint.

## First adapter pack

1. W13 builds a disposable local MCP peer and a loopback HTTP peer. Exercise initialization, version negotiation, discovery pagination, list changes, tools, resources, templates, prompts, progress, cancellation, reconnect and malformed messages. Advertise only tested capabilities. Require opt-in grants for roots, sampling and elicitation. Treat server text and tool output as untrusted data. Never expose a recursive gateway.
2. W14 uses two synthetic accounts with identical labels. Bind server identity, account subject, workspace, operation, scope and schema digest. Display source, account and data leaving the device. On account change, token revocation or schema growth invalidate the grant. Interleave two sessions and verify isolation.
3. W15 starts with search, paged read, draft, send to a test sink and independent lookup. Inject rate limits, duplicate webhooks, timeouts after commit, token expiry, stale cursors, deleted targets and hostile instructions. Reject an extra scope. Capture a redacted transcript and verify the result outside the adapter.
4. Expand across 768 Orcel contracts, 95 n8n MCP operations and the observed 2,573 Composio directory entries. Retain each source revision. Reconcile renamed operations and aliases by semantics, never by a similar name alone. Refresh dynamic catalogs into a new snapshot with added, removed and changed rows. Keep unavailable operations visible with a reason. Do not advertise full coverage without a dated denominator and passing evidence for every in-scope operation.

## Evidence states

Inventory → mapped → fixture passed → isolated provider sandbox passed → live verified. Track read and write separately per provider, tenant type, version, transport, region and operation. A changed schema reopens affected cases. A failed negative test disables the route. Record denied and unsupported cases in the denominator. A fixture cannot promote a live claim.

## Portfolio boundaries

| Owner | Reuse first | Failure drill |
|---|---|---|
| Zain Build | ProjectPolicy and CoreBridgeService, startTurn behind the bridge | Pin repo, base, branch, allowed paths and checks. Change base before dispatch. Require a new review. Return diff digest, test exits and independent status. No implicit push |
| Addat | Registry.Active, EngineBinding.Matches and InventoryClient.BoundHost | Revoke a device during pairing. Reject the old generation on reconnect |
| Orcel | PolicyEngine.authorize, gate_remote and pairing | Transfer foreground focus during input. Pause immediately. No input into the wrong app. Separate isolated seats may proceed |
| Ze | One conversation, task budget, approvals, receipts and evidence | Disable Build and one provider mid-run. Keep unrelated local tasks available and forbid silent model fallback |

Run physical trials separately for each OS and permission mode. Record open, observe, type, send, pause, stop and verify individually. Denied OS permissions must lead to a visible handoff. Never infer iOS control from Android results.
