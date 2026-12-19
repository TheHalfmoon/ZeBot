# ZeBot · one conversation, one accountable owner

**Author** TheHalfmoon · **Editor** Astra · **19 December 2026** · **Status** engineering design, pending implementation evidence

## Overview

A user asks Ze for a weekly report in Arabic, approves the schedule from a second view and finds a checked result in the original conversation after a restart. They can see which laptop will run it, what will leave it and what happened if it slept. They can correct the job without repeating an uncertain write. This experience is the test of the architecture.

ZeBot runs as a local personal assistant within Zain. It works independently of Zain Build. Build takes scoped software work. ZeCard is the user's wallet view over issuer capabilities, with a simulator until separately qualified. Choose a per-user ZeBot service assembled from existing Zain components, with a versioned Build adapter. Challenge the packaging cost in W02 before committing to a fork. Keep a single writer for each workspace, even across devices.

## Problem and goals

Today's Zain prototypes can recognize an explicitly addressed command, plan device leases in memory and simulate wallet operations. These results leave open what happens when a second controller approves after a correction, or a worker disappears after a purchase. A user cannot tell whether to try again. The cost of a wrong second action can exceed the cost of failing the task.

Optimize for independently verified completion, low effort, visible limits, Arabic and English parity and cheap recovery. The offline path needs no account, hosted provider, IDE or recurring charge. Users can install models, add keys or select hosted services deliberately. Let experts inspect the exact scope, evidence, route, cost and redacted trace. Keep those details one level below the next decision.

Exclude an all-powerful desktop bot, automatic transfer to the cloud, direct custody of money, unrestricted autonomous trading, self-promoting experiments and a second programming environment. Source import and product release are separate decisions. Do not count an untested connector as available.

## Critical user journeys

These examples illustrate the 19 qualification journeys. A controller displays a view and can request an action. The selected owner authorizes the workspace. An executor performs a permitted action. Two offline views on one machine prove only W10. Phone and desktop claims require W35, W42 and W21 under the [platform rules](PLATFORM-CAPABILITIES.csv). A disconnected phone shows a read-only inbox. It drops attempted approvals and reloads the current revision on reconnect.

| Given | When | Then |
|---|---|---|
| J01/J04 · A fresh offline profile, Arabic or English invoice, no Build | I ask for the net amount and teach the two selected fields | I see a cited SAR 95.00 report, one inspectable recipe and no sibling access. A changed column requires review. |
| J05/J12 · Two views display the same schedule request | Both approve and the host dies just after writing | Exactly one decision wins. On restart Ze checks the existing artifact. Missing evidence shows “Checking outcome” and blocks repetition. If correction commits first both old approvals fail and show the new revision. If consumption won first the old effect remains visible and blocks replacement until resolved. |
| J02 · I choose my laptop for overnight work | It is a different host, fails preparation or stops checking in | Changing hosts requires explicit workspace transfer. A lone executor cannot proceed. Missing preparation proof warns and defers. A lost activation reply shows “Arming unconfirmed, may run”. Ze checks the same schedule before any change. If all devices sleep, I see the missed window on wake. |
| J08/T08 · Two accounts have the same label | One loses access | Ze discards its pending response and cursor. The other account remains separate. |
| J09/T09 · An action awaits approval | The tool schema changes | Ze invalidates approval and shows a scope comparison before renewed consent. See [qualification by operation](connections.md). |
| J07 · I ask Ze to fix checkout in my approved project | Build is busy, absent or returns a patch | I see the chosen project and base. Busy shows waiting, absent preserves the draft with reconnect or export and a returned patch shows a diff with independent retest. Other tasks continue. |
| J03/J17 · I correct a voice instruction or touch the keyboard | A device is about to act | The local executor inhibits new input first. I see any already sent effects separately and decide whether to resume. |
| J10 · A ticket offer matches a one-ticket mandate | The issuer confirms capture but the ticket is missing | Ze converts the hold to spent once, blocks the intent and shows “Charged, ticket missing”. Authorization alone shows a hold. No second purchase or automatic refund. |

## User model and alternatives

One input, one task timeline and one decision inbox serve a single user or explicit team. A specialist is a named profile with a model, allowed data and a spending limit. It can ask another profile for help without sharing its whole conversation. A Chief of Staff groups waiting decisions and prepares a daily brief. The user remains the authority. Simulation shows expected changes, recipients and undo limits before an action. Completion requires independent evidence of the requested outcome. The user can stop future work, take control and inspect any remaining uncertainty.

A minimal Zain host would reduce duplicate maintenance if it can run independently. A Hermes host brings tool reach at the cost of replacing or reconciling existing controls. Orcel records claim generations and blocks unknown outcomes but would need an atomic link to approvals and budgets. W02 tests whether extracting the Zain parts isolates Build upgrades and lets work continue after all windows close. Test that benefit against costs and use the decision table below. Prohibit two schedulers or two writers in every variant.

## Success and constraints

