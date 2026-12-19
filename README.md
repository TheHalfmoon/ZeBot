# ZeBot

ZeBot is the personal assistant for Zain. The goal is to let people start a task in one conversation, coordinate specialist bots across their own devices, and check the result without chasing progress across different apps.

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
