# Agent Studio · choose a model per person and purpose

### Connect once, assign deliberately

1. From Chat choose the assistant name → New agent, duplicate one of the [43 editable templates](ASSISTANTS.csv) or describe a role. Parse natural language to a **disabled** draft. Preview purpose, inputs, deliverables, boundaries and one example refusal. Templates carry no credentials or grants. No fixed limit on saved agents. Page results and enforce storage, memory, thermal, concurrency and spending limits at run time.
2. In Connections → AI providers, choose a vendor or On this device. Add a named connection such as Work A, Personal A or Studio B. Display account hint, endpoint origin, region, billing party, privacy terms, renewal, last probe and permitted agents. Separate developer API billing from a consumer subscription. Connect through an official grant or an explicitly supported API-key field in a trusted native settings sheet. Never paste a key into chat. Store only an opaque OS-vault reference at the owner. On a platform without a qualified vault, allow session-only supported local use or block.
3. Discover model IDs for the **specific** account and endpoint. Merge a reviewed provider catalog with the returned subset. Allow a manual deployment ID only with validation. Show context, modality, tool, structured output, streaming, languages, locality, measured latency, price date and confidence. A successful list is no proof of inference. Use an explicit sample test for each required capability. Distinguish unavailable, denied, stale, unsupported, offline, needs download and unpriced.
4. Assign an ordered set of routes per agent, with one active route per task stage. Different roles may share a connection through distinct explicit grants. One agent can use several providers for different purposes. Never inherit the owner's entire library. Override once in the composer or persist as default. Show what history would move and ask before crossing account, endpoint, model, region or local/remote boundary. Default fallback is **pause**. A preapproved alternative is valid only within the exact audience, data, spend and capability envelope, with no ambiguous prior call.
5. Save after a cost and permission preview. Test without private history. Rotate one credential generation, revoke a single agent or disconnect the whole account. Show affected tasks first. Effective revocation is immediate locally. Reconnect by official flow and review the waiting delta. No automatic transcript replay.

### Concrete configuration for the four-route trial

|Agent|Connection and selection|Input|Can do|
|---|---|---|---|
|XBot chair|Provider A / Personal / model M|Public briefs plus approved summaries|Synthesize and return dissent|
|Chief of Staff|Provider A / Work / same model M|Project scope only|Plan, delegate within project|
|Secretary|Provider B / Scheduling / model N|Approved availability blocks|Draft calendar options only|
|Custom analyst|This PC / local runtime / installed model L|Private invoice|Calculate locally and release only an approved total|

These symbolic model IDs make account collisions testable. Neither an identical display name nor a common vendor implies one account. The same user may add a third API connection tomorrow without migrating agents. A valid Google Calendar connection provides no Google model grant.

### Provider breadth and feasibility

