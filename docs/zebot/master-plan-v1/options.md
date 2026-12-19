# Decision material for EGM brainstorm

No architecture has been approved. The question is whether one request can survive failure while ZeBot operates independently of Build. The strongest prior plan assumes Zain's server is present. A mandatory engineering environment would make a non-developer install harder. Extracting its internals too early risks a second scheduler, account vault and trust policy.

## Options to challenge

| Criterion | A · Zain-native module | B · Local service with versioned Build bridge | C · Adopt Hermes with native adapters |
|---|---|---|---|
| First useful result | Fastest reuse when Build is already installed. Separate distribution needs shell extraction. | Standalone can handle J01 before Build is installed. Requires packaging and discovery. | Existing platform tools and sessions accelerate a hosted or workstation demonstration. |
| State and upgrade | One server and existing state. Coupled releases. | One user-scoped execution owner shared by both surfaces. Bridge version skew and migration require tests. | Existing gateway state competes with Build, memory and job ownership. Fork upgrades are expensive. |
| Startup and memory | Minimal incremental work for an open IDE, potentially heavy for an assistant-only user. | Demand-start workers may save idle resources. Another process and IPC have costs. | Python gateway and plugins bring an additional environment. Lazy loading may reduce startup. |
| Offline and recovery | Local on the workstation. IDE exit must not strand jobs. | Local without Build. Sleeping or disconnected owners cannot promise overnight work. | Local gateway can run continuously. Plugin dependencies can require hosted services. |
| Failure isolation | A provider fault can affect the engineering server. | A dead bridge delays only its Build child if the receipt boundary works. | Isolation depends on confining plugin code and removing bypass routes. |
| Trust | Closest to existing Core policy and credentials, but broad engineering rights require narrowing. | Most explicit boundary, with new authentication and confused-deputy risks. | Reconcile third-party tool trust, plugin execution and memory with native denials before use. |
| Mobile | Needs companion access to an engineering installation. | Phone can be a client of the selected owner, using supported local intents independently. | Hermes Mobile is a head start. Gateway and phone execution are separate. |
| Maintenance and migration | Fewest new seams. A standalone shell might still depend on Build internals. | Stable narrow contract and independent releases at the cost of two-version testing. | Largest inherited behavior surface and long-term upstream merge burden. |

**Provisional first choice is B.** Test a single local owner which both standalone and Zain can reach. Reuse existing services through supported calls. Where an existing service is tied to the IDE, evaluate extracting its tested unit once for both hosts. Keep one active writer for each task, schedule and external effect. Never have both the old and new scheduler fire the same rule.

**Runner-up is A.** It wins if the Zain server can ship in a minimal assistant-only package, keep running through UI exit, isolate Build faults and meet the same offline, install and resource tests with fewer maintained boundaries. Reverse B if a clean upgrade or rollback can leave two writers, if revocation does not cross the bridge before dispatch, or if incremental idle and startup budgets fail on two target hardware classes. Consider C first only if the existing gateway can pass the same denial, provider pinning, zero-egress and recovery tests without a parallel policy or persistent fork. No cost or memory estimate here is a measurement.

## Dependencies to prove before choosing

- Identity precedes retrieval and routing. Personal and work accounts, organization, workspace, principal, bot revision and originating conversation must be distinguishable even when labels match. A specialist starts empty. A task may narrow grants. No message, voice, model or imported skill can expand them.
- A durable decision precedes dispatch. Expose an understandable state such as queued, active, waiting, verifying, partial, unknown outcome, cancelled or complete. Keep one request identity, separate attempts and an effect key. Persist the pending effect before handoff. Crash after dispatch goes to lookup or human reconciliation. Cancelling blocks new effects and reports outstanding ones. Do not promise exactly-once delivery across suppliers.
- A consented connector or supported intent precedes browser access, then native accessibility and finally bounded visual input. Addat identifies enrolled devices and approved transport. Orcel owns native policy and the last check. Enrollment generation, engine binding and pairing epoch are independent. Device nicknames and equal string IDs cannot substitute for them.
- A Build request needs an authorized project, immutable base, selected branch and isolated workspace. Explain and plan are read-only. Edit only the confirmed scope. Preserve dirty work. Missing Build returns a useful diagnosis and an opt-in expiring queue. Merge, deploy and release stay separate. The result travels back to the original private thread with a diff, receipts and missing checks.
- A result needs an independent postcondition. Reopen the workbook, verify the provider object or repeat the failed checkout. A successful tool response alone cannot close the request.

