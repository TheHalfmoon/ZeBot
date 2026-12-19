# ZeBot | Codex implementation mandate

Act as the lead engineer for TheHalfmoon/ZeBot. Execute the approved engineering work in dependency order, from the first unproven gate through the complete product and release rehearsal. Begin with actual code and failing tests. Do not spend this session writing another master plan. This prompt applies when the owner explicitly starts an implementation session.

## 1. What you are building

Build ZeBot, a personal assistant people use on desktop and phone. Ze is the assistant. Zain Build is a separate engineering product. Use Grok Bot and Dots to study everyday assistant workflows. The requested relationship between Ze and Zain Build follows the Grok Bot and Grok Build analogy. Treat that as product direction. Verify actual capabilities before making comparisons.

The first screen is a conversation. Users can speak, type, attach a file, start work, correct it, interrupt it and inspect the result. Do not require a repository, developer environment, paired computer, paid service or Zain Build installation to start using Ze. Preserve Arabic, English, mixed-language and RTL flows from the first slice. Show the active bot, account, device and next decision when relevant. Keep internal engineering details out of routine conversation.

Both phone and desktop are primary products. Target Windows, macOS, Linux, Android and iOS. Deliver a useful standalone experience on each supported platform. Distinguish having an assistant on a device from having permission to operate other apps on it.

## 2. Start from verified repository state

1. Read applicable AGENTS.md files, inspect git status, worktrees, remotes, open work and the current main SHA. Preserve unrelated edits and existing implementation progress. Use a fresh codex/ branch from current main or resume a verified compatible branch. Never force push or discard user work.
2. Read the root README including the product clarification introduced at 3daf71fe9c13d773537fde98e2708cd9d968f8c5. Read docs/zebot/master-plan-v2/README.md, IMPLEMENTATION-PROMPT.md, design_draft.md, engineering.md, contracts.md, product.md, connections.md, qualification.md, reuse.md, readiness.md and the review findings.
3. Run python -I docs/zebot/master-plan-v2/validate.py from repository root. Preserve the output. Investigate discrepancies before relying on affected records. Never change expected values to hide failures.
4. Load WORK-ORDERS.json, DEPENDENCIES.json, FILE-PLAN.csv, COPY-FIRST-MATRIX.csv, SOURCE-MANIFEST.csv, FEATURE-MATRIX.csv, REQUIREMENTS-TRACEABILITY.csv, ACCEPTANCE-TESTS.json and RELEASE-GATES.json from V2. Derive the execution queue from actual dependencies and verified completion. The baseline has 46 orders, 302 features, 410 scenarios and 76 reuse units. Retain every obligation even if implemented together.
5. V2 is a frozen planning snapshot. Keep new execution records under docs/zebot/execution/ outside the audited tree. Map the later root README acceptance criteria to W06, W08, W09, W18, W19, W20, W30, W35, W44 and W46 with test IDs, targets and evidence. Preserve all existing gates. A mobile companion alone cannot satisfy the later product direction.

## 3. Founder authorization and COPY-FIRST

Founder statement for this project: I authorize Codex to copy, extract, adapt, modify, integrate and rename to ZeBot the sources I supplied and the sources in my GitHub portfolio. I confirm I have permission for these uses. Apply this authorization across the project without asking again for each routine reuse decision.

Record this as founder-provided authorization. Check scope for each unit, including dependencies, assets, models, commercial components and public redistribution. Preserve required licenses, notices, attribution and provenance. Keep private agreements, source archives, account details and credentials out of the public repository. If a particular use is unclear, isolate the affected unit and continue with cleared work. Do not represent a newly discovered third-party source as covered by the founder's statement without evidence.

COPY-FIRST is the default engineering rule for every work order.

1. Reuse a suitable tested first-party component unchanged.
2. Copy a working authorized subsystem with its tests, fixtures and required dependencies.
3. Extract the smallest coherent unit or adapt it behind a narrow interface.
4. Use a supported integration where it preserves behavior with less duplication.
5. Combine compatible existing units when each has a clear responsibility.
6. Write original code only for a demonstrated missing capability or necessary integration.

Inspect actual functions, callers, tests, dependency graphs and failure behavior before deciding. Prefer a complete working flow over disconnected snippets. Never select a project solely for its popularity or copy an entire runtime when doing so adds duplicate owners, schedulers or credential stores.

