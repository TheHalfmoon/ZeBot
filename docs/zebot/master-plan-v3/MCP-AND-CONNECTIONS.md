# Connections start with an outcome

“Find the invoice on my work account.” Search authorized verbs first. Offer “Search mail · Work · organization …42 · read only”. A second account with the same display name shows its service, organization, masked stable subject and last verified access. If disconnected, show which intermediary will process the query, which data it receives and whether the user can choose a direct path. Explain permission in the user's language. Keep protocol names in details.

## Frozen discovery and current limits

The [direct ledger](https://github.com/TheHalfmoon/ZeBot/blob/5896a78dceee5bc40c19155752a9015e272bafe3/docs/zebot/execution/nod-direct.csv), [app manifests](https://github.com/TheHalfmoon/ZeBot/blob/5896a78dceee5bc40c19155752a9015e272bafe3/docs/zebot/execution/nod-apps.json), [public toolkit index](https://github.com/TheHalfmoon/ZeBot/blob/5896a78dceee5bc40c19155752a9015e272bafe3/docs/zebot/execution/composio-public.csv) and [earlier reconciliation](../product-review/REVIEW.md) remain the accountable baseline. Account-specific operation counts are unknown. Tools named in a public index cannot establish authorization.

|Nod path|Inventory|Unanswered question|
|---|---|---|
|Linear|10 tool names. Only list_issues has contract evidence. Nine evaluation-only names.|Create and update project requirements have no demonstrated write mapping. A listing operation cannot fill that gap.|
|n8n|68 tool names and two resources. Example get_workflow_details.|Check instance version, owner, protected mode and workflow exposure. n8n://instance/context and n8n://agents/reference are resources.|
|Notion|68 tool names, including notion-search. [Client aliases](https://developers.notion.com/guides/mcp/tools-faqs.md) include search and fetch.|Preserve raw and client schemas. Keep notion-ai-search distinct. Never infer alias equivalence from a similar name.|
|Qontext|12 tool names including retrieval-tool.|Keep send_feedback an independent explicit choice because it conveys a reference.|
|Composio|2,573 candidate listings including seven fallbacks and one excluded legacy entry. 1,158 detailed tool names and 75 triggers from ten pages. Total 3,806 records.|The public snapshot advertises 146,385 tools and 740 triggers, with 2,563 listings outside the ten detailed pages. Filter authentication, native status, version and actual account before even estimating reach.|

Direct total 158 named tools and two resources. Nod also has 714 behavior variants, nine broad capabilities, four definitions and seven fallback records. The same service can appear directly and through a broker. Gmail, Calendar, Drive, Docs, Sheets, Slack and Outlook are fallback candidates. Linear, Notion and Sentry complete the ten detailed public pages. The excluded slug is notion_mcp. The historical 22,446 V2 rows and 768 Orcel contracts have different units. Neither number should appear as a live count.

## How to preserve coverage without false certainty

1. Identify publisher, origin, route, broker, tenant, issuer, subject, client, protocol version, scopes, region and entitlement. Distinguish disconnected, unavailable and explicitly unsupported. Never enumerate private accounts for this research.
2. In a future separately authorized comparison, enumerate tools, resources, templates and prompts to the final cursor. Record schema, raw name, digest, aliases, operation purpose, read versus mutation, event support and date. Treat a failed or repeated cursor as incomplete. Refresh on list change, token rotation and expiry. Before a consequential call recheck the current version even if no event arrived.
3. Validate read, draft, write, subscribe, cancel, repeat and revoke independently. A single tool can expose several destinations. Inspect the enabled workflow version and consequential steps. If scope or destination changes hold it. Authenticate events, recognize edits and duplicates, show missed intervals. Do not retry a non-idempotent write after a lost response without final lookup.
4. Disconnect locally first and block queued, cached and delegated use. Expose upstream revocation pending if needed. “Disconnected here. Work service confirmation pending. Personal remains connected.” A receipt retains action, time, masked principal and status only where allowed. No old output after access loss.
5. Report per account and client the denominator and counts of listed, eligible, implemented, fixture-checked, sandbox-confirmed, live-confirmed and revoked operations. Maintain separate trigger and resource registers. Include drift, unsupported, missing, failed and unauthorized cases. A directory hit never earns operational credit. No new qualifications were observed.

## Choice of route

Use Nod C60/C61 for catalog and filtering, N02 as a transport candidate and C58/C59 for negotiated MCP behavior. Hermes C62 is a retry classification reference. Do not give a model authority to declare a mutation safe to replay. Orca C63 is a reference for tool configuration, never proof of inherited access. An incoming Ze server should start disabled, require a separate named client and expose only the selected actions and records. A generic HTTP or CLI definition remains its own route.

|Alternative|When it may win|What would invalidate it|
|---|---|---|
|Native API or direct MCP|Few intermediaries and reliable account-specific final reads|Unknown final state, missing permission controls or expanded data transfer|
|Composio or [Pipedream](https://pipedream.com/docs/connect/mcp)|Simpler hosted authorization and wider coverage|User does not approve the intermediary, custody, cost or regional path|
|[n8n human review](https://docs.n8n.io/advanced-ai/human-in-the-loop-tools/) or [Make](https://help.make.com/make-ai-agents-new)|Existing reviewed workflow and event history|Independent worker can act after revocation or change destination behind one approved action|
|Activepieces or other supplied pieces|Permitted, reviewed operation and pinned dependencies|Separate enterprise terms or unaudited component closure|
|Zapier, Bardeen, enterprise Copilot Studio|Incumbent already serves an organization or narrow task|Missing eligibility or contractual restriction|
|Manual link or export|No supported executable path|Never label manual completion as an integrated Ze action|

Grok Bot documents UI-specific resource reading, prompts not exposed and subscriptions or MCP events unsupported at inspection. Do not collapse embedded UI, model-visible tools, resources, client elicitation, notifications and webhooks into one checkbox. Every client needs its own observed support. Keep all unknowns visible.
