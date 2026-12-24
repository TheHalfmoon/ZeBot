# W39 local workflow compiler

Run `node --test acceptance/W39.test.mjs` with Node 26.12.1. The trusted owner supplies a dedicated W22 studio database, a local reviewer, one pinned publisher public key, synthetic presence and catalog callbacks, consent and a fixed list of permitted triggers, conditions and step/target pairs. Keep the owner methods, callbacks, keys and object tickets outside imported content and renderer access. Disable on membership or policy changes. Replace the owner when the ceiling changes.

The controlled English form accepts Manual, On followed by a source ID, or Every week from followed by a date, at, a time and an IANA zone. An optional presence condition precedes then and a comma-separated list of steps. For example, `On sheet if control-1 is present then fill control-1, review submit control-3`. The visual form is a linear typed checklist. It accepts no branches beyond the presence predicate, loops or retry fields. W07 bounds events at 200 and waits at 30 seconds, coalesces adjacent fills, drops values and stops recording at the first submit marker. Text and visual input use ordinal timestamps. Recordings preserve their actual timings.

Export the immutable review text and sign `statement(text)` with the independent fixture issuer. Import verifies that signature and the canonical schema, recompiles against the live W22 catalog and requires a new review. Unsupported operations are disabled by zero-based position. No private labels or unknown payloads appear in diagnostics. Unauthenticated packages are disabled as a whole. One pending review and one local preview grant per owner are the limits. Changes retire the prior grant. The grant permits repeated conditional previews only. The weekly date calculation can return null for a skipped civil time. No alarm, webhook, remote adapter, code interpreter or submit operation is registered.

On drift, call repair with the last approved version in the current owner session. W22 replays the same steps against the live catalog. Only changed coordinates and revisions of the same opaque targets and roles can be suggested. Inspect changedSteps and diff, simulate with the fixture predicate, then obtain manual approval. A moved submit marker remains review-only. To roll back, disable and restore a signed historical version. Restore keeps previews disabled until a fresh approval. Changed permissions, incompatible bindings and corrupt signatures require a new review or recording. The trusted SQLite store has no protection against whole-store replacement.

This offline baseline accepts the signed ZeBot interchange format. Arbitrary n8n exports remain disabled. Large-index PF30 and P4, P6 timing, real publishers, external peers, native UI, recurring delivery, erasure and cross-product journey qualification require separate evidence.

## COPY-FIRST and AUTH-1

Git blobs below matched the local pins and final SOURCE-LOCK.csv. The Zain commit is `dac15f2df131f5e6c1074fd84d999c76ee749e29` from TheHalfmoon/Zain. Founder grant for private use. Keep [T3 Code](../../labs/owner-spike/notices/T3-Code-LICENSE.txt), [FreeComputerUse](../teach/FreeComputerUse-LICENSE.txt), [W07](../teach/README.md) and [W22](../../apps/skills/README.md) notices. Hold public redistribution pending component review.

|Unit|Path and Git blob|Use and modifications|
|---|---|---|
|C01 Zain|apps/server/src/zebot/TeachDraft.ts · `fc066fc2f2631a4526a0644799b6b626a6fa6231`|Reuse byte-identical [draft.ts](../teach/draft.ts) through W22 and W07. Wrap with scoped triggers and signed import.|
|C13 Zain|apps/server/src/scheduledTasks/ScheduledTaskService.ts · `a0f43805429beff863f446d33de735a6e0471349`|Comparison only. Leave due queries and dispatch to W09.|
|C76 Zain|apps/server/src/scheduledTasks/Schedule.ts · `6726c8ebfbf0cf643d2fe12c6ca1e2247f7ba2ad`|Use [W09 occurrence](../schedules/index.ts) for first civil slot preview. No second scheduler.|
|C44 TheHalfMoon/Bostan `0b0d7173e653419cb79e87c6c4887b467b7fe587`|ui/src/lib/skill-studio.ts · `63832bea1ff3970c40396a72474604b6fe3c305b`|Adapt viewed version pinning via W22. Exclude raw snapshots and polling. [MIT notice](../teach/Bostan-LICENSE.txt).|
|C65 n8n-io/n8n `fe08365ed4167528b241b542daee3960daf3fc56`|packages/cli/src/modules/mcp/tools/mcp-servers/custom-mcp-server-tools.service.ts · `d2cfb9598969d25e1fba7767a8f448fd02652db8`|Sustainable Use License plus exceptions. Interface boundary only. No source shipment, server discovery, project lookup or remote calls.|
