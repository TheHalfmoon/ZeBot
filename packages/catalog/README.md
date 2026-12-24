# W15 offline catalog

Run `node --test acceptance/W15.test.mjs` with Node 26.12.1. The fixture creates disposable Ed25519 keys and local pages. No network, host credentials or upstream runtimes are used.

`materializeInventory()` reads seven LF-normalized SHA-256 pinned manifests under docs/zebot. Each I identity retains the source record, matrix evidence key, translation proposals, applicable static piece names and n8n scopes. See [connection trials](../../docs/zebot/master-plan-v1/connection-trials.md). Native profiles and hosted counts remain separate because neither file carries I identities. A missing operation version stays null. Counts group by source and kind. No family has an authorized account export or independently graded operations here. Full-source and eligible version totals remain unknown. W34 owns further FP joins.

`SignedCensus` is an in-memory offline fixture. Supply the trusted public key and a binding that identifies the account, tenant, permissions, route, region, plan and schema. Sign the domain-separated ordered page digests with the terminal signature field excluded. The fixture uses JSON field order as supplied. Use a single binding per instance and revoke it on permission changes. A failed scan leaves the last good snapshot available for audit and suspends search. Resume with the missing page against the same context or restart from page zero. A newly signed complete scan restores search. The reviewed ID-to-version map must come from the caller's authorization policy. Search returns up to twenty summaries in manifest order. No execution, retry, credential broker or persistent snapshot store is provided.

Each page carries a positive signed integer `revision`. Within the lifetime of one census, the first accepted walk fixes the filter and subject class. Each completed replacement needs a higher revision and a new snapshot ID. Resume uses the original pending context and revision. Revocation permanently closes the instance. Provision a new authorized binding for a different permission context. This in-memory fixture has no cross-process freshness guarantee.

`eligibleRows` counts included source identities. Aliases may refer to the same operation, so `eligibleOperationVersions` remains null until mapping. `summarize` counts already graded canonical operation versions per level and separately counts distinct operation and binding pairs in `variantProofs`. It does not issue proof. The 250k test measures first and warm queries on an already loaded index. Production cold-start percentiles, connector probes, throttling, effect readback, alert latency and independent release review remain unqualified.

## AUTH-1 provenance

Git blobs were checked against the final-plan SOURCE-LOCK.csv using the local D:/ZeBot-Astra/scan tree. C65 and C69 came from HEAD-named directories with matching file blobs. C60 and C61 are modified extracts in index.ts. C60 narrows real-path containment to pinned files. C61 retains lowercase slug validation without the SDK, account routing, fallback listings or network code. Nod copyright 2026 n8n GmbH. See [Apache license](LICENSE.nod) and [upstream notice](NOTICE.nod). Speech components described in the upstream notice are absent. Public redistribution remains on hold pending component checks. No source from interface or deferred units ships here.

|Unit|Use|Origin and commit|Path and symbol|Git blob|
|---|---|---|---|---|
|C60|EXTRACT|n8n-io/nod @ `0e04b9c609823b5c6092ea695623b1bbf8008700`|src/server/app-catalog.ts · loadAppCatalog|`dc6fe1ff8caec9bda8ba21b9186b30fb7c988c30`|
|C61|EXTRACT|n8n-io/nod @ `0e04b9c609823b5c6092ea695623b1bbf8008700`|src/providers/composio/integrations.ts · catalogItem|`b28f851a0148ec37e22edf9e498ee9724d964922`|
|C62|DEFER|NousResearch/hermes-agent @ `2819be45678626c000b584c6755068c55085e5bd`|tools/mcp/policy.py · classify_retry_safety|`7546e749acef6d2a722fa0ef80b8836556bfe3c0`|
|C63|DEFER|stablyai/orca @ `722a7adc9dba4f39e99c08256b2c108075e22e20`|mobile/src/bots/tools/bot-tool-operations.ts · botToolsListRead|`6e7896bb0e001aed56ed62efc5c57810b53267e5`|
|C64|INTEGRATE|activepieces/activepieces @ `d37c0ab4f0e3c0eb1ccfe1fd2b0a8ad6229ef297`|packages/pieces/community/gmail/src/index.ts · gmail|`a3c60bbd75a1f804a05f6865949e21f8606f362e`|
|C65|INTEGRATE|n8n-io/n8n @ `fe08365ed4167528b241b542daee3960daf3fc56`|packages/cli/src/modules/mcp/tools/mcp-servers/custom-mcp-server-tools.service.ts · listServersInput|`d2cfb9598969d25e1fba7767a8f448fd02652db8`|
|C66|DEFER|andrewyng/openworker @ `5cc16c23c8dd9f196f26d341b825fac956fc9e7a`|coworker/mcp/tools.py · build_callables|`cadec8f7099ad6e9ac2e55150bcf145e94e4f101`|
|C67|DEFER|openclaw/openclaw @ `1fa1777df0d8b1372545b56ba29b2211be4ac738`|extensions/mcp-relay/index.ts · register|`6a73ffb587d79093211a97f82d3fe092ccc3c468`|
|C69|INTEGRATE|modelcontextprotocol/registry @ `3390d0031e6beb8a924dceecd3c27c39197807fa`|internal/api/handlers/v0/servers.go · RegisterServersEndpoints|`1c16a2477bd1a1cabe291d41c39e24709d381a17`|

Recheck blobs, review license and dependency changes, and rerun parity and acceptance checks before updating pins. Revert the pin set together with its reviewed inputs to roll back. Keep a failing revision quarantined.