|Route candidates|Discovery and transport proposal|Enable only after|
|---|---|---|
|[OpenAI](https://platform.openai.com/docs/api-reference/models), [xAI](https://docs.x.ai/), [Mistral](https://docs.mistral.ai/), [OpenRouter](https://openrouter.ai/docs), [DeepSeek](https://api-docs.deepseek.com/)|Separate approved origins and dialect profiles. Models list where offered. Negotiate Responses or chat independently. Aggregator downstream vendor and retention must be pinned.|Per-account entitlement, price and egress verification. Disable opaque downstream failover.|
|[Anthropic](https://docs.anthropic.com/en/api/messages), [Gemini](https://ai.google.dev/api/models)|Native Messages or generateContent adapter. Map system instructions, part ordering, finish reasons, tool proposals, cached and thinking usage separately.|Golden response, streaming cancel, safety refusal, usage, Unicode, bounded context and missing-tool traces for each model.|
|Azure OpenAI, Bedrock, Vertex AI|Qualified enterprise adapters, tenant deployment inventory and regional SDK identity. Never infer public model URLs.|Administrator approval, region, exact deployment ID, audience and private networking.|
|[Ollama](https://docs.ollama.com/api/tags), [LM Studio](https://lmstudio.ai/docs/developer)|Reuse packages/teams/local.mjs models and generate. Discover installed models and verify host, loaded weights and no relay. Distinguish default and isolated Ollama ports.|User-started service, offline network observer, approved model license and machine fit. Loopback alone cannot certify offline.|
|llama.cpp, vLLM and owner-provided compatible servers|Versioned, explicitly enrolled endpoints. Treat non-device LAN inference as remote. Reject unapproved destinations and redirects.|Conformance and identity for each dialect, tool subset and network boundary.|
|On-device phone|PocketPal P03 selection patterns plus approved platform runtime candidates. User chooses download, storage and power envelope.|Native proof, model redistribution and actual device fit. Retain structured offline tasks without weights.|

These are targets. A provider row never enables a model. Do not hard-code a current bestseller. Revalidate list, exact pricing units and commercial terms before admission. Default to no paid requests. A local model is selected by installation ID, digest and quantization. Show memory estimate including KV cache, queue when occupied and offer a smaller installed model only through review.

### Role editor

Basics covers name, icon, role, personality, editable instructions, preferred language and voice. Knowledge covers private memory, temporary context, project, collections, TTL and export. Tools covers skills, MCP operations, authorized service accounts, browser partition and enrolled devices. Limits covers schedule, child roles, call count, time and budget. Preview lists effective intersections and denied fields. Save by revision. Archive removes new assignments, stop fences active work, delete previews dependent tasks and memory. Show a reversible role-only export without model labels, instructions, sensitive names or grants by default.

Reuse packages/report/templates.js brief, packages/teams/providers.ts authenticatedPreferences and desktopProviderEditor, packages/providers/routes.ts, packages/teams/accounts.mjs, packages/policy/keyring.ts and packages/teams/reserve.ts. Compare Gomri discovery only as a fallback. The current desktop allowlist is intentionally local. Bridge it through X01–X04, keep the tested local adapter and fail closed on unsupported dialects.

## A council the user can configure

In Agents → New team, select a research agent using a Gemini account, a critic using a Claude account, and a local analyst using an installed Qwen or Llama model. Choose a separate OpenAI account as nonvoting chair. These are illustrative model families, conditional on actual model discovery and grants. Show all four account chips before execution. Let the analyst have a second, explicitly authorized writing route for public briefs while leaving invoice analysis local only. Let the chair and another agent use the same approved API account under separate caps. Selecting the same model ID on two accounts must still produce two different bindings.

In Chat the user says “Discuss the two offers. Challenge the delivery estimates, keep my margin private and show where you disagree.” Show the release card with two public offers and no private row. Offer a local precheck. The user approves a seven-call two-round plan. The local analyst's unapproved content stays on the device. The chair receives only allowed findings. If the user declines sharing the total, display a private side result visible only to the owner. A chair cannot claim knowledge of the excluded total. When the critic times out show its missing seat, spent and held amounts and the next valid recovery. Let the user join by voice or text, request one targeted question or close without acting.

### Selection and spending algorithm

Resolve a one-run override before the agent's stage binding, then its explicit default. No valid binding means ask, without substituting the global account. Filter by current grants, model and endpoint revisions, native support, modality, data locality, context and availability. Pin the chosen tuple for the entire stage. Save cost in integer micro-units per currency. Round each billable category conservatively using its published unit size. Reserve the upper bound on input, output, tools, media and any approved fixed fees across all ancestors in one transaction. Unknown paid rates or unbounded output block the quote. Never add different currencies without a separately approved rate. Settle on trustworthy provider usage and release only known unused capacity. Show unresolved charges as held.

An illustrative fixture with three voters at 12, 15 and 0 micro-units per call and one chair at 20 reserves 74 for two rounds. Reject a cap of 73 before dispatch. At exactly 74 accept, and preserve the 15-unit hold after an unknown critic outcome. Requote a full extra round at 101 total. These are synthetic values, never provider prices. Reuse C11 and ZE13, then compare with an independent sum. Before a hosted launch run the [original four-profile gate](../../zebot/execution/supplemental-orders.json) on Windows, macOS, Linux, Android and iOS. Report every unsupported platform separately.
