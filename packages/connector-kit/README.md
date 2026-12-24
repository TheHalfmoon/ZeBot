# W33 offline connector kit

Use synthetic JSON only. Run `node --test acceptance/W33.test.mjs` on Node 26.12.1. The owner provisions one private SQLite path per profile, account and connector, an independently pinned publisher public key, a separate local reviewer private key, trusted time in milliseconds and a synchronous W04 permission check. Do not expose these inputs or review methods to the renderer. The permission callback must check the exact profile, account and resource on every lookup.

1. Generate a release with `generate(name, version, resources, publisherPrivateKey)`. Node Ed25519 signs the exact UTF-8 manifest. The package digest is SHA-256. The runtime enforces canonical JSON, unique URIs, 50 resources, 64 KiB per JSON value and 256 KiB total. It never executes supplied code.
2. Call `connectorKit(config).inspect(release)` and display the immutable digest, issuer, version, resources and permission changes. After explicit review, pass that same ticket to `install`. The local receipt binds profile, account, name, issuer and digest. The owner rechecks both signatures on restart.
3. Use `search(term)` for permitted resource names and `read(digest, uri)` for untrusted plain JSON in a W13 resource envelope. Four reads per fixed second are shared across releases and persist on restart. W13 verifySource independently checks the synthetic invoice bytes. There is no write route or automatic retry.
4. Feed authenticated, scoped deletion metadata to `importDeletion`. Reject unreviewed changes and retain quarantine status for the owner. For rollback use `withdraw(digest)` or `remove()`. Removal blocks reuse and retains local audit data. The store assumes trustworthy storage and cannot detect whole-file rollback. There is no production key provisioning or network registry importer.

## COPY-FIRST · AUTH-1

Verified the following Git blobs against the final SOURCE-LOCK.csv before adapting the local modules.

| Unit | Repository and revision | Path and blob | Use |
|---|---|---|---|
| C44 | TheHalfMoon/Bostan `0b0d7173e653419cb79e87c6c4887b467b7fe587` | ui/src/lib/skill-studio.ts · `63832bea1ff3970c40396a72474604b6fe3c305b` | Reuse W07's viewed-version check for one pending immutable review. [MIT notice](../teach/Bostan-LICENSE.txt). |
| C60 | n8n-io/nod `0e04b9c609823b5c6092ea695623b1bbf8008700` | src/server/app-catalog.ts · `dc6fe1ff8caec9bda8ba21b9186b30fb7c988c30` | Adapt W14 name and numeric version checks. No hosted resolution. Copyright n8n GmbH. [Apache-2.0](../memory/NOD-LICENSE.txt) and [NOTICE](../memory/NOD-NOTICE.txt). |
| C58 | modelcontextprotocol/typescript-sdk `be37b5cdb5842d3ba256162956489f1fdc06ab3a` | packages/client/src/client/client.ts · `f8956c0efa98c2af40471a5b33693c1f1323472b` | SDK only through [W13](../mcp/README.md). |
| C59 | Same SDK and pin | packages/server/src/server/server.ts · `05c977f017907ec5f5da59b94da4b0b7f2d97423` | W13 sources.mjs fixture and independent readback. No SDK source shipment or SDK session in this local test. |
| C69 | modelcontextprotocol/registry `3390d0031e6beb8a924dceecd3c27c39197807fa` | internal/api/handlers/v0/servers.go · `1c16a2477bd1a1cabe291d41c39e24709d381a17` | Interface only. Retain deletion rows from an owner-supplied feed. No upstream code shipped. |

The signing pattern follows W46 witness.ts and the scoped catalog follows W14. The search benchmark covers 250,000 synthetic metadata IDs, one cold build and 100 warm searches. PF07 enumerates a local fixture family only. No public census, external server, sandboxed executable, production marketplace, full P4 qualification or live coverage is claimed. Public redistribution remains held pending unit checks.
