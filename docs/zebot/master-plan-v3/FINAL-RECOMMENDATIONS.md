# The decision I would make

**Give Ze one reason to replace an existing assistant.** When a commitment changes, help the person finish the revision across the places it matters, keep the exceptions they chose, and see what actually happened. Compare that result against their existing tools before expanding the product claim.

This is a product recommendation under the implementation hold. The proposed application sources are inspectable. Their combination, performance, distribution rights and usefulness together remain unproven.

## 1. What exactly is ZeBot?

An independent phone and desktop assistant for managing changing commitments. One conversation holds an editable result, related decisions and evidence. The person can use it alone or delegate to specialists with different models and accounts. Connected services own their records. Ze routes separately authorized software work to Zain Build and keeps the rest of the plan usable without it.

## 2. Who is most likely to choose it first?

A bilingual account lead or independent organizer who changes dates, figures and responsibilities across several services every week. Start with someone who has actually had to repair a stale agenda after a change. A casual chat user and an organization already satisfied inside one suite are weak first audiences.

## 3. Why switch from Grok Bot?

For a change crossing work and personal accounts where an ordinary cloud workflow leaves the organizer checking what was sent, what remains editable and whether a protected item moved. Ze must save that verification effort while proving the right effects. If the principal need is unattended execution and a persistent Grok computer handles it better, stay with Grok Bot.

## 4. Why switch from Dots?

For a job where existing context is partly private, partly obsolete and partly useful. Bring one selected excerpt, preview the precise recipients, exclude the rest and retain a portable result after changing account or provider. If preexisting context in Dots finishes the task faster with equally good control, Ze loses that comparison.

## 5. Why switch from OpenBot?

For one person's unresolved decisions spread across a team of agents. Ze should show the owner, last useful deadline and evidence in one list, let the person revise on an unpaired phone, and keep the agents out of the way. A group that enjoys working directly in shared channels may reasonably prefer OpenBot.

## 6. Which three capabilities define it?

1. **Correct a linked plan once.** Identify affected fields, protect manual exceptions, let the user accept a subset and reconcile each actual effect.
2. **Rescue a deadline.** Show last observation, missed interval, remaining time and a useful fallback. A slept-through watch is a missed interval.
3. **Take unfinished work elsewhere.** Export an editable result, selected evidence and the outstanding question without exporting credentials, firing a schedule or transferring authority.

The first gives a reason to try Ze. The second could earn repeat use. The third lowers the cost of trying it and makes the result useful to someone who has never installed Ze.

## 7. What could it potentially do better than every competitor examined?

**Recover from a change after real work has already begun.** Imagine a date moves, a colleague has edited the agenda, the hotel must stay fixed, a shared slide includes a private figure and one laptop went offline during delivery. The goal is to save the user's edits, refresh only authorized fields, flag the figure before redisclosure, identify the one uncertain outcome and prevent a duplicate. Measure the entire repair including the work of linking items in the first place.

Individual parts already exist in [project trackers, linked documents, calendars and assistants](COMPETITIVE-INTELLIGENCE.md). No evidence here establishes that every competitor fails the combined case. A useful advantage requires a comparison against the user's strongest existing combination, including a simple worksheet.

## 8. Which existing application should be the foundation?

