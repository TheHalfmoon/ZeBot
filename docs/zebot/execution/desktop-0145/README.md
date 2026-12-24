# Windows portable 0.14.5-dev

[Product revision](https://github.com/TheHalfmoon/ZeBot/commit/952a0fb4664599239fb67134eb61b26dd6b49dd8) · [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51400733356) · [Build instructions](../../../../tools/portable/README.md) · [20 SDK checks](mcp.txt)

The runner checked all 2,423 manifest hashes, then exercised five consecutive launches against a disposable Windows profile. The [Connections receipt](chat-connections.json) includes a [source table](chat-connections-source.png), followed by the [verified total](chat-connections-result.png), cancellation, revocation and reconnect. The three invoice rows calculate to SAR 120.05 after discounts. Using resources/read requires its own authorization separate from tools/call on the owner path. The synthetic desktop session requires explicit consent for access to these three bundled invoices. It cannot open arbitrary paths.

The [W13 notes](../../../../packages/mcp/README.md) describe reuse of peer.mjs, connectionSlot, W04 grants and W06 byte validation. Reproduce with the staged SDK using node --test --test-concurrency=1 "acceptance/W13*.test.mjs". Independent review led to denying the excluded fixture on both tool and resource paths in the direct policy test. Staged tests include cancellation, revoked consent, a different URI, altered bytes and cross-operation denial.

[First use](chat-first.json) · [Reopen](chat-reopen.json) · [Transfer](chat-deleted.json) · [Resume](chat-resume.json)

This build does not qualify hosted connectors, production identities, device transport or general MCP coverage.
