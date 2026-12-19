# ZeBot

ZeBot is a personal AI assistant for desktop and phone. People talk to **Ze** by text or voice, delegate tasks to specialist bots and check results in one conversation. Both apps are primary ways to use Ze.

## Product direction · 20 December 2026

**Ze and Zain Build** are separate products in the same ecosystem. Ze handles everyday requests. When a request includes programming, Ze routes the authorized coding work to Zain Build and brings progress, changes and test results back to the original conversation. The user can keep working in Ze without installing Build. If Build is unavailable, show which step is waiting and let unrelated tasks continue.

**Product references.** Use Grok Bot and Dots to study the everyday assistant experience. Use the Grok Bot and Grok Build pairing as the reference for the relationship between Ze and Zain Build. Study OpenBot, Nod, Orca, Hermes and other candidates for reusable features. Select components through the copy-first review. No single donor dictates Ze's product identity, interface or runtime.

### Acceptance criteria added after V2

Apply these criteria alongside the frozen V2 plan. The mobile companion scope in W35 covers pairing only as one part of the full phone experience.

- **W06, W30, W35** — On a fresh phone with no paired computer or Build installation, start a conversation, choose a bot and complete a supported task using an available model or local capability. Repeat on desktop with no paired phone. Make device and provider requirements visible before dispatch.
- **W08, W20, W44** — Start by voice on one device, correct the request by text on another linked device and verify a single result in the same thread. Test both directions in Arabic and English. Each app must support starting, inspecting and stopping work within the permissions of its platform.
- **W18** — Ask Ze to summarize a report and fix a bug in a selected project. Only the authorized engineering context goes to Build. Verify the summary still arrives if Build disconnects, then reconnect and verify one coding task and one result.
- **W09, W19, W46** — Pairing enables cross-device access. It does not silently move ownership. Overnight work still requires acknowledgement from the selected always-on device. Warn and defer when it is unavailable.


**Status** · Design and research. This repository does not yet contain a runnable release.

## Final engineering plan

Start with [ZeBot master plan v2](docs/zebot/master-plan-v2/README.md), [architecture](docs/zebot/master-plan-v2/design_draft.md), [46 engineering orders](docs/zebot/master-plan-v2/WORK-ORDERS.json) and [implementation prompt](docs/zebot/master-plan-v2/IMPLEMENTATION-PROMPT.md).

Run `python -I docs/zebot/master-plan-v2/validate.py` for the complete offline planning audit. [Readiness and risks](docs/zebot/master-plan-v2/readiness.md) distinguish an engineering start from integration and release.

## Earlier planning records

[Engineering handoff](docs/zebot/implementation-v1/README.md) | [29 work orders](docs/zebot/implementation-v1/work-orders.md) | [First offline trial](docs/zebot/implementation-v1/first-slice.md) | [Implementation prompt](docs/zebot/implementation-v1/IMPLEMENTER.md)

Run `python -I docs/zebot/implementation-v1/check.py` to verify the handoff and discovery snapshot.

[Read the ZeBot master plan](docs/zebot/master-plan-v1/README.md) · [Planning records](docs/zebot/planning-records/README.md) · [Astra brief](docs/zebot/planning-records/astra-brief.md)

The first discovery checkpoint covers 19 user journeys and 22,446 inventory records. The owner accepted the concept brief and selected further refinement. The host decision remains open. No live connector has been qualified.

| Topic | Documents |
|---|---|
| Architecture and competition | [Options](docs/zebot/master-plan-v1/options.md) · [Competitive study](docs/zebot/master-plan-v1/competition.md) |
| MCP and integrations | [Connections](docs/zebot/master-plan-v1/connections.md) · [Trials](docs/zebot/master-plan-v1/connection-trials.md) |
| Prior work and verification | [Evidence index](docs/zebot/planning-records/evidence-key.md) · [Requirements](docs/zebot/master-plan-v1/requirements.csv) · [Gates](docs/zebot/master-plan-v1/gates.csv) |

Run `python -I docs/zebot/master-plan-v1/validate.py` from the repository root to verify the discovery snapshot.

## What we are designing

- A main conversation with a Chief of Staff and specialist bots. Each bot can use a different model and a separate set of permissions.
- Voice and text in Arabic and English, with a clear way to interrupt, review or take over.
- A connection manager for Model Context Protocol (MCP) servers, applications and workflows.
- Automatic handoff of engineering tasks to Zain Build, followed by a reviewable change and test results.
- Reusable skills, background tasks and a single inbox for decisions.

The design prioritizes local execution, explicit access to data and devices, and verifiable outcomes. Integration availability and platform support will be documented as they are tested.
