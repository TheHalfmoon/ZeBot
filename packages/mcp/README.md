# W13 owner session

Use the [isolated SDK stage](../../tools/intake/mcp-sdk/README.md). Set ZEBOT_MCP_STAGE to its absolute directory in the trusted owner environment and run `node --test acceptance/W13.test.mjs`. With no stage configured these tests explicitly skip.

session.mjs adapts connectRemoteMcp, withRemoteMcp and the bounded cursor loop from [Nod remote.ts](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/providers/discovered/remote.ts), blob fe76e355dd57c3829c589ab36b4099d879dc3bd0. Copyright 2026 n8n GmbH. Retain the [Apache license](../memory/NOD-LICENSE.txt) and [notice](../memory/NOD-NOTICE.txt).

Keep separate clients per owner session. Restrict transport to the inert stdio fixture or an owner-provisioned loopback Streamable HTTP endpoint with a short-lived token. Disable redirects, automatic fallback and application-level retries. Enforce per-page limits, separate resource, tool and prompt names, require exact permission checks before invocation and before returning data. The fixture serves synthetic content only. Never trust returned text as instructions.

This diagnostic path carries no user data. A trusted owner must supply the endpoint, credential, stage and policy. Live adapters, production gateway exposure, OAuth, hostile-peer containment and recovery after real network loss need separate qualification.

Use connectionSlot for explicit replacement. A failed connection clears the slot, aborts outstanding calls and destroys the old catalog. Reconnection requires a new authorization callback and repeats discovery. Do not retry an uncertain write.