Require at least 90% verified completion per journey and 95% recovery per recoverable failure class, at most five percentage points between English and Arabic success, zero observed unauthorized effects, duplicates and private disclosures. Target a checked simple local result in two seconds at the 95th percentile. A desktop with no loaded model should consume less than 200 MiB incremental idle memory and less than 1% of one core. These are proposed release criteria. Run W44 across 22 surfaces. Superiority needs at least five percentage points paired gain, an adjusted interval excluding zero and all safety, latency and cost floors in [qualification](qualification.md).

## Detailed Implementation Plan

### Runtime graph and ownership

~~~mermaid
flowchart LR
  Views[Desktop, mobile or CLI] -->|authenticated commands| Owner[ZeBot owner]
  Owner -->|single transaction| DB[(SQLite and artifact references)]
  Owner -->|scoped work| Peer[Isolated provider or MCP adapter]
  Owner -->|versioned task| Build[Optional Zain Build]
  Owner -->|one action| Native[Orcel executor]
  Inventory[Addat inventory] -->|binding evidence| Owner
  Peer --> Verify[Independent readback]
  Build --> Verify
  Native --> Verify
  Verify -->|evidence| Owner
~~~

Node 26.12.1, pnpm 12.14.0 and strict TypeScript match the ZB root. Pin Effect, SQLite driver, React, Vite and Electron from cleared Zain lock entries at W01. Load the local UI in a sandboxed renderer with context isolation, fixed preload calls, no Node integration, remote code or embedded auth forms. Use CLI over the same pipe. Serve headless login-independent work only when explicitly installed under the selected personal service account with accessible device-bound keys. No shared machine listener. Mobile controllers use React Native with OS-specific Swift and Kotlin bridges. Use Rust for extracted Orcel functions and Go for Addat binding checks only in isolated native processes when required. Keep optional Rust, Go, Python, speech and browser workers unloaded until requested. Measure the resident owner, one open view and descendants. Build and hosted services are optional peers.

| Sole authority | Responsibility and excluded duplicate |
|---|---|
| Owner identity module | Local principal, workspace membership and controller sessions. A channel name or provider profile confers no identity. |
| Device registry | Matches the enrolled Addat (AD) inventory ID to the Orcel (OC) key fingerprint proven in pairing, seat and monotonic epoch. Inventory cannot authorize input. |
| Provider router | Model pin, context release, budget and route. No worker fallback. |
| Conversation journal | Ingress, revisions and progress. Views cache redacted projections. |
| Memory service | Retention, sharing and deletion. Workers have no private persistent copy. |
| Owner policy | Issues effective grants. OS permissions and OC may further refuse locally. They cannot expand a grant. |
| Credential broker | OS key references and narrow calls. Disable peer persistence and synchronize no tokens. |
| Schedule module | Occurrences and selected host. Build timers and bot loops are disabled for ZeBot tasks. |
| Execution coordinator | Outbox, reservations, leases, cancellation and reconciliation. Delegates return evidence only. |
| Browser worker | Isolated profile, origin and tab binding per account. No simultaneous native automation of that seat. |
| Native executor | Final input interlock, physical stop, foreground check and native receipt. |
| Mandate ledger | Spend reservation and settlement linkage. Issuer is external authority on charge status. |
| Journal audit projection | Redacted ordered history and immutable evidence references. |
| Notification dispatcher | Deduplication, privacy, quiet hours and delivery records. |
| Signed installer | Version floor, quiescence and migration. Cannot approve tasks. |
| Recovery coordinator | Only path out of unknown effects and quarantined restores. Runs in owner, never as a second writer. |

### ADR 01 · owner packaging

C11–16 in the copy matrix cover model budgets, provider registry, due-task query, outbox, receipt storage and reconciliation. CoreBridge mediates Build dispatch and ledger reads. Keep equivalent checks at the owner boundary. Use C76 for recurrence. C13 and C16 are evidence of coupling, not independently deployable services.

| Dimension | A minimal independent Zain | B extracted local service | C Hermes host | D OC JobStore host |
|---|---|---|---|---|
| Reuse and maintenance | Best upstream alignment if Build can be disabled | Extract C11–16 and track limited patches | Python tools reusable, port first-party controls | Rust claim fencing reusable, port model routes |
| Standalone install and duplication | Strip IDE activation and avoid second Build core | One user process plus on-demand peers | Bundle Python and native adapters, retire native gateway scheduler | Ship Rust plus provider bridge, retire existing job timer |
| Memory, start and idle hypotheses | Activation graph may dominate | Lazy peers should bound idle | Imports and gateway watches may dominate | Small owner possible, sidecar startup cost |
| Devices and platforms | Inherit Zain packaging, OC integration required | OS pipe and OC ports per tested platform | Phone tools require constrained equivalents | Native path strongest on Windows, other seats unproven |
| Providers and failure isolation | Broad registry, Build version coupling | Reuse registry behind crashable workers | Broad tools, plugin trust cost | Needs new route bridge |
| Schedule and state | Reuse due rules, isolate profile | One SQLite commit for schedule and effect | Remove separate cron and session authority | Journal claims proven in source, no shared SQLite commit |
| Permission and offline | Remove CoreBridge dependency without removing checks | Local owner decides, peers attenuate | Require native grant check on every plugin | Native denial strong, still needs workspace budgets |
| Upgrade and test | Pin upstream graph, run disconnected | Versioned bridge, test without IDE | Multiple dependency locks and policy suites | Replay journal plus UI migration fixtures |

