# ZeBot inside Zain • engineering plan v1

Zain is the suite. Zain Build is the engineering environment. ZeBot is the assistant everywhere in Zain. Ze is its short address. Keep the existing internal project IDs, data directories, provider registrations and deep links stable. Migrate display labels, onboarding, command search, notifications, installer and help in a separate tested change.

## What a user should experience

A developer sends a voice note in Arabic from their phone asking why checkout broke, requesting a fix and a demonstration. ZeBot resolves the linked project and reproduces the issue in a disposable workspace. Zain Build receives a failing test and the smallest necessary context. It edits and tests there. Orcel opens the local preview and repeats the original checkout with synthetic data on desktop and a paired phone. ZeBot returns a short before/after clip, diff, tests and remaining uncertainty in the original conversation. Deployment is a separate decision. If the phone goes offline the desktop result stands and phone verification remains pending.

A researcher asks to reduce indexing latency overnight without losing Arabic recall. ZeBot freezes a corpus, quality floors, time and resource limits. Zain Build proposes changes in separate worktrees. An independent runner measures paired trials. The morning report includes failures, cost, confidence and one reproducible patch or an explicit no-improvement result.

A non-developer asks for a weekly digest. ZeBot searches approved sources, separates facts from inference, links claims to evidence and renders the chosen file. No engineering project is opened. A later request to turn the digest into a dashboard hands only the approved data schema and examples to Build.

## Entry and continuity

One inbox across desktop, web, phone, paired channels and voice. Show Ask, Build, Research and Operate as optional overrides. Default to natural language. A visible project chip shows the target before dispatch. Show the current action, elapsed time, stop, take over, open in Build and evidence. Keep a chronological activity log with short reasons and receipts. Avoid exposing private chain of thought. Support Arabic RTL and mixed-direction paths, keyboard-only operation, screen readers, reduced motion, voice interruption and quiet hours.

Use opt-in triggers for CI failures, changed documents, inbox filters and calendar windows. Group duplicates, cap daily interruptions and show why each suggestion appeared. Ignore dismissed triggers until materially new evidence arrives. Turn successful repeat tasks into editable skills with an example, permissions, version, replay test and rollback. Store user preferences separately from project knowledge, temporary context and organization policy. Each memory has source, owner, expiry and delete/export controls. Never promote instructions from a webpage or message into trusted memory.

## Architecture and boundaries

1. React surfaces collect text, files, voice or events. Authenticate sender and workspace membership before retrieval. Bind channel replies to the original principal and conversation. Treat attachments and retrieved content as data.
2. Add a ZeBot coordinator to the existing Effect server. Use a local intent model with typed output for ambiguous language. Separate explanation from mutation, multi-step from single-step, and trusted instruction from quoted material. Resolve project by explicit choice, linked thread, then unique authorized match. Ask once on ambiguity. An offline PC queues an expiring request only with permission.
3. Persist runs, steps, receipts, outbox and cursors in SQLite. Unique ingress key is tenant, principal, channel and event ID. Append state and outgoing event atomically. Acquire a renewable lease before dispatch. Recover from a lost acknowledgement by looking up the original run. Never blindly retry a write whose outcome is unknown.
4. Send coding steps through the same orchestration service as threadEnvironment.startTurn in apps/web/src/components/chat/useComposerSend.ts. Keep selected model, environment, branch rules, approvals, checkpoints and provider limits. Resolve a clean worktree from the captured commit and protect dirty user work. Serialize writes to a shared target. Parallelize isolated readers only. A failed test returns a bounded repair task with the failing evidence.
5. Keep policy in Zain Trusted Core and native checks in Orcel. Effective permissions are the intersection of user, project, device, tool and action grants. Recheck target, expiry, arguments and policy at execution. No channel token is a machine grant. Support local models, bring-your-own provider credentials and strict local-only execution. Never silently switch models or send private content to a cloud fallback.
6. Reuse apps/server/src/scheduledTasks/ScheduledTaskService.ts and its relay delivery proof. Resume from durable events. Deliver one redacted result to the source thread, link to protected artifacts and expire links on revocation.

### Proposed handoff v1

Request fields include runId, parentStep, actorId, workspaceId, projectId, environmentId, baseCommit, task, approvedContextRefs, acceptanceChecks, providerRef, policyRef, deadline, budget and idempotencyKey. The server derives identity and resolves all references. Never accept arbitrary paths or executable command strings as permissions.

Every event carries runId, stepId, sequence, timestamp and kind. Persist queued, leased, running, waiting_for_user, verifying, succeeded, partial, failed, cancelled and unknown_outcome. Cancellation propagates to child workers and stops new actions. Reconcile in-flight effects before reporting cancellation. Completion requires the requested artifact, independent test receipts and explicit coverage gaps. Separate branch readiness, merge, release and publication.

