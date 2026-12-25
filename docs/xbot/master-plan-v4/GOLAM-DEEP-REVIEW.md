# Golam engineering review

## Decision and scope

Keep XBot’s W05 workspace owner and journal. Extract the smallest useful validation rules, platform observations and test cases from Golam. Adopt **zero additional authoritative ledgers, schedulers or identity stores**. Do not bundle golamd, the Tauri app or a second policy engine in the consumer installer. The immediate user benefit is precise control over who can contribute, what an agent actually observed, and whether a stopped action is safe to resume.

This is a static review of founder-authorized TheHalfmoon/Golam Git objects. [17 source decisions](GOLAM-SOURCES.csv) pin symbols, code locations, relevant tests, dependency manifests, adaptations, evidence criteria and alternatives. A test named as integration context is related evidence only. No code, credentials or donor binaries were imported. No donor tests were executed here. The execution baseline is TheHalfmoon/ZeBot at 85ae19ed3c205497ad185086beaf1124c8f1fe05, particularly docs/zebot/execution/status.json and the W05, W11, W12, W19 and W46 receipts it indexes.

## Branch drift

The remote inventory included implementation, closeout, qualification, review, planning and spec refs. The bare fetch returned no tags. The table counts .rs paths including tests. Paths and counts establish availability only. Reproduce with git ls-tree -r --name-only at the given SHA and git show SHA:path in an authorized checkout.

|Branch|Observed commit|Rust files|Interpretation|
|---|---|---:|---|
|impl/002-kernel-durable-session-spine|01a6358fe7d62a1abc1c6cc8b3b12eca142c24c7|63|kernel effect_execution.rs contains PreparedEffectDispatch. Preserve preparation versus completion.|
|impl/003-identity-policy-secrets-sandbox|7bb651b0461d507807d3bcba2b3b32f41745252c|109|approval_lifecycle.rs contains reserve_once_approval_use. Reuse consent cases.|
|impl/004-harness-local-intelligence|4955a8b43dcb8cf69d9b424c0a62bac506bec0b8|125|routing.rs contains route_profile and explicit fallback. Hardware suitability precedes preference.|
|impl/005-local-tools-context-memory|92f95339c337a27f8fc88756e99894f971458c0b|207|context_compiler.rs contains compile_l0_context. Keep existing memory authority.|
|impl/006-desktop-computer-control|1c586e1d344b1d60801da95829c647e14ff4dcf4|232|Fullest desktop candidate. Native observation module and restart tests present.|
|impl/006-desktop-computer-control-merge-safety|d2ce8904de3c1204a898c030f25217cfb158a89b|227|Desktop dispatch exists. Native observation file absent.|
|main|13a379ac478a3abaff7ed1da3db14ff9c1ac2188|207|Reusable memory_transition, recovery and routing baseline. Desktop 006 absent.|
|plan/2026-09-13-golam-canonical-direction-v3|5ecc0055ae866a01ba10a90e6ff77021ffe03aca|207|September direction addenda are product proposals.|
|plan/golam-agent-kernel-roadmap-v2|53fdf83d5dd850f3ec1e44d4f0b3381fb9db00c6|125|Kernel roadmap v2 candidate. No new desktop adapter.|
|plan/phone-channel-access|7a93194ba1d1129358f0975d846a0e96b9001392|63|Channel and native pairing contract remains future scope.|
|plan/product-spine-wave-003|8f91db8cc10bff811631328104e48e9b664d9a15|63|PA-003A proposes designated-host topology.|
|plan/program-superiority-2026|a82c4a082f11a76aa447fdcf8a2bd7969aa1366d|207|Program-level roadmap proposal.|
|plan/program-superiority-2026-v2|c85b4b8f0d6ffccb039645803542d75b3bd47f29|207|Tip records Spec 006 planning. No desktop Rust files.|
|plan/source-foundry-wave-002|a935f12adec031bfd47026f801bb3d1e20814c29|63|PA-002A source foundry proposal, no runtime authorization.|

The candidate roadmap is in roadmap/golam-agent-kernel-roadmap-v2.md. The later direction branch’s specs/001-golam-local-agent-os-foundation/program-direction-review-addendum-2026-09-29.md evaluates DBX, Paperclip and Synaplan as planning material. The superiority-v2 tip records a planning merge. Its name alone is a poor signal of usable code. PA-002A explicitly defers adding OpenClaw or OpenSandbox dependencies. PA-003A describes a designated user host as a proposal. Neither amendment licenses automatic deployment or proves unattended operation.

