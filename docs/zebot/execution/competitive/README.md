# Competitive capability registry

[Comparisons and acceptance scenarios](capabilities.csv) · [Source checks and revisions](sources.csv) · [Prior coverage](../coverage.md) · [Work-order state](../status.json)

The 23 December 2026 extension adds 29 comparisons to the original 61. The 90 comparisons now cover 46 user capability groups. None establishes competitive parity. CI001–061 retain their [original baseline](https://github.com/TheHalfmoon/ZeBot/commit/e0d56dc6b8b611cd015557ab0b68e22ab694e5ef). CI062–090 compare [0.13.7-dev](../SESSION.md) against public material. Platform describes the cited surface. Unknown tier means entitlement needs confirmation. Evidence dates are discovery dates. The status column records partial implementation, open work or identity uncertainty.

## Historical reconciliation

Run `python docs/zebot/execution/competitive/reconcile.py` with the pinned Git history available. It checks the [10,596 unique coverage IDs](https://github.com/TheHalfmoon/ZeBot/blob/1081db05ec18b636fd1541f176468c13dd113215/docs/zebot/final-plan/COVERAGE.csv) against [requirements](https://github.com/TheHalfmoon/ZeBot/blob/1081db05ec18b636fd1541f176468c13dd113215/docs/zebot/final-plan/REQUIREMENTS.csv), orders and current platform rows.

| Historical population | Rows | Treatment |
|---|---:|---|
| Behaviors | 2,780 | 516 canonical groups. Keep 2,264 additional variants for platform or dependency testing. |
| Other platform records | 3,986 | 2,573 catalog entries, 1,316 tools, 75 triggers, 9 capabilities, 7 fallbacks, 4 definitions and 2 resources. No inference of connected accounts. |
| Indexed headings | 3,500 | 17 point to existing groups. 3,483 deferred topics contribute no group. |
| Plan and curated entries | 330 | 302 V2 requirements and 28 curated items. These anchor requirements and add no behavior groups. |

The first two rows already contain all 6,766 FP IDs. Across the entire register 7,113 records link to 330 distinct requirement IDs in the wider 2,054-row plan. The historical first-variant links yield 4,502 groups including catalog records. Neither this count nor the new comparisons is a delivery total. Keep the 46 comparison groups separate and join by prior ID where available. Semantically similar records without an established mapping remain separate evidence.

## Integrated product mapping

The following acceptance extensions use existing orders. Feature codes refer to the pinned requirements. Each extension remains open under its parent dependencies and [current gates](../engineering-gates.json). Group permissions still require W38. The [0.13.7 Council run](../desktop-0137/chat-reopen.json) illustrates why showing different figures cannot establish arithmetic correctness.

| Ze capability | Anchor | Orders | Acceptance extension |
|---|---|---|---|
| Brain | I04, I11 | W12 W46 | Correct a linked preference and prove a restored snapshot cannot reintroduce it. |
| Spaces | B24, G06 | W04 W12 W38 | Switch spaces and deny access to the former files, agents and accounts. |
| Canvas | A12, K13 | W23 W26 | Edit and reopen a chart with its source links intact. |
| Radar | E06, E07 | W16 W43 | Deduplicate two reports of one change and identify its source. |
| Replay | J13 | W05 W08 W39 | Display an uncertain effect and disable unsupported undo. |
| Teach | J06, J07 | W07 W22 | Capture a demonstration and reject replay until its permissions are reviewed. |
| Router | C12, C13 | W11 W31 | Reject a cheaper model that violates privacy or lacks the required context. |
| Marketplace | F35, J09 | W22 W33 | Preview a skill update and block an unreviewed grant expansion. |
| Timeline | N09 | W05 W30 | Reopen a corrected task and show ordered, deduplicated events. |
| Briefing | N01 | W09 W16 | Exclude a revoked calendar from the next weekly brief. |
| Handoff | D22, E15 | W19 W35 W46 | Fence the previous owner before a new device can act. |
| Compare | K12 | W11 W24 W28 | Compare identical inputs, latency and independently verified answers. Preserve the incorrect $340 output beside 42. |
| Inbox | N07 | W08 W30 | Put decisions, failures and completions in one view and reject stale approval. |

## What should change the product

The [packaged local run](../LOCAL-STUDIO.md) records two contributors and a lead choosing a notebook name. It establishes that the handoff worked. To compare answer quality, give each configuration the same evidence and a way to be wrong.

| Decision | Evidence | Test that distinguishes the behavior |
|---|---|---|
| Keep Council optional and separate independent proposals from review. | [LLM Council](https://github.com/karpathy/llm-council/blob/92e1fccb1bdcf1bab7221aa9ed90f9dc72529131/backend/council.py) collects successful responses, labels them for ranking and calls a chair. [Anthropic](https://www.anthropic.com/research/multi-agent-research-system) describes a separate citation check. | CI051–052 and CI028. Delay a candidate, drop another and make a majority repeat a false amount. Show missing participants, conflicting figures, source support, uncertainty and the next verification step. A verified sample total takes precedence over a vote. |
| Make Smart select the smallest team that covers the work. | [Kimi](https://www.kimi.com/en/blog/kimi-k2-5) describes automatic composition. [Perplexity](https://docs.perplexity.ai/docs/agent-api/multi-agent.md) gives children their own limits and includes their costs in the parent total. | CI031–032 and CI035. A simple rewrite takes one route. Split a comparison by evidence source, estimate cost before dispatch, reject an extra generation and reconcile each charge once. |
| Distinguish independent steps, handoffs and group chat. | [Relevance AI](https://relevanceai.com/docs/get-started/core-concepts/workforces) documents several handoff types. [Orca](https://github.com/stablyai/orca/blob/722a7adc9dba4f39e99c08256b2c108075e22e20/mobile/src/bots/use-mobile-bot-group-composer.tsx) resolves message audiences. [Hermes](https://hermesagent.com/docs/user-guide/features/kanban) documents durable dependencies. | CI010, CI013 and CI040. Independent jobs should receive no sibling output. A dependent step waits for an accepted result. A private mention reaches one ID, with a fresh membership check at send time. |
| Isolate results as well as input. | The [Google ADK implementation](https://github.com/google/adk-python/blob/cf1c01c6f8f9c253dcf3947413ed3674b96b6f9e/src/google/adk/agents/parallel_agent.py) warns that the deprecated ParallelAgent shares session state even with separate conversation histories. | CI053. Use two same-key writes, cancel one worker, restart and verify the retained result belongs to the intended assignment and revision. |
| Preview a specialist before activation. | [OpenBot](https://github.com/made-to-fit-ai/OpenBot/blob/3b384b21bba953e76c42ccf3a5487db5a0caf902/README.md) describes prompt-generated editable agents. [Grok Bot](https://docs.grok.com/grok-bot/bots.md) documents template sharing. [Activepieces](https://www.activepieces.com/docs/flows/template-library.md) previews dependencies. | CI002, CI021 and CI047. Ask for an academic researcher, inspect the input requirements and tools, deny one grant, then save a separate identity with no inherited secrets. A reviewer and a writer should produce different artifacts on the same input. |

## A fair comparison for W28

1. Freeze the task, source versions, language, expected omissions and scoring rubric before execution. Include a simple control, an ambiguous case, a conflicting claim and a task with a revoked dependency. Record exact builds, platform, tier, region, accounts and model revisions for each eligible run.
2. Compare Quick, Smart, Team and Council with the same permitted evidence. Match the total budget and tool access. Preserve incorrect answers, timeouts, refused configurations and missing specialists. Redact credentials and private reasoning from receipts.
3. Record requested agents, admitted jobs, peak concurrent requests and measured simultaneous inference separately. Try 1, 2, 4, 8 and 16 scheduled participants where resources permit. Report unknown hardware overlap as unknown. The [Grok research guide](https://docs.grok.com/developers/model-capabilities/text/multi-agent.md) documents four and sixteen agents in a beta API. These settings do not establish achieved concurrency or quality.
4. Report supported claims over checkable claims, correct outcomes over assigned tasks, unsupported claims, completion rate, time to result and total spend. Keep reservations, actual usage and unresolved charges separate. Preserve failures alongside successes as in the [AutoResearch experiment record](https://github.com/karpathy/autoresearch/blob/228791fb499afffb54b46200aca536f79142f117/program.md). No such head-to-head run is claimed here.

## Evidence boundaries

- Every evidence date records a UTC retrieval day. The source ledger stores the requested and final URL, HTTP result and SHA-256 of the retrieved response body after transport decoding. Dynamic pages may change between visits. Recheck the content before updating a claim.
- The verified-behavior field describes what was found in the cited artifact. `code` means static source or program inspection. `docs`, `spec`, `readme`, `release` and `engineering` describe published material. `claim` marks vendor positioning. `candidate` marks an unresolved identity. No authenticated competitor task, model benchmark, mobile device run or live connector operation was performed. Eligibility beyond the cited conditions remains unknown.
- A source revision identifies a pinned repository object, release commit or dated specification. For a live guide with a separate related repository, the revision identifies the referenced repository only. A blank revision means the reviewed artifact exposed no verified source pin. No public documentation grants copying or redistribution rights. Check [existing provenance](../reuse.md), exact source closure and notices before any reuse.
- Qualification links are relative to this directory. They identify a related ZeBot baseline or test definition. `partial baseline` leaves the comparison open, `open` has no matching workflow evidence and `identity unresolved` requires disambiguation. Test definitions alone never count as a successful execution.
- Dots means ChatGPT Dots, Duet means Claude Duet and Copilot includes separate individual and Studio surfaces. CI014–017 retain four candidates for Hermes Phone. A gateway client, an automation plugin and two independent Android projects have different trust boundaries. None establishes the intended product by name alone.
- The old Cursor cloud-agent URL redirected to Grok Build. Revolut, barq and the Perplexity Computer article returned HTTP 403. Those checks are excluded from fresh claims. The accessible Perplexity Agent API is a separate surface. Keep financial tests in the sandbox and NB12 deferred.

## How to maintain the extension

Keep the original [platform rows](../feature-parity.csv), [review sources](../review-sources.csv), [NB01–NB12](../NUBOBOT-PARITY.csv), [competitor matrix](../../master-plan-v2/COMPETITOR-MATRIX.csv), [source manifest](../../master-plan-v2/SOURCE-MANIFEST.csv), [earlier source decisions](../../master-plan-v1/sources.csv) and [earlier comparison](../../master-plan-v1/competition.md) in force. Their dated claims and all donor pins remain in their original locations. Historical coverage outside this review has not been requalified.

Use the existing capability label for a matching user outcome. Keep one row per competitor and distinct feature, even when a source mentions several platforms. Use `prior_refs` for related FP, NB and R identifiers. A representative FP link locates the behavior family, with platform-specific obligations retained in the original table. Never sum the inventories. Keep CI IDs stable. For changed evidence append a dated source entry and update the corresponding comparison, gap and test. Preserve failed attempts. To qualify an outcome, attach a dated run with the negative case and update the authoritative work-order record separately.

Run `python docs/zebot/execution/competitive/check.py` for an offline check of names, prior IDs, work orders, checked source references and local evidence paths. Append `council`, `W11` or another search term to print matching scenarios and source URLs. The check performs no network calls.

## Windows follow-up evidence for the recorded comparisons

| Registry | Verified local behavior | Remaining comparison |
| --- | --- | --- |
| CI024, CI048 | [Independent loopback credentials](../desktop-01411/README.md) and [grant-specific MCP prompts](../desktop-0149/README.md) reject stale authority. | Real channel identities and managed accounts with independent refresh and revocation. |
| CI052 | [Council discrepancy](../desktop-01410/full/chat-reopen.json) preserved. The model combined 17, 25 and a competing claim of 45 into 87. The separate check reported 42. [Checked draft](../desktop-01414/README.md) excludes the model proposal. | General evidence ranking and unsupported claims outside the accepted invoice grammar. |
| CI069, CI070, CI077 | [Explicit durations](../desktop-01412/README.md) and [expiry checks](../desktop-01413/README.md) apply to manually entered notes. | Source-level provenance for automatic memory and separate mention suppression. Deleting a note does not erase content previously pasted into chat. |

The original baselines and acceptance scenarios remain intact. None of these comparisons is closed.