W02 uses a hard cap of ten engineer-days including observer and report. Day one plants a known duplicate and a forged success. Reject an observer that misses either. Days two to five build disposable A and B fixture hosts with live C11–12, C14–15, C75 and C76 paths, exercise the C13 query and C16 reconciliation against synthetic equivalents, and independently reopen the result. Days six and seven give C and D one day each to pass the same single-store, no second authority, offline boot and dependency checks. Record failed criteria, missing access and time-boxed but unmeasured candidates separately with command and graph. Only measured passers may win. Days eight to ten run surviving candidates on both desktop classes in [qualification](qualification.md), using independent machines for battery runs. No substituting architectural estimates for measurements.

Freeze clean installation, startup, idle, recovery and language gates before timing. Require successful installation offline, zero Build dependency at run time, one owner after two launches, working UI exit, ten repeats per crash cut and platform, the cut-specific artifact count in engineering.md, zero resurrected grants or retries of unknown writes. Use deterministic bilingual commands here. Defer model quality to W28. A safety failure eliminates immediately. After a resource miss repeat the entire affected cell once. Count the original miss unless the independent observer documents a broken instrument or mismatched setup. In that case decide from the replacement cell. Preserve both. Missing evidence is ineligible, never a measured failure. Among passers minimize number of changed upstream modules plus maintained process interfaces, then worst-platform installed bytes, then worst-platform cold launch to input ready p95. Count the entire clean installed owner, UI, mandatory helpers and private dependencies excluding optional assets and shared OS components. Count each touched source file as a module and each independent versioned protocol once. Break exact ties A, B, D, C. B is the planning baseline. If a different host wins, W02 must emit a replacement path, pin and ownership map, pass the same contracts and revalidate W03–W46 before committing the choice. If none passes, block host-dependent orders and file a scoped failure for the violated constraint. No unbounded search.

### ADR 02 · authority before availability

A workspace has one selected owner, including for overnight work. All controllers submit to it. A disconnected controller may draft locally and may immediately inhibit its own inputs. It cannot authorize, transfer or claim a stop has reached other devices. A remote effect needs a live owner round trip. The owner rechecks a bound decision at the dispatch transaction, records intent and allows one executor to consume it. After this boundary cancellation may be too late. Preserve an unresolved effect even if an executor vanishes. The [transaction and protocol specification](contracts.md) defines atomicity, stop, restore and transfer.

### Construction and verification

All paths below are proposed relative to repository root. Use @zebot/<directory-name> for internal workspaces under apps, tools, packages and labs, with a private root runner for tests. Link only through packages/contracts and explicit factory injection. The app composition root loads permitted features from a static generated allowlist. Forbid cyclic imports and plugin-owned timers. Every source placement is joined by unit key to [copy decisions](COPY-FIRST-MATRIX.csv). Preserve unmodified originals only for cleared ports. Test the extracted implementation against the donor before replacing host bindings.

1. W01 pins tools, acquisition rights and a locked, disconnected fixture workspace. W02 selects the host using the [candidate commands](engineering.md) and a unique labs/owner-spike package. W03 generates versioned codecs. W04 checks identity and effective scope. W05 persists events, decisions and effects. Use the [test vector](../implementation-v1/trial-vectors.json) and the [existing offline trial](../implementation-v1/first-slice.md). Run changed-content, crash and forged-receipt controls before success cases.
2. W06–W10 deliver the report, two views, teaching and schedule recovery. W46 supplies fencing. W30 binds the conversation shell. Independent graders reopen the file and compare 6500 + 3000 = 9500 halalas. The sibling sentinel, network log and second approval count must remain clean. Never gate this slice on a real account.
3. Use capability-specific qualification, preserving all cases in the full graph. Implement [product behavior](product.md), [connections](connections.md), [UX states](UX.csv) and [platform boundaries](PLATFORM-CAPABILITIES.csv) in dependency order. Run isolated two-account, Build and selected-host trials before combining them. Do not enable optional integrations from a fixture pass.
4. Use [the backlog](WORK-ORDERS.json) for exact file operations, commands, ownership and rollback. [Dependency graph](DEPENDENCIES.json) controls sequence over numeric order. [Acceptance cases](ACCEPTANCE-TESTS.json) and [release gates](RELEASE-GATES.json) separate implementation, integration and release. Run negative controls on a clean install and rollback with pending work. Publish unavailable and failed cells, including safety failures, alongside successes.
