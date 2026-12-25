# XBot · master plan V4

**Product and engineering handoff • planning only • 25 December 2026**

The product starts as one personal assistant. Add agents when the work benefits from a team. Each agent can have its own API accounts, models and installed local alternatives. A person can ask them to discuss, challenge evidence, preserve a deliberate exception and return one reviewable decision. The user controls spending, disclosure and action.

### Where to start

- [Founder questions and answers](EXECUTIVE-DECISIONS.md) · [vision](PRODUCT-VISION.md) · [operating brief](FOUNDER-MANDATE.md) · [current engineering truth](CURRENT-STATE.md) · [readiness](READINESS.md)
- [Choose models, providers and accounts](AGENT-STUDIO.md) · [discussions and councils](AGENT-ORCHESTRATION.md) · [all 43 existing templates](ASSISTANTS.csv) · [user journeys](USER-JOURNEYS.md)
- [Desktop](DESKTOP.md) · [phone](MOBILE.md) · [screen inventory](SCREEN-INVENTORY.csv) · [design](DESIGN-SYSTEM.md) · [voice](VOICE.md) · [memory](MEMORY-AND-CONTINUITY.md)
- [Connect](ACCOUNT-CONNECTIONS.md) · [provider cells](CONNECTION-MATRIX.csv) · [MCP](MCP-AND-CONNECTORS.md) · [XBrowser](XBROWSER.md) · [Research](RESEARCH.md)
- [Devices](XDEVICES.md) · [orchestration](MULTI-DEVICE-ORCHESTRATION.md) · [platform capabilities](PLATFORM-CAPABILITIES.csv) · [Autopilot](AUTOPILOT.md) · [Wallet](WALLET.md) · [Zain Build](ZAIN-BUILD-INTEGRATION.md)
- [Competitive intelligence](COMPETITIVE-INTELLIGENCE.md) · [Instinct](INSTINCT-STUDY.md) · [Orca and Hermes](ORCA-HERMES-STUDY.md) · [feature evidence](COMPETITIVE-FEATURES.csv) · [coverage](COVERAGE.csv)
- [Architecture](ARCHITECTURE.md) · [alternatives](ARCHITECTURE-OPTIONS.md) · [authority and API](API-CONTRACTS.md) · [schema](DATA-MODEL.md) · [data migration](MIGRATION.md) · [brand](BRAND-MIGRATION.md) · [decisions](DECISION-LEDGER.md)
- [Founder repositories](FOUNDER-REPOSITORIES.md) · [Golam analysis](GOLAM-DEEP-REVIEW.md) · [source registry](SOURCE-REGISTRY.csv) · [reuse decisions](COPY-FIRST-MATRIX.csv) · [pins](SOURCE-LOCK.csv) · [rights](SOURCE-RIGHTS.md)
- [Orders](WORK-ORDERS.json) · [dependencies](DEPENDENCIES.json) · [critical path](CRITICAL-PATH.md) · [parallel execution](PARALLEL-EXECUTION.md) · [requirements](REQUIREMENTS.csv) · [trace](TRACEABILITY.csv) · [gaps](GAPS.csv)
- [Acceptance](ACCEPTANCE-SCENARIOS.json) · [performance](PERFORMANCE-BUDGETS.md) · [test strategy](TEST-STRATEGY.md) · [qualification](QUALIFICATION.md) · [risks](RISK-REGISTER.md) · [premortem](PREMORTEM.md)
- [Drift and EGM](EGM-REVIEW.md) · [independent review](INDEPENDENT-REVIEWS.md) · [offline validator](validate.py) · [inactive engineering prompt](IMPLEMENTATION-PROMPT.md)

### Reading the registers

All paths to code refer to the baseline engineering tree unless a pin says otherwise. [Baseline manifest](BASELINE.json) contains branch tips and frozen input digests. [Mandate index](MANDATE-INDEX.csv) locates founder topics. V4 preserves original fields even where they express superseded assumptions. Historical dispositions describe source material. Use the execution ledger and its amendments for status, the decision ledger for forward design, and the current founder mandate for authorization.

Order X01 and legacy comparison case X01 occupy different namespaces. V4 scenarios carry a V4- prefix. Join requirement → order and case independently. A cross-cutting test may belong to a different order. White-space separated target paths on new orders indicate a set. Source keys resolve to the registry and lock by id. Original point estimates are not interchangeable with new engineer-weeks. A physical pass, synthetic pass, plan check and permission to ship are separate decisions.
