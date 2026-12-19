# ZeBot · final engineering plan

**Decision** · Start future engineering at W01. Build a standalone local assistant from the tested parts of Zain, backed by one workspace owner. Use Orcel for native controls and Addat for device binding. A versioned adapter routes scoped programming work to Zain Build. W02 measures the host alternatives before permanent packaging. ZeBot remains usable without Build, a cloud account or a paid service.

**What a user should experience** · Ask Ze for a report, approve a recurring task from either view, close the UI and later open the checked result. If an action might already have happened, Ze shows the uncertainty and prevents a duplicate. Arabic, English and mixed conversations follow the same controls. Overnight work needs an acknowledged personal host. ZeCard starts in simulation.

## Start here

1. Read the [formal design and ownership decisions](design_draft.md), [engineering sequence](engineering.md) and [complete implementation prompt](IMPLEMENTATION-PROMPT.md).
2. Follow [work orders](WORK-ORDERS.json), [file operations](FILE-PLAN.csv), [dependencies](DEPENDENCIES.json), [acceptance scenarios](ACCEPTANCE-TESTS.json) and [release criteria](RELEASE-GATES.json).
3. Before any import consult [copy-first decisions](reuse.md), [source census](SOURCE-MANIFEST.csv), [component-level pins](COPY-FIRST-MATRIX.csv) and [historical evidence](../planning-records/README.md).
4. Inspect [requirement traceability](REQUIREMENTS-TRACEABILITY.csv), [feature routes](FEATURE-MATRIX.csv), [Goldfish findings](REVIEW-FINDINGS.json), [review synthesis](review/consolidated_review_report.md) and [readiness audit](readiness.md).

Run the offline audit at repository root with Python 3.11 or newer.

~~~sh
python -I docs/zebot/master-plan-v2/validate.py
~~~

The audit also runs the older checks. Their messages describe the historical snapshots. This package supersedes their pending planning and sequencing decisions. It preserves the [approved directions](../implementation-v1/concepts_brief.md), [first synthetic experiment](../implementation-v1/first-slice.md), [intake map](../implementation-v1/lineage-map.csv), all earlier evidence limits and all unqualified release gates. The founder delegated routine decisions. No per-section founder review or production authorization is implied.

## Guide to the consolidated brief

| Requested chapters | Deliverable |
|---|---|
| 00–03 summary, vision, architecture and decisions | This page and [formal design](design_draft.md) |
| 04–07 reuse, research, competition and requirements | [Source analysis](reuse.md), [competitors](COMPETITOR-MATRIX.csv) and [features](FEATURE-MATRIX.csv) |
| 08–11 structure, runtime, bots and knowledge | [Engineering](engineering.md), [state model](contracts.md) and [product flows](product.md) |
| 12 MCP and connectors | [Connection design](connections.md) and [22,446 source rows](CONNECTOR-MATRIX.csv) |
| 13–20 device fleet, voice, Build, skills, research, wallet and privacy | [Platform scope](PLATFORM-CAPABILITIES.csv), [product flows](product.md) and [authority](contracts.md) |
| 21–24 database, IPC, UX and recovery | [Contracts](contracts.md), [22 surface specifications](UX.csv) and interaction rules below |
| 25–27 performance, comparisons and packaging | [Qualification](qualification.md) and [gates](RELEASE-GATES.json) |
| 28–30 backlog and critical path | [Sequence](engineering.md) and [machine graph](DEPENDENCIES.json) |
| 31–34 risks, reviews, readiness and handoff | [Risk decisions](readiness.md), [annotated findings](review/goldfish_review_report.md) and [implementation prompt](IMPLEMENTATION-PROMPT.md) |

## Interaction rules

Group navigation into Home, Tasks, Library and Settings. Home opens Ze. Tasks contains the decision inbox and history. Library contains bots, workflows, research and connections. Advanced device, model and privacy controls remain one level deeper. Surface the current account, destination, owner freshness and effect in context before asking for authority. Use plain status words with icons, timestamps and evidence links. Never signal success by color alone. Show the end of a spending or execution window in local time with zone and exact amount.

Every surface inherits keyboard navigation, visible focus return, logical landmarks, accessible names, reduced motion, text alternatives, 200% zoom and WCAG 2.2 AA contrast. Use a single calm live region for progress and immediate alerts for critical interruption. Localize strings and plural forms, mirror layout for Arabic, keep identifiers isolated with bidirectional isolation, preserve numeric order and expose suspicious control characters in confirmation text. No swipe-only actions. On a narrow screen keep stop and the selected target visible. Announce stale state before showing cached content. Test RTL correction, screen reader, hardware keys, captions and permission reversal on every applicable surface.

The user can always tell whether a task is waiting for them, working, held for evidence, missed or verified. For example, show “بانتظار تأكيد الجهاز” while preparing, “قد تعمل المهمة، جارٍ التحقق” after an uncertain activation, and “تم الخصم ولم تصل التذكرة” only after confirmed capture without fulfillment.
