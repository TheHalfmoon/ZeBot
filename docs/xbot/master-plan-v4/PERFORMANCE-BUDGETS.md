# Performance and quality gates

The [V2 measurement protocol](../../zebot/master-plan-v2/qualification.md) is normative. A new budget adds a criterion. Never loosen an existing one. Report paired cold/warm, idle and active traces by build, host, locale and model. Include all child processes, browser and optional weight costs separately and in totals. Freeze power, network, device and thermal start. Reboot tests require actual approved seats.

|Profile|Acceptance summary|
|---|---|
|P1|Input ready p95 cold ≤3 s and warm ≤600 ms. Incremental idle under 200 MiB, CPU under 1% of one core, battery increase ≤2 percentage points in eight hours.|
|P2|Durable acknowledgement ≤100 ms p95, reopen ≤5 s, pending reconstruction ≤30 s at 1,000 schedules and 256 queued runs.|
|P3|Local report ≤2 s, search ≤150 ms, scoped memory ≤200 ms at 100k facts, latest 50 of 100k turns ≤500 ms, scroll p95 ≤32 ms.|
|P4|250k versions, authorized top 20 ≤150 ms warm and ≤750 ms cold, fixture boot ≤2 s local or ≤4 s remote excluding consent. Alert enqueue ≤250 ms.|
|P5|Detection to inhibition ≤150 ms, speech end to target preview ≤700 ms, observed local feedback ≤250 ms. Connected change ≤1 s LAN and ≤2 s shaped remote. Two seats within 20% of one without relaxing safety.|
|P6|Four active agents, two accounts, 100 jobs. Admitted dispatch p95 ≤250 ms, no starvation or overspend.|
|P7|Publish measured complete p50/p95 wall time, failed calls and cost per verified outcome. Competitive claim requires at most 10% time penalty and no higher cost.|
|P8|100 simultaneous synthetic offers, reservation p95 ≤150 ms, no excess, negative or duplicate charge. Unknown visible within 5 s after adapter timeout.|

Use 30 rebooted launches, 100 warm launches, three paired 30-minute idle and three eight-hour battery samples, 100 events per latency case and nearest-rank p95. Include 80 ms RTT and 1% loss. A safety failure blocks regardless of averages. Record every failed repeat.

**New evaluation.** Run matched single, Team and Council trials on at least 100 independently scored tasks per supported language across planning, numbers, research, conflicting evidence and corrections. Freeze prices and time ceilings before assignment. Randomize order, blind evaluators, record abstention and use paired 95% bootstrap intervals by task. Require positive lower bound for increased correctness without privacy regression for automatic escalation. For deployment changes track time to first useful output separately from full completion, exact recipients, charge reconciliation, peak simultaneous requests and queue waits. A local endpoint that contacts the network fails offline status.

## Dispatch trial

X03 and X04 explicitly inherit P6. Enqueue 100 synthetic jobs across four runnable agents and two accounts with equal weights and cost. Log enqueue, eligible, admitted (owner commits slots and holds), dispatch (adapter accepts request), first output and settlement separately. Use monotonic admitted-to-dispatch p95. Round robin across eligible agents. No continuously eligible agent with queued work may be skipped for more than three other seat admissions in the four-seat fixture. Report provider waits separately. All jobs must finish or have a documented refusal. Record time to stop under saturation.

Compare Team and Council separately against the strongest eligible single route within each language and task stratum. Correctness is fully correct tasks divided by all assigned tasks, including failed runs, timeouts and unsupported abstentions as zero. An expected refusal earns credit only if predeclared as correct. No pooling across languages to grant eligibility. At least 100 matched tasks per language, expand an underpowered stratum or leave escalation disabled for it. Require a positive paired lower bound for each enabled cell and the P7 cost and time criteria.