**Source selection matters.** At these pins, main has zero desktop-named Rust paths, the merge-safety branch has 20 and the 006 implementation has 23. Only the last of these includes crates/golamd/src/desktop_observation.rs. The merge-safety tree differs from implementation by 36 files. No branch is assumed to be a production release. Use the main pin for reusable earlier code, the 006 implementation pin for the desktop candidates, and keep 006 behind an adapter until host qualification.

The Phase D closeout under specs/006-desktop-computer-control/implementation/phase-d-closeout.md records a prior test-only path inclusion. Its amended record cites clean head 02db0ce8cb1e0d6ba13aec6da57c1f76e743cc10 and CI 34288135133 across Ubuntu, Windows and macOS. The inspected implementation now exports the module in crates/golamd/src/lib.rs. The same closeout leaves the overall spec incomplete. That is donor-reported history at a different revision. Require XBot’s packaged entry point to invoke each real adapter and record a user-visible result, refusal and stop before advertising that platform.

## Component boundaries

### Session lifecycle and one writer

The 002 kernel separates preparation from effect dispatch. The ledger includes SessionReader and RecoveryScanner, while the effects crate has separate read, idempotent, at-most-once, compensatable and irreversible simulators. The integration cases in crates/golam-kernel/tests/process_kill_recovery.rs and effect_restart_safety.rs exercise interruption around dispatch. Adapt the failure schedules. W05 allocates the one attempt, checks current approval and appends its outcome. W46 checks continuity and handoff authority. No Rust store may independently mark the attempt complete. Consumers project task status by workspace, attempt and monotonically increasing revision.

Keep 003 rules for reserve-once and consume-once approval as reference cases for packages/policy/grants.ts. Bind each accepted action to the current operation, user, account, resource, cost ceiling, policy generation and expiry. A changed operation returns to review. A lost response after dispatch enters reconciliation. Never mint a new attempt simply because the presenting phone was disconnected.

### Local models, context and memory

The 004 route_profile sequence checks requested or pinned profile, privacy and network, availability, hardware, budgets, then preference. Extract this ordering and bounded hardware fixture cases for W11 providerRoutes. Allow explicit fallback only inside that agent’s preapproved choices. A laptop that cannot load the selected local model offers a smaller authorized local model or a pause. A remote replacement needs explicit data-sharing consent. A private local agent’s answer may itself contain private data, so check the intended audience before the chair or a reviewer receives it. ModelBackendSession and HarnessEvidenceSink identify useful stream boundaries. Their presence does not establish support for any particular XBot cloud API or a fitted local model.

In a council, freeze one route version and budget per contribution. Run independent opening responses, then a permitted challenge round and a separate synthesis. Record which reviewers read which excerpts. A revoked provider terminates its stream, discards uncommitted tokens, and leaves the role visibly incomplete. A reviewer’s tool proposal cannot authorize itself. Preserve dissent and identify the missing seat before synthesis.

The 005 context compiler supports bounded retrieval, explicit rejected evidence and limited replanning. Use W12 openOwnerMemory as the only source of eligible facts. Filter by scope, recipient, freshness and erasure before relevance scoring. Copy contradiction and exact-predecessor test cases from validate_memory_transition. Keep both competing facts until the user resolves them. Clear dependent views and block stale exports after erasure. No Golam markdown store, managed writer or background importer may restore a deleted fact. Translate ToolEffectSemantics and finite bounds to W13 operation metadata before enabling any agent invocation.

### Native execution boundary

The following are semantic mappings for an optional host adapter. All paths below are in the implementation 006 tree.