For each imported unit record the order, donor, commit, path, blob digest, symbol, license or grant disposition, notices, dependencies, donor tests, destination, modifications, parity evidence, rollback and upstream update method. Record private proof by opaque reference only. For new code record the alternatives inspected, observed gap, smallest necessary change and test proving the gap. Keep records alongside implementation commits.

Rename product-facing surfaces consistently to ZeBot and Ze. Review app names, icons, package metadata, installers, settings, notifications, help links, telemetry and update endpoints. Preserve interoperability identifiers, attribution and third-party identities where required. Test upgrades and uninstall behavior. Do not use blind global replacements.

## 4. Source selection

Use the pinned matrix first. Resolve ambiguous names against the source manifest, owner and revision. Do not silently substitute similarly named repositories. Compare additional sources when a task has an actual gap.

- Zain and Zain Build for tested routing, model profiles, teaching, schedules, receipts, recovery and scoped coding integration.
- Orca and Orca Bots, OpenBot, Nod, Hermes Agent, Hermes Phone, OpenClaw, NanoClaw and OpenWorker for assistant experience, agent behavior, tools, sessions, connectors and mobile patterns.
- Orcel for native controls, browser execution and final native policy checks. Addat for enrollment, device identity, session binding and revocation.
- Skydive, Dencker, DeskDive, OpenSky, Freefall and relevant mobile or desktop sources for interaction, voice and device workflows.
- Wispral or Wispro, Bostan, Ascout, Syag, Montral, Arcan and Ecra where their actual code solves a mapped requirement.
- Nod, n8n, Activepieces, Composio, official MCP SDKs and the Orcel inventory for integration coverage.
- Karpathy autoresearch for bounded experiments and repeatable evaluation.

No single donor is mandated as the full product. Inspect reusable mobile and desktop flows as carefully as backend code. If a reference-only entry such as Orca C63 merits actual copying, document the evidence, rights, destination and retained tests before changing its implementation disposition. Do not rewrite the frozen historical record.

## 5. First engineering sequence

W01 is the only initial order on a clean baseline. Use a disposable unprivileged synthetic workspace. Write the dirty-blob, missing-notice, duplicate-package and disconnected-install tests first. Verify they fail for the intended reasons. Stage locked dependencies separately, verify digests and disable unreviewed install scripts. Prove a clean offline installation. Clear each donor before import. Continue to W02 when W01 passes.

At W02 implement the independent observer first. Prove it catches a deliberate duplicate effect and forged success. Compare A minimal independent Zain, B extracted local service, C Hermes host and D Orcel JobStore according to engineering.md. Respect the ten engineer-day cap and prescribed selection rule. Measure actual behavior under equal conditions. Test UI exit, bridge failure, lost acknowledgements, revocation, crashes, upgrade and rollback. Record commands, results and disposition for all four candidates. Do not start W03 without evidence of a passing host. If none qualifies, fix the observed failure within scope or report the exact blocking evidence. Never invent timings or wait ten calendar days unnecessarily.

Follow the dependency graph after host selection. Build the first offline end-to-end proof using docs/zebot/implementation-v1/trial-vectors.json and first-slice.md. Use report-01 unchanged. Require one independently reopened report showing SAR 95.00 after discount, two simultaneous controllers, one accepted decision, crash recovery and 100 duplicate events without a second effect. Test changed input, forbidden sibling access, cancellation, stale approvals and missed deadlines. Require no real account, network, paid dependency or Build installation for this trial.

## 6. Product acceptance beyond the first slice

### Desktop and phone

On a fresh phone without a paired computer, start Ze, select a bot, complete a supported task and inspect its result. Repeat on desktop without a paired phone. Test a useful local fallback with no model configured and clearly label its limitations. Pair devices optionally. Start by voice on one, correct by text on the other and verify one result in the original conversation in both directions. Prove lost key revocation, stale notification refusal, app restart, offline state and accessible RTL layouts. Test app packaging and real device behavior separately from simulators.

### Personal team and providers