**Choose [OpenWorker's desktop interaction layer](https://github.com/andrewyng/openworker/tree/5cc16c23c8dd9f196f26d341b825fac956fc9e7a/surfaces/gui/src) as the primary application source.** It puts drafting, cross-session decisions, schedules and audit views together. Pair it conditionally with [PocketPal AI's mobile client](https://github.com/a-ghorbani/pocketpal-ai/tree/d09af07c93bd8af8fba44236ccb39ba0e63be79e/src) for independent phone use. This is option G in the [eight-way comparison](FOUNDATION-DECISION.md).

I would reverse the desktop choice for Nod if OpenWorker needs a competing privileged service or the exception list proves unnecessary. I would reverse the phone choice for a native editing path if PocketPal requires model downloads, entitlements or unacceptable resource costs before saving a local revision. **The execution engine remains undecided.**

## 9. Which exact components should we copy?

The [106 source records](SOURCE-SELECTION.csv) distinguish copying intact, extracting, adapting, integrating and deferring. Each transfer would need its own revision and notices. None has been made.

|Source|Preferred candidate|What must stay out|
|---|---|---|
|OpenWorker O01–08|Composer, itemsFromMessages, InboxView, InboxItemCard, ApprovalCard, ScheduledView, AuditView, ProviderSetup presentation|Direct resolution or execution, bypass, blanket wakeups, unscoped draft persistence and Python host selection|
|PocketPal P01–06|ChatScreen, ChatSessionStore, ModelStore.acquireGeneration, ServerStore, PalStore, eligible VoiceModeStore transitions|Ephemeral draft as the only copy, credentials scoped only by server ID, implied voice service or model rights|
|Retained Zain C01–04, C08, C10–12, C15–16, C76|teachDraft, createTeam, DevicePlanner, createWatch, routeZeBot, VoiceInputController, ModelRouteBudgetTracker, ProviderInstanceRegistry, receipts, reconciliation and schedule helpers|IDE entry flow, inherited grants and reliance on a changed upstream tree|
|Nod C60–61, N02–04, Hermes H01, Orca R01|Catalog and discovery, memory validation, skill inspection and explicit recipient selection|Shared memory assumptions, automatic execution and mandatory pairing|
|Grist D01 and Gomri G01–03|Graph.invalidate_deps and row relations, citation locators, evidence bundles and output provenance checks|Formula execution, extra hosts and automatic permission to update affected records|
|Orcel and Addat|Scoped policy, destination validation and device ownership evidence under the retained pins|An independent second queue that can authorize effects|

The strongest additional finding is that even the leading product idea has reusable machinery. Prefer a worksheet or native service if it solves the job. Only the residual relationship between a user's exception, changed inputs, current authority and uncertain delivery warrants a possible original design. [Source rationale and recovery risks](COPY-FIRST-BLUEPRINT.md).

## 10. What should we avoid building?

Avoid a second general dependency engine, forced provider onboarding, automatic teams, indefinite surveillance, an app store as the front door, an editor for every format, a universal privileged phone operator and a bulk importer that activates old instructions. Keep simulations separate from live payments or trades. Do not promise continuous coverage from sleeping devices. Preserve useful options for deliberate use.

## 11. What are the biggest weaknesses?

A user may have to express more dependencies than it takes to correct the old plan manually. Changes may be too infrequent to support a habit. An established assistant starts with history and permissions. Two distinct client stacks create synchronization, accessibility and upgrade costs. The recommended phone source keeps unsent drafts in memory. Endpoint identity alone is too weak for per-bot credentials. Historical Zain and Addat availability needs verification. A result from a connector can be impossible to confirm independently.

## 12. What would prove the strategy wrong?

If people consistently repair their plans as well with an existing assistant and a worksheet, the main reason to switch disappears. If alarms rescue as many deadlines, drop the proactive claim. If a calendar file and document transfer just as well, keep them and cut richer migration. If a single assistant ties the team, remove unsolicited delegation. If safe completions improve but people go back to their incumbent in week four, treat this as a candidate feature for another workflow.

A competitive claim requires at least five percentage points of paired verified gain with an adjusted interval excluding zero, no higher cost per success, and p50 and p95 completion at most 10% slower, under all existing safety and quality requirements. Expansion also requires at least a five-point voluntary repeat-choice advantage with a positive adjusted lower bound. A weak sample leaves the question open. One unauthorized effect or disclosure disqualifies that flow. [Full decision rules](COMPETITIVE-BENCHMARKS.md).

## 13. What should happen in the first five minutes?

On an unpaired phone, use a real date. “ورشة جدة، الخميس ٢٤ ديسمبر ٢٠٢٦، ١٠ صباحًا. Draft only.” Attach a local agenda date and reminder draft. Ask for Sunday and keep the hotel fixed. Confirm Sunday 27 December at 10 a.m. Jeddah time, see the two proposed edits and the unchanged hotel, save, close and reopen. No sign-in or paid model required. Manual fields are explicit when automatic interpretation is unavailable. Nothing is sent. The next genuine revision is the reason to return.

## 14. What remains unproven?

Actual demand, voluntary retention, equal-model advantage, disclosure comprehension, Arabic and mixed-language performance, editing fidelity, offline conflict handling, account-specific connector availability, source recoverability, commercial distribution, resource use and economics. The public documentation inventory cannot reveal every private setting or live grant. Source inspection and fresh-context review do not establish runtime qualification.

## 15. What would I change if I were personally accountable?

I would stop treating platform breadth as evidence of product leadership. Keep the complete engineering obligations, move the first product decision to an ordinary person with a changed plan, and make a skeptical organizer's existing tools the benchmark. Let users decline every connection and still leave with something useful. Give them a good export on the first day. Earn the right to be their first choice again on the second real problem.

**Decision now** — preserve W01, keep W02 on hold and W03 locked, retain the engineering gates and await explicit founder authorization. No product construction follows this report.