1. **Inspect.** crates/golamd/src/desktop_observation.rs validates the session, limits traversal and reports incomplete or unavailable observations. Conditional paths cover Windows Interactive, macOS and x86_64 Linux X11 or Wayland. Observe only a selected permitted surface, keep sensitive content local, expose truncation, and drop stale views on workspace, focus or device changes. An observation proves neither consent nor successful execution.
2. **Select.** crates/golam-kernel/src/desktop_effect.rs evaluates ordered routes. Prefer a supported domain operation, then an explicitly allowed native or accessibility operation. Browser work stays in the approved browser workspace. No fallback after an ambiguous side effect. Do not generalize the presence of raw-input or pixel route types into a supported feature. A manual handoff remains available.
3. **Supervise.** desktop_authority.rs binds interactive control to a live visible channel. Golam’s channel TTL is 5,000 ms. Treat this as a donor parameter to evaluate against XBot stop and expiry budgets. W19 authorizedDevices checks current enrollment and permission. Invalidate previous grants on takeover. A fresh user decision is needed to resume. apps/golam-desktop/src/main.ts invokes status, pause, stop and takeover through src-tauri/src/host.rs. Adapt the human controls in W30. Keep identity and grants outside the renderer, as in the bounded replies of crates/golam-ipc/src/desktop_control.rs.
4. **Commit once.** desktop_dispatch.rs rechecks binding and target evidence. A backend reporting a commit without sufficient post-observation is ambiguous. Attach the prepared intent reference, target, permission generation, observation reference and disposition to the existing W05 attempt. The types, binding, state and effect stores under crates/golam-ledger/src/desktop_control_evidence/ are a field checklist. Avoid introducing a new SQLite database.
5. **Recover.** desktop_reconciliation.rs distinguishes terminal repair, reconciling and manual review. Reproduce crates/golam-kernel/tests/desktop_reconciliation_restart.rs against W05. Kill between preparation and receipt, restart, verify an independent observation, then reconcile or leave a visible hold. Count backend attempts before and after restart. A later cancellation suppresses pending work while already committed effects remain in history.

Proposed worker interface for these mappings, subordinate to [the API contract](API-CONTRACTS.md). A versioned request carries workspace, assignment, attempt, current lease epoch, grant reference, target reference, operation, deadline and bounded observation limits. Replies carry the same identity, status, coverage, reason and evidence reference. Reject unsupported versions and mismatched bindings before acting. Only the owner publishes a final receipt. On adapter failure, disable the affected capability, retain unresolved evidence and continue unrelated tasks.

### Phone and voice

Read specs/001-golam-local-agent-os-foundation/contracts/phone-channel-access-contract.md at the phone branch pin. It explicitly describes future requirements. Native pairing binds a device key and trust generation to the owner. Messaging accounts cannot establish device trust. Push notifications carry wake hints, with the real operation fetched through the authenticated application. The exact approval is reviewed on a trusted device. Reconnect checks freshness, generation, permission and operation identity again. Voice input provides content only. Replayed voice or a quoted message cannot grant approval.

XBot diverges for mobile independence. A phone can own its own separate local workspace and complete supported offline tasks there. A shared workspace has one designated execution owner at a time. A phone remote view can queue an intent while disconnected, never silently take over execution. W46 transfer requires confirmed handover or a hold. W35 still needs physical evidence, including stale push, lost key, revoked phone, interruption, safe return and standalone operation. The specification cannot unlock W21 by itself.

## Alternatives and costs

|Choice|Expected value|Cost or risk|Decision|
|---|---|---|---|
|A. Keep owner, extract components|Reuse W05, W11, W12, W19 and W46 contracts and tests|Semantic ports need cross-language fixtures|Primary path. Zero extra persistent processes for routing or context|
|B. Versioned local service|Platform isolation for native observation|One additional supervised process, IPC, lifecycle, consent, installer and signing per host|Optional constrained worker only where a native library cannot meet isolation or lifecycle requirements|
|C. Migrate kernel|Potential consolidation of Rust tooling|Requalify all five boundaries above, rewrite stored receipt mapping, revalidate every affected caller and support rollback|Reject today. No comparative latency, battery or reliability win has been demonstrated|
|D. Separate products and shared libraries|Reusable pure rules and test vectors can track upstream independently|Version compatibility and duplicated release coordination|Use with A for isolated utilities. Each product retains its own state|

The lockfiles contain 301 package records on main, 572 on merge-safety and 643 on implementation 006. These counts include platform, workspace and development records. They measure review surface, not installed size. The 006 workspace declares Rust 1.98, edition 2024. Its ledger uses bundled rusqlite 0.40.2. Native dependencies include xa11y-windows 0.13.0, AT-SPI 0.30.0, ashpd 0.13.13 and ScreenCaptureKit 10.0.3. Preserve AUTH-1, source pins, derivative notices and upstream license obligations. No root license appeared in the inspected 006 tree. Track founder authorization independently of crate, platform SDK, model and redistribution rights. Review transitive and native notices for the selected extraction before packaging.

Reconsider a larger runtime only on matched hardware with the same signed inputs, rights and recovery tests. Compare cold launch, idle RSS, power, p95 stop acknowledgement and recovery time over at least 30 paired runs per host. Require no added authority, zero duplicate effects in fault tests, successful old-state restoration and a reproducible material gain such as 20% lower p95 recovery time with no regression against existing budgets. This is a proposed decision threshold. No benchmark result is claimed. Roll back by disabling the worker, invalidating outstanding worker grants, preserving W05 evidence and returning to manual completion for held attempts.