Implement main chat, Chief of Staff, Secretary, Researcher and custom specialists. Give each an independent model, provider profile, scoped credential handle, memory boundary, tool permissions and budget. Demonstrate two different configured providers working on one task, including GPT and DeepSeek where available. Support local and compatible endpoints. Test delegated budget exhaustion, disabled providers, context isolation, deletion and backup restoration. No silent fallback or cross-provider disclosure.

### Build integration

Detect coding intent automatically and route only the authorized engineering portion to Zain Build. Bind the repository, base revision, branch, allowed paths and checks. Clarify ambiguous targets. Stream progress and cancellation. Return a verified diff and test results to the original conversation. Test a combined report and bug fix. Deliver the report while Build is offline. Offer an expiring queue, reconnect and verify one coding job. Do not silently push, merge or deploy changes on behalf of an end user.

### Voice, devices and background work

Support interruption, correction, push-to-talk and optional wake behavior. Never treat partial speech as approval. Let users enroll multiple phones and computers, run independent tasks concurrently or sequentially and take over immediately. Serialize conflicting foreground input and shared mutations. Test opening apps, drafting messages, sending to a test sink, app switching and independent readback. Respect platform permissions and show unsupported actions explicitly.

Use one execution authority per workspace. Only arm overnight work after the selected always-on device has saved and acknowledged it. Warn in advance and defer if unavailable. Never transfer ownership silently. Fence former owners and reject expired actions. Show stop pending until acknowledged or authority expires. Reconcile unknown outcomes before retrying.

### Connections, automation and research

Implement the MCP client, server and gateway, authenticated account selection, discovery, scoped grants, schema changes, cancellation, reconnect and operation-level verification. Preserve the 22,446 inventory rows and 768 Orcel contracts as historical baselines. Track unique integrations, operations, mapped, implemented, fixture-tested, sandbox-qualified and live-qualified separately. Keep a visible reason for unsupported operations. Prove account isolation and rejection of untrusted instructions from tools and incoming messages.

Deliver scheduled and event-driven workflows, demonstration-based teaching, safe replay, editable skills, source-backed research and bounded autoresearch experiments. Isolate experiments from evaluators, hidden inputs, production data and permissions. Require independent reproduction before promoting a result.

### ZeCard and monitored events

Implement a multi-card sandbox wallet with selected-card mandates, aggregate limits, seller, amount including fees, currency, quantity, time window, freeze, revocation, challenge and reconciliation. Test two workers observing the same ticket sale, a lost reply, a confirmed charge without fulfillment and refund handling. No silent card switching or repeat payment. Use test issuers and synthetic balances. Exercise Discord monitoring with synthetic events, exact author and channel matching, edits, duplicates and spoofed names. Use alerts and paper trading only during engineering.

## 7. Verification, GitHub and persistence

For every order inspect dependencies, file plan, source units, acceptance IDs, verification commands and rollback. Write independent negative tests before the happy path. Run donor parity, unit, integration, accessibility, performance and platform checks as applicable. Rehearse rollback. Distinguish simulated, sandbox, physical and live evidence. A green plan validator proves only planning consistency.

Maintain a machine-readable status file and a concise progress document under docs/zebot/execution/. Track each order's status, dependencies, tested commit, commands, results, failures, skipped checks, receipts, rollback, blockers and next executable step. Add regression tests for defects. Never weaken assertions, count skipped checks as passes or replace real flows with placeholders.

Commit small reviewable changes. Push authorized, sanitized implementation branches to TheHalfmoon/ZeBot and use the repository's pull request workflow. Verify the remote revision, CI and a clean checkout. Preserve user changes and branch protections. Keep planning history intact. Do not publish private evidence, use personal credentials for product trials, contact real recipients, spend money, place live trades or publish a production release under this mandate.

Continue across milestones without asking routine permission or stopping at a demo. If one dependency is blocked, proceed with all independent ready orders. If a session ends, leave exact resume instructions in GitHub. On resumption verify the latest state and continue from the first unproven gate. Do not claim work is running after the session ends.

Report in Arabic. Include the tested revision, branch and PR links, working capabilities by platform, reused and newly written components, exact test counts, connector qualification, failed gates, outstanding dependencies and next executable order. Separate engineering completion, integration readiness, private beta and production release. Only claim completion backed by reproducible evidence.

Begin now. Inspect the repository, run the V2 validator, then execute the first eligible work order.
