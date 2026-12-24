# W34 offline compatibility packs

Run `node --test acceptance/W34.test.mjs` on Node 26.12.1. Use disposable synthetic accounts and local files only. No HTTP client, credentials, remote connection, third-party runtime or real edit is involved.

## Scope and operation

1. `inventory()` uses W15 to verify the original 22,446 inventory rows and matrix. It adds all 6,766 FP records, including 894 Nod and 3,806 Composio entries. Keep every ID, origin and kind. A SHA-256 digest identifies the exact frozen record. This digest does not establish an executable operation schema. The two direct Nod resources, 158 direct tools and 2,573 directory entries remain reference lists. The four sample app contracts provide eight explicit inventory-to-FP edges through the definition source and direct contract name. Other identities stay unresolved. Shared names alone cannot grant equivalence.
2. An authenticated local owner opens one private W33 kit and one private W34 SQLite file per profile, account, subject and organization. Supply the fixed inventory, trusted current scope, connection generation, signed release digest and clock. Advance the generation on every identity, privilege, route or connection change, including disconnect and reconnect. Use the live W33 permission callback. A display label supplies no authority. Keep these APIs out of untrusted renderer or connector code.
3. Inspect and install a signed W33 local resources/read fixture before calling `refresh()`. The resource `zebot://packs/schema` carries the complete scope, increasing version and up to 100 synthetic declarations. Refresh returns the exact previous and new declarations, retires grants and stores immutable versioned snapshots. Matrix compares every origin ID and digest, keeps unknown exports and unavailable cells, and never grants evidence for a declaration. Search sees only the current permitted fixture. The local owner must supply only permitted operations in each scoped schema.
4. Explicit approval binds one action and event or one two-page local read. A page lookup is a trusted synthetic test callback. The opaque cursor and grant live in memory. Changed account, version, permission or generation blocks use. The only mutation inserts the event into the local receiver table. Its unique key prevents duplicate effects across lost replies, restart and reapproval. The test closes the owner and independently opens SQLite read-only to inspect the result. A redacted receipt records the original binding, operation, release and time. Upstream revocation remains unverified.
5. For rollback disable the owner's connection and disconnect the pack. Restore reviewed declarations as a newly signed higher version through W33, refresh and approve again. Old versions cannot restore a live grant. Preserve receiver records and the owner database together.

W15 summarizes explicit evidence levels independently. The alias test covers one artificial operation. Family probes exercise the local fixture only. Zero historical operations are sandbox or live qualified. The 250,000-ID index measures one cold build and 100 warm searches. Full P4 cold percentiles, external event signatures, real discovery, remote cursors, durable external grants, real account revocation and service readback remain open.

## COPY-FIRST and notices

AUTH-1. Verified Git blobs against final-plan SOURCE-LOCK.csv using the local scan. W15 catalog index `c67c5a68758b51a64c3a401e3006945378994b7e` supplies C60 and C61 and the pinned inventory. Adapted its manifest parser for the four additional fixed files. Reused W33 index `cd7be82956f261e84cd07a6db6ec77ca28ee2ed5` and sandbox `5ddc26dd17ca9d2cc46ff1c2dba492203cda5916` for signing, installation, quarantine, quota, permission checks and the prefix index. Nod copyright 2026 n8n GmbH. Retain the [Apache license](../../packages/catalog/LICENSE.nod), [NOTICE](../../packages/catalog/NOTICE.nod) and [W33 notices](../../packages/connector-kit/README.md). Public distribution remains on hold.

| Unit | Origin and pin | Unit and Git blob | Use |
| --- | --- | --- | --- |
| C60 | n8n-io/nod 0e04b9c609823b5c6092ea695623b1bbf8008700 | src/server/app-catalog.ts · dc6fe1ff8caec9bda8ba21b9186b30fb7c988c30 | W15 loadAppCatalog extraction |
| C61 | Same Nod pin | src/providers/composio/integrations.ts · b28f851a0148ec37e22edf9e498ee9724d964922 | W15 catalogItem extraction |
| C45 | activepieces/activepieces d37c0ab4f0e3c0eb1ccfe1fd2b0a8ad6229ef297 | packages/server/engine/src/lib/operations/trigger-hook.operation.ts · bd51a412448c898284903f949319858296317215 | deferred callback reference |
| C64 | Same Activepieces pin | packages/pieces/community/gmail/src/index.ts · a3c60bbd75a1f804a05f6865949e21f8606f362e | export interface only |
| C65 | n8n-io/n8n fe08365ed4167528b241b542daee3960daf3fc56 | packages/cli/src/modules/mcp/tools/mcp-servers/custom-mcp-server-tools.service.ts · d2cfb9598969d25e1fba7767a8f448fd02652db8 | listing interface only |
| C62 | NousResearch/hermes-agent 2819be45678626c000b584c6755068c55085e5bd | tools/mcp/policy.py · 7546e749acef6d2a722fa0ef80b8836556bfe3c0 | deferred retry reference |
| C66 | andrewyng/openworker 5cc16c23c8dd9f196f26d341b825fac956fc9e7a | coworker/mcp/tools.py · cadec8f7099ad6e9ac2e55150bcf145e94e4f101 | deferred name collision reference |
| C70 | modelcontextprotocol/servers 27190e142ff46b7795382ebdb54bff916d751726 | src/filesystem/index.ts · 227891ed53f77d2f1f44d1129de1ad90ff96b67f | deferred path reference, HEAD-named directory matched by blob |

No interface-only or deferred unit source is shipped.
