# Architecture evidence review · EGM 9

All three reviewers confirmed the assigned resources and lines 49–67 of the revised vision. This is a paper review of assumptions, with no runtime evaluation.

|ID|Severity and target|Challenge|
|---|---|---|
|R1|Major · Application evidence and Decision and evidence rules|Approval needs the same device, application, account and target at execution. A missing lookup must leave delivery unresolved.|
|R2|Major · Decision and evidence rules|MCP or an agent can disclose data before a write. Bind every delegated read and transfer, including captured screen content.|
|K1|Blocker · Application evidence|The initial packet lacked the source annex. V2 C66 covers a different OpenWorker component. PocketPal was absent. Include exclusions, dependencies, notices, tests and fallback criteria. The reviewer could not verify the donors from the text alone.|
|K2|Major · Application evidence|A server identifier can survive a destination change. Bind credentials and pending work to subject, provider, endpoint and profile version.|
|T1|Major · Decision and evidence rules|Define the primary outcome, named baseline and inconclusive result.|
|T2|Nit · Application evidence|Use source-level observations instead of implying demonstrated quality.|
