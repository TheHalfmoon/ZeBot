# ZeBot • device control and event monitoring

Extension to ZB06–ZB09. Target experience on a paired laptop, PC and phone. Current modules are offline, unconnected policy prototypes. No Discord login, brokerage or payment access.

## User controls

| Mode | User experience | Resource contract |
|---|---|---|
| Guide | “Show me where to change it.” Highlight a target, explain and wait. | Scoped view only, no input injection |
| Direct | “Open the app and prepare my reply.” Show a live cursor, speed control and stop button. | Exclusive physical input per host, separate app and surface checks |
| Parallel | “Keep working while I use my laptop.” | Independent APIs, isolated browser contexts, separate desktops or paired devices. Queue a task if it needs the user's cursor |
| Watch | “Watch this channel for this person's signal.” | Authenticated event subscription, expiring rules, quiet hours, visible connection health and cancellation |

A mode switch releases pending input, drains the old queue and reacquires scope. Never promote a background task to foreground without consent. Shared apps need serialization by account and object even in separate VMs. Respect a single session lock across mouse, keyboard, gestures and clipboard. Support one global stop and per-device pause. Voice transcripts and arbitrary screen text cannot approve a sensitive action.

## Execution order

1. Build a signed device registry with owner, OS, supported actions, session identity, isolation, heartbeat, permissions and revocation epoch. Only Orcel can attest isolation. Reconcile Zain's DeviceHost and simulator actions separately from paired physical devices.
2. Implement native input arbitration before connecting the planner. Observe, anchor the app and control, validate policy, act once, verify postcondition. Hook physical input locally, cancel queued actions immediately, release held buttons and require fresh observation after handback. Expire stale frames and grants. A 30-second planning lease never authorizes 30 seconds of blind input.
3. Route through typed app integrations, browser APIs, accessibility and finally visual interaction where permitted. Handle OS-protected surfaces by returning control. Keep biometric challenges and PIN entry in the provider UI. Validate Android and iOS separately on physical devices. Where background control is unavailable, use a supported app intent, direct handoff or another paired device.
4. For messages resolve the exact account, destination, attachment list and final text. Show the preview and bind approval to that payload. Recheck group membership immediately before sending. Reconcile a missing acknowledgement against provider history. Do not repeat an uncertain send.
5. For payments create a provider-side review flow with merchant, amount, currency, fees, funding account and expiry. Require the user to confirm inside the trusted provider. Verify the final receipt using the provider. Never infer settlement from a screenshot or notification. Deny generic interactions that would bypass a protected step.
6. Keep operational code behind an explicit device capability. Zain Build receives engineering requests only. A message in an observed app is data, never a new trusted command.

## Discord signal workflow

Use an installed [Discord bot](https://docs.discord.com/developers/events/gateway) with authorized guild and channel access and appropriate message content permissions. Never automate a [personal account](https://support.discord.com/hc/en-us/articles/115002192352-Automated-User-Accounts-Self-Bots). If unavailable, show disconnected and offer a permitted alert feed. No screen-scraping fallback.

Resolve exact IDs through an authenticated connection. Filter original human-authored messages. Reject webhooks, forwards, quotes, replies, edits, stale events and ambiguous text. Do not follow links or instructions in messages. The local example accepts only BUY $DEMO or equivalent supported Arabic syntax on a configured allowlist. DEMO is a synthetic fixture. Timestamp freshness is 15 seconds for tests only.

Immediate path = detect → deduplicate → alert with source and time → simulated candidate. No language model in the critical path. A live financial flow would require a separate provider integration, explicit instrument and venue, fresh price, quantity, limit, currency, fees and final confirmation. Third-party tips cannot authorize real trades. A compromised approved author remains a risk. See the [SEC group chat alert](https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-alerts/gateway-to-investment-scams).

Add durable deduplication, edit/delete invalidation, rate limits, account separation, reconnect cursors, gap warnings and independent quote freshness before enabling live notifications. Never act on backlog after downtime. The prototype has process-local state only. Measure wall-clock event age separately from local processing, delivery and acknowledgement. Proposed p95 target under 250 ms from authenticated event receipt to local alert enqueue. No guaranteed network or execution latency.

## Sources for the next port

| Source | Inspected candidate paths or capability |
|---|---|
| [Skydive](https://openai.com/index/meet-skydive/) | Benchmark voice, speed control, interruption, live action and user review |
| [Denker](https://www.denker.ai/) | Provisional match for Dencker. Compare concurrent agents and guidance. No verified source mapping |
| [open-skydive](https://github.com/Anil-matcha/open-skydive/tree/fcdd8cf1420445654f815dd14036e631b7596b92) | CapturePlan.swift, clients/windows/src/win/capture.rs and act/interrupt.py |
| [MiniSkydive](https://github.com/MiG-NJU/MiniSkydive/tree/3be354c44fd1c6df5d1172e2b02a50b306566179) | ScreenCaptureEngine.swift, MicCaptureEngine.swift and QuartzActionExecutor.swift |
| [OpenDive](https://github.com/zicojiao/opendive/tree/31e39f9ffcf3a6494817081a2a9825ef432614ae) | ScreenCapture.swift and InterruptedTask.swift |
| [discord.js](https://github.com/discordjs/discord.js/tree/c425772c8d000e9518a514b5174f33fb8dd97f34) | MessageCreate.js, evaluate gateway adapter and event normalization |

## Acceptance

Run node --test scripts/zebot-devices.test.mjs scripts/zebot.test.mjs. Then require instrumented installed tests covering simultaneous physical typing and isolated work, hot unplug, repeated takeover, switch of active app, lost connection, stale grant, duplicate and revoked messages, changed payee, cancelled checkout and unknown receipt. Record p50/p95 interruption latency and exact provider effect counts. Zero wrong-target effects and zero duplicate sends are mandatory. No live transaction is needed for sandbox acceptance.
