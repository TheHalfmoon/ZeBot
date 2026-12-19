# ZeBot · engineering handoff v1

**Current decision** — The owner accepted the [Goldfish concept brief](concepts_brief.md) and chose [further refinement](refinement.md). The selected always-on device must acknowledge overnight work. Otherwise warn in advance and defer. This supersedes the open scheduling question in discovery. Compare a standalone service with a minimal Zain host. Final host selection depends on evidence.

**Ready to scope and estimate** — 29 ordered work packages with targets, dependency checks, negative tests, source references and rollback steps. W01 and the W02 comparison are specified for a future implementation start. Formal design, product implementation, live connector qualification and release are pending. No user spending or trading is enabled.

## Start here

1. Read the [first experiment](first-slice.md) and [synthetic input and expected output](trial-vectors.json). Use [boundary tests](contracts.md) and the [connector plan](connections.md) for failure cases.
2. Follow [work orders](work-orders.md) generated from [orders.json](orders.json). The [execution prompt](IMPLEMENTER.md) is ready for a future coding session. All source and test paths in work orders are proposed.
3. Check [journey acceptance](acceptance.csv), [intake lineage](lineage-map.csv) and [connector owners](connector-owners.csv). Intake ownership does not establish functional parity. Use the frozen [discovery checkpoint](../master-plan-v1/README.md) for original evidence.
4. Run `python -I docs/zebot/implementation-v1/check.py` from repository root with Python 3.11 or later. After deliberate changes to orders use the same command with `--render`, inspect the four generated views and check again. Never regenerate the discovery snapshot to hide a mismatch.

## Delivery sequence

| Milestone | Work | Exit evidence |
|---|---|---|
| Offline proof | W01–W10 | One checked bilingual report after duplicate delivery, changed input, restart and rollback trials |
| Personal assistant | W11–W18 | Isolated bot providers, erasure, MCP evidence, watches, private channels and Build return |
| Device work | W19–W21 | Per-platform consent, foreground priority, stop and recovery across enrolled devices |
| Extensions | W22–W26 | Reviewable skills, sourced exports, bounded research, wallet simulation and accessible sharing |
| Qualification | W27–W29 | Private rehearsal, reproducible comparisons, rollback evidence and a scoped release decision |

Dependencies in the order file govern parallel work. W27 excludes fleet execution, experiments and wallet settlement until their own gates pass. W28 joins the separate tracks. A missing live prerequisite keeps that claim out of release.

## Copy-first routing

Use [reuse.csv](../master-plan-v1/reuse.csv) for exact symbols and tests, [sources.csv](../master-plan-v1/sources.csv) for pinned R keys and [prior-files.csv](../master-plan-v1/prior-files.csv) for S keys. ZB, OC and AD denote Zain, Orcel and Addat. R068 and R077 identify the same Zain revision under case variants. Count and import it once. Nod R022 informs discovery, n8n R072 and Activepieces R001 inform adapter semantics, R074 supplies the MCP candidate and R014 informs the isolated experiment loop.

The owner reports permission to reuse and rename supplied sources. Record redistribution, modification, branding, dependencies and notices for each imported unit before public inclusion. A repo entry alone supplies no such proof. Keep uncleared imports on hold, use documented interfaces where permitted and retain required attribution. Publish only sanitized evidence. No third-party product code is imported by this package.
