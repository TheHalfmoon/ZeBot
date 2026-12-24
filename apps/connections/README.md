# W14 owner connection center

Use connectionCenter only inside the trusted owner. Supply one authenticated W04 access object per account, a dedicated loopback W13 peer, a token revocation callback and reviewed catalog metadata. Search returns matching regional summaries, including destination kind, broker choice, exact endpoint, account ID, status and version. The label is never an identifier. The manual endpoint must already match the provisioned peer. W13 enforces the loopback transport boundary.

Inspect a selection containing id, broker and endpoint. The owner presents the returned catalog and requests an explicit decision for one URI. Approve consumes the review ticket. Read rechecks W04 and the resource catalog through connectAuthorized. Only the selected plain string is returned as untrusted data. Probe repeats modern discovery on a new authenticated session and compares the full catalog. Failure drops consent. Inspect again to review the replacement. Revoke fences outstanding work immediately, closes only that channel, evicts the private catalog and calls the account's revoker once. Close revokes all entries supplied to this center, so supply only dedicated credentials.

Use the staged SDK from [W13](../../packages/mcp/README.md) and run `node --test acceptance/W14.test.mjs`. The independent loopback observer holds two replies and includes a private cursor. The synthetic credential lifecycle models an expired or revoked account. No external OAuth exchange, arbitrary remote endpoint, production broker, provider mutation or deployment is qualified.

## Source adaptations

n8n-io/nod 0e04b9c609823b5c6092ea695623b1bbf8008700, copyright n8n GmbH, [Apache-2.0](../../packages/memory/NOD-LICENSE.txt), [NOTICE](../../packages/memory/NOD-NOTICE.txt). Checked these Git blobs against the locked files.

| Unit | Path | Blob | Adaptation |
|---|---|---|---|
| C60 | src/server/app-catalog.ts | dc6fe1ff8caec9bda8ba21b9186b30fb7c988c30 | loadAppCatalog name validation and restricted numeric release version |
| C61 | src/providers/composio/integrations.ts | b28f851a0148ec37e22edf9e498ee9724d964922 | ownedAccount identity and owner check against W04 |
| N02 | src/providers/discovered/remote.ts | fe76e355dd57c3829c589ab36b4099d879dc3bd0 | Existing W13 transport and bounded discovery, isolated per account |
| E07 | src/web/components/manual-mcp-dialog.tsx | 820e0852c2768d5853c5cc77301b6f666143bab1 | ManualMcpDialog single pending submission and abort before release |
| E08 | tests/integrations.test.ts | 85d33c3caad92100af7058e0c45f761d8b8774ad | Matching owned saved account state, adapted to same-label W04 subjects |

C58 and C59 use the approved MCP TypeScript SDK at be37b5cdb5842d3ba256162956489f1fdc06ab3a through W13. The test adapts W13.rollback's modern server/discover responder, W13.authority's owner setup and W13-peer's authenticated local HTTP test boundary.
