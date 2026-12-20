**No host qualified.** A and B survived the synthetic safety checks. Physical P1 evidence is missing. C and D failed the single-authority screen before performance testing. These results keep W03 and all its dependents closed.

The tested code is [0d21a05](https://github.com/TheHalfmoon/ZeBot/commit/0d21a05c33c5defc6ce3a53e3fcd77673f891628). [Run summaries and prior failures](W02.json) · [Redacted raw samples](W02-observations.csv) · [Reuse and notices](reuse.md) · [Commands and dependencies](status.json)

| Host | Entry and observed result | Maintenance boundary |
|---|---|---|
| A | Minimal Zain Layer.launch with in-process view ports. Synthetic pass, no physical P1 | Five adapted shared donor modules and one reduced activation graph. No separate app-to-owner protocol. |
| B | Local Effect service with two external IPC views. Synthetic pass, no physical P1 | Same five adapted modules and one local message interface. Product protocol remains unversioned. |
| C | Hermes start_gateway preflight. Automatic cron off. The bootstrap retains cron_run_now_verb on the control socket. No live gateway started. | Would require removing the manual control path and integrating the session writer. Uncosted. |
| D | Orcel JobStore persist_and_apply. Three offline durable_jobs tests passed. append_shared persists a separate journal outside the SQLite decision. | Would require replacing the journal transaction boundary. Uncosted. |

A and B share C12, C14, C15, C16 and C76 adaptations, unchanged C11 and C75, plus a synthetic due query. Controller and peer instrumentation are common test code. Neither host has a final package or a complete maintenance score. Do not break ties on these estimates.

| Device and host | Runs | Start p95 ms | Decision p95 ms | Reopen p95 ms | Settle p95 ms | Peak recovery KiB |
|---|---:|---:|---:|---:|---:|---:|
| Windows A | 180 | 591.83 | 8.25 | 667.59 | 14.52 | 111348 |
| WSL A | 180 | 524.85 | 11.16 | 533.65 | 10.9 | 133356 |
| Windows B | 180 | 449.36 | 8 | 425.02 | 13.41 | 110516 |
| WSL B | 180 | 545 | 15.18 | 573.69 | 11.92 | 133392 |

Each comparison used 10 runs per cut and 100 replay deliveries per run. Both hosts had zero duplicate target writes and zero writes after revocation. Killing the owner after consume held the permit without resubmission. Killing it after a write led to one reopened file. The unavailable-lookup case held the single unconfirmed artifact. The planted 9501 amount was rejected. Losing a previously verified file produced a hold, with no retry. Null, missing and malformed inputs were refused before spending. Each host faced another simultaneous owner launch, a killed relay, closed views, version upgrade and a schema reversal. These are real process and SQLite faults with a synthetic filesystem peer. The UI is instrumented CLI views only.

Times are development observations on one i5-13420H laptop with 16 GiB, including concurrent isolated profiles. Start and reopen include process launch. Decision measures in-host transaction time for the 170 cuts reaching acknowledgement. Settle excludes replay. Peak is owner RSS only. WSL shares this hardware. No cold, warm, idle, battery or total footprint claim follows. The initial failed comparison and earlier harness are separated in the evidence.

Run node labs/owner-spike/index.ts compare --offline --profile report-01 from the installed checkout. Individual trial commands appear in [base-decision.json](base-decision.json). For C set ZEBOT_SCREEN_C to a private locked Python environment with pyproject.toml, uv.lock and gateway/{run,run_bootstrap,run_sessions_only,cron_fire}.py at the specified pin. For D point ZEBOT_SCREEN_D to a reviewed disposable Orcel export with the Rust 1.97.1 cache. Missing roots return unmeasured. Never provide an active profile.

Within the ten engineer-day cap in ADR 01, test packaged A and B on an i5-1135G7 Windows 11 laptop and an M1 MacBook Air, both with 8 GiB and SSDs. Freeze OS, health, power, temperature and fixture. Run 30 rebooted starts, 100 warm starts, three paired 30-minute idle tests with one view, three paired eight-hour battery tests and the entire safety suite on each. Reject any safety failure immediately. Repeat a resource miss once, preserving the original unless an independent observer invalidates the setup. Rank measured passers only by changed modules plus maintained protocols, worst installed bytes, worst cold p95, then A, B, D, C. Repeat the dependency and ownership review for a non-B winner. See [qualification](../master-plan-v2/qualification.md).


### Reproduction and scope

Use the individual commands in [base-decision.json](base-decision.json) and preserve all returned JSON. A successful command records observations. Only the selected field communicates a decision. All final samples share the digest in [W02.json](W02.json). There are 720 comparison cases and 360 additional Windows trial cases. The 14-cut data is historical only. In those earlier runs the before-decision loop scanned for recovery without delivering an event. Its old replay count is corrected to zero. The new runner delivers the original event even when it lacks an approval and separately checks an altered binding. After independent review it also refuses malformed, null and missing input and rechecks successful receipts on startup. The reviewer passed 18 synthetic cases and four additional in-memory probes. The disk and process run is separate.

For a private runtime-only check, use git archive on the tested revision with package.json, pnpm-lock.yaml, pnpm-workspace.yaml, labs/owner-spike, tools/intake/package.json, tools/intake/notice-check.ts and fixtures. Extract to an empty directory. Put the reviewed platform Node binary and its license in bin. From this directory run pnpm install --offline --prod --frozen-lockfile --ignore-scripts using the reviewed store. Check that TypeScript and @types are absent. Run the following with the packaged binary.

~~~sh
node --input-type=module -e "import {trial} from './labs/owner-spike/controls.ts'; for(const host of ['A','B']) console.log(host,(await trial(host,1)).length)"
~~~

Only Effect was installed. Each candidate passed all 18 cases in each package, including 1,800 event deliveries. The combined lab contained 3,040 files per platform. Summed logical bytes were 162,177,718 on Windows and 207,174,094 in Ubuntu WSL. These include the lab, both variants, Node and package metadata. No GUI, installer, signed service, idle baseline or full descendant memory instrument was present. Do not score these figures in ADR 01.

For strict private parity, set ZEBOT_REQUIRE_SOURCE=1, the three Git roots ZEBOT_SOURCE_ZB, ZEBOT_SOURCE_AD, ZEBOT_SOURCE_OC and the two approved extracted roots ZEBOT_FILES_R023 and ZEBOT_FILES_R191. All 13 W02 pins and the additional Addat verifier matched. Clean public CI has no private roots. It checks the recorded pins and the admitted files and reports unavailable sources separately.