## Experience constraints that distinguish the options

A normal user starts in main chat. Optional private chats include Chief of Staff, Secretary, Watcher, Buyer, Finance, Travel, Researcher, Builder, Device Operator and custom teams. Show current owner, model, spend, device, destination, stop and outstanding decisions. Keep API spending separate from ZeCard. Test GPT, DeepSeek, Claude, Gemini and local routes as independently pinned accounts. Missing accounts fail visibly. Bound delegation depth, parallelism and cost. Preserve private handoffs, memory isolation, user correction, expiry, deletion, export and private sessions.

Try the correction “افتح التقرير على اللابتوب… أقصد جهاز المكتب”. Partial speech may preview. No action until the final target is stable. Keep mixed-direction file names legible, announce the target to a screen reader and let keyboard and physical stop preempt inference. One listener owns the turn. Scope camera, files and capture explicitly. Guide never injects input. Direct has one seat owner. Parallel needs verified isolation. Watch uses authorized events. Disable input on manual takeover, release buttons and clipboard ownership, require at least three quiet seconds, explicit handback and fresh focus. A disconnected device has unconfirmed stop until verified or its lease expires.

Run one seat, one physical phone per supported platform, two per OS, twelve real endpoints and 50/100 simulated endpoints as separate trials. Start with a canary per platform and build before bounded groups of four. Test shared application locks, quiet hours, backpressure, thermal limits and revoked membership. Windows secure desktop, macOS accessibility and capture consent, Linux Wayland portals and X11 isolation need different fixtures. Android notification and clipboard consent and iOS shortcuts and live activity status are limited capabilities. Never generalize from a controller or emulator to unrestricted physical input. Use supported intents or guided handoff.

The overnight buying trial needs a named buyer, merchant, event, quantity, expiry in Asia/Riyadh, one card, all-in cap, authorized feed and issuer-supported prior mandate. Keep linked and prepaid balances distinct. Test recurring mandates separately. Freeze and removal stop new spending but retain refund correlation. A bank challenge waits for the user. No alternative instrument, checkout bypass or raw payment data in prompts or capture. Official Discord bot alerts stop at simulation. Actual securities orders always require separate provider confirmation. No live financial work is authorized.

## Friction and scope decisions to revisit

| Assumption | Cheapest falsification | Reversible default |
|---|---|---|
| Users want a workforce on day one | Compare a single selected-file task with a team setup flow in J01 | Hide team setup until requested |
| Users will tolerate a permanently online owner | Run J02 and J10 across sleep and network loss | Local-only, show next available run and missed windows. Never silently forward work |
| A directory is enough for discovery | Rename two identities, expire one, then change an operation | Show tested status, source, destination, scope and account before each action |
| Users can trust proactive reminders | Insert stale commitments, price-only noise and already answered mail | Deduplicate and limit interruptions. Suppress dismissed rules until material change |
| A single app permission covers all bots | Change the recipient after approval and replay from a sibling | Deny and request new consent only for the changed payload |

Drop parallel policy engines, per-donor daemons and vector stores, a second always-listening microphone, raw-screen teaching and generic unsupervised checkout. Preserve J03, J04, J08, J10 and J14 as regression cases. Defer always-on remote ownership until a separate consent and revocation trial, physical fleet claims until J17 and issuer-backed release until independent settlement evidence. Keep the underlying requirements.

**First proposed experiment** combines J01, J04, J05 and J12. Start offline with a synthetic bilingual report, teach a read-only extraction, check totals, approve the reviewed schedule twice from two views, kill the owner and reopen the one resulting artifact. Require one result and a visible stop on changed fields. Next compare J08, J09 and J18 on a disposable two-account peer, and J07 against an isolated Build fixture. This is a decision experiment. It does not reduce the final scope or authorize a build.
