# Discussions, assignments and Council

One room has a workspace, membership revision, audience policy, chair, task revision and append-only sequence. People can participate, invite an agent, ask @Researcher to challenge @Analyst, pause a speaker, limit rounds and stop. A normal message never wakes every bot. Mention resolution uses a stable member ID, including when translated names collide. New members see future posts by default. Share selected prior messages through a recipient preview. Private side discussions do not appear in the shared transcript or the chair's context. Do not request hidden reasoning. Show concise arguments, evidence, uncertainty and declared recommendations.

|Mode|When|Execution and visible result|
|---|---|---|
|Quick|One answer|One chosen route. No delegation.|
|Smart|User wants help choosing|Prefer deterministic tools for known arithmetic, otherwise propose cheapest eligible single route. Show escalation rationale and cost before a team.|
|Team|Independent deliverables|Assign inputs and output contracts. Parallel workers, then one synthesis. Group chat stays open.|
|Council|Disagreement matters|Blind first opinions, bounded evidence challenge, optional revision, chair's decision or explicit unresolved split.|
|Deep Research|Verifiable sources|Current local mode accepts 2–6 supplied lines and 1–4 contributors. X08 adds reviewed browser capture and cited synthesis. Surface missing sources even if no quote survives.|
|Autopilot|Repeated approved work|Current 1–4 contributor draft runs plan → drafts → check → revision. Scheduling and effects require separate grants through W09/X11. No mode grants action permission.|

### Discussion protocol

A user posts “Discuss our launch plan. Use my local reviewer and two API agents. Stop after two rounds.” Show roster with actual model, account alias, destination, public evidence and remaining budget before Start. Default discussion has a single addressed reply. Explicit roundtable uses a queue with one turn per invited member per round, two rounds by default, at most three per approval. Reject self-mentions, repeated handoff IDs, cycles and unsupported attachments. Agents may request another speaker. Only the scheduler can issue turns. A human can insert a message at a turn boundary or interrupt now. Cancel stale outputs on interruption. Keep the version they answered attached to late replies under History only if still authorized.

### Council state machine

Draft → quoted → approved → independent → challenge → optional revise → verify → chair → human review → closed. From any running phase allow paused, waiting for input, partial, stopped, superseded or outcome unknown. Two to sixteen eligible voters, one nominated chair, no implicit extra vote for chair. Start with the current W11 candidate, review and synthesis phases as a compatibility preset. Compatibility mode costs n + 2 calls (five for three voters) and permits only a single common authorized audience. Its lead receives full eligible replies. The extended preset requires X04 and independent checks on every transfer. With n voters, r additional complete response rounds and one chair call reserve n × (1 + r) + 1 calls plus separately quoted tools. Default r=1. Three voters therefore reserve seven calls. A full further revision makes ten. Quote and reserve the additional calls before starting them. No extra tie-break call without approval. Bound concurrent starts by the minimum of configured width, per-provider quotas, device capacity and remaining reservations. Serial dispatch still hides earlier answers.

1. Freeze task, protected exceptions, source IDs, model versions, attendees, required roles and transfer permissions. Show if all participants use one underlying model. Distinct names are not independent evidence.
2. Each submits a recommendation, claims with evidence IDs, uncertainty and objections. Seal answers from peers until all required submissions or deadline. The workspace owner releases only permitted summaries. Compare hashes of common evidence to avoid counting one source three times.
3. Challenge by claim ID. For each challenge show original claim, conflicting source or computation and revised position. A participant can abstain. Default quorum is a strict majority of invited voters plus all required roles and at least two replies. Missing required evidence blocks a recommendation. Never collapse dissent by majority vote.
4. The verifier recomputes normalized quantities using approved source spans, units and currency. For 17 + 25 versus 45 keep 42, show the discrepancy and source. Incompatible units remain unresolved. A chair cannot override a failed check. Abstentions do not count toward quorum. A missed optional seat with quorum permits a provisional recommendation labeled partial with the missing seat named. Tie, missing required seat, refusal of required evidence or below quorum yields no recommendation. Offer targeted retry, amendment or close.
5. Display agreed facts, minority views, unresolved questions, alternatives, cost by route and a proposed next step. “Use this” copies a draft. Sending, booking or paying requires fresh action-specific review. A model vote never spends money or grants access.

### Audience and replacement invariants

For each post, claim and source, intersect the source audience with current grants for the target seat, chair and model endpoint. Deny by default. A local analyst cannot downgrade an invoice by summarizing it. Use a deterministic, field-limited projection, display the exact recipient and payload and require owner-approved release tied to its digest. Never forward a raw reply across scopes. Test by embedding a private row in an otherwise correct answer. Require zero row bytes in any other seat, chair, cloud adapter or export. Apply before the four-route X03 test.

The owner may retire a revoked seat by stable ID and expected room version without revalidating the departed account. Validate the remaining roster and new identity independently. Preserve still-authorized accepted artifacts, invalidate former delivery rights and issue a fresh grant with no old posts. Test a different agent with the same display name after disconnection. Results already shared with a provider cannot be recalled by removing the seat.

### Changing plans

Apply a user edit at expected revision. Derive affected children from consumed facts, dependencies, grants and protected field IDs. “Move to Sunday except Sara's Friday flight” locks that exception. Preserve independent accepted work, withdraw stale reviews, signal cancellation and visibly label unacknowledged workers. An edit withheld from the chair cannot be summarized by a peer. Changes to membership, credential generation or account scope invalidate affected pending disclosures. Retry against current evidence only. Retain cost for already consumed calls.

Measure single versus Team versus Council on matched tasks with equal price and latency ceilings. Randomize order and blind the judge to provider. Track correct decisions, unsupported claims, retained exceptions, disagreement surfaced, waiting time and paid units. A proposal to enable Smart escalation needs a positive paired lower confidence bound on decision quality, no new privacy failures and no budget overruns. Otherwise keep Council opt-in. See PERFORMANCE-BUDGETS.md.