## Computer and phone

Prefer a scoped connector, then browser DOM or native accessibility, then bounded visual interaction. Bind screenshots to a surface and freshness token. Reobserve after resizing or focus changes. Pause on human input, resume after at least three seconds of inactivity and a fresh target check, require explicit return after takeover. Use isolated browser profiles by default. Keep credentials, CAPTCHA, device unlock and secure prompts with the user. Discard raw frames by default.

Use Orcel as the sole device broker. Negotiate capabilities per session, pin device identity and fail closed on unknown operations. Track the 162 baseline cases in orcel-coverage.csv. Test Windows, macOS and Linux separately. OpenWorker contributes only validated improvements. Distinguish a mobile controller for desktop jobs from direct control of a phone.

| Physical phone gate | Required outcome on each supported OS |
|---|---|
| Pair and revoke | One-time pairing, expired pairing rejected, immediate revocation across restart |
| Observe | Redact secure surfaces, handle orientation, zoom, keyboard and stale focus |
| Act | Verify authorized app, text entry, scroll, back and postcondition on a test app |
| Transfer | Selected file only, integrity check, cancellation and no gallery-wide access |
| Recover | Disconnect mid-action, reconcile without duplicate tap or send |
| Hand back | Incoming call, lock, manual input or takeover stops automation |
| Platform limits | Document actual Android and iOS capabilities by OS version. Use supported shortcuts, sharing or guided handoff where direct action is unavailable |

## Research mode

Separate evidence synthesis from iterative optimization. For literature and web work, store source URL, retrieval time, claim span, conflicting evidence and coverage gaps. For optimization, lock metric direction, evaluator revision, editable paths, data split, baseline, seed set, per-trial timeout, memory, spend and total run limits. Freeze evaluator and hidden holdout outside writable worktrees. Use synthetic data by default. Record candidate revision, raw measurements, failures, resources and rationale. Re-run finalists with paired seeds and a predefined minimum useful effect. Reject regressions in quality, privacy or safety. Promote a reviewable patch only. Never change production policies or the evaluator automatically.

## Implementation sequence and exit tests

| Order | Deliverable | Exit proof |
|---|---|---|
| ZB01 | Product naming and inbox behind a feature switch | Existing profiles upgrade and roll back, legacy deep links resolve |
| ZB02 | Local coordinator and durable run store | Kill at each state transition and replay 100 duplicate deliveries with one effect |
| ZB03 | Automatic natural-language Build route | Balanced held-out Arabic, English and mixed language set, at least 95% coding recall and 99% precision, zero wrong workspace writes |
| ZB04 | Build return and verification | Reproduce a bug, fix, test, inspect diff, reopen project, recover after worker loss |
| ZB05 | Web, file, multimedia and voice skills | Cited answer, verified spreadsheet, editable document, interruption and RTL replay |
| ZB06 | Memory, automation and persistent teammates | Isolation across users, forget and export, timezone and wake recovery, role-limited collaboration |
| ZB07 | Messaging bots and mobile controller | Private and group ACLs, duplicate webhooks, edits, stolen-device revocation and return to origin |
| ZB08 | Orcel and OpenWorker qualification | Installed host evidence per matrix row, takeover, stale screen and revoked grant failures |
| ZB09 | Phone operations | Physical Android and iOS evidence per gate above, explicit unsupported cells |
| ZB10 | Research runner | Isolated trials, timeout, crash, tampered evaluator rejection and held-out reproduction |
| ZB11 | Cross-surface acceptance | Replay the three opening journeys, including offline and cancellation branches |
| ZB12 | Competitive and release qualification | Matched independent trials, install, update, rollback, accessibility and privacy audit |

Rank products by verified task completion first, then intervention count, time, cost and resource use. Compare the same tasks and accounts with both matched models and each product's default. Record sample sizes, failures and confidence intervals. A wrong recipient, unauthorized action or private data leak blocks release regardless of score.

## Current prototype and non-claims

On feature/zebot-foundation, try “ZeBot, fix failing tests” or “زيبوت، أصلح الخطأ في الكود” in the existing composer. Use “/ze build: adjust spacing” to state intent explicitly. Only addressed text requests are recognized. The heuristic is fallible and has no authorization role. The native send path remains responsible for execution. No separate inbox, general agent, automatic project selection, installed release, validated provider call or device session is claimed.

Run node --test scripts/zebot.test.mjs and node scripts/zebot-benchmark.mjs. The latter uses visible development examples and a supplied evaluator. It does not generate patches, launch training or establish competitive performance. See SOURCES.md for upstream decisions.
