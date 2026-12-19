# ZeBot | One verified result across languages and devices

* **Author:** TheHalfmoon
* **Date:** 2026-12-19

## Overview

A user starts a report in Arabic on a laptop, corrects the destination in English on a phone and receives one checked workbook in the original private conversation. Both screens show which device is doing the work, which account it uses and what still needs approval. The user can do this without installing Zain Build.

**Ideal final result.** Changing screens or languages takes no setup and never repeats an action. Before leaving for the night, the user knows whether a selected device has accepted the job and when the opportunity to run it ends. If the result cannot be confirmed, ZeBot explains what is known and offers a safe way to check.

## Analysis

The [options under review](../master-plan-v1/options.md) favor a local service with a versioned Build bridge. That preference depends on proving three things.

### Blocker 1. Two views must share one decision

Use the **intermediary** pattern. The device responsible for the request accepts corrections and approvals from both views against the same saved revision. A changed account, file or destination invalidates affected approvals. Announce the final target in reading order and wait for completed speech before acting. Show the last confirmed state when disconnected. Confirmation needs a round trip and must wait if the owner is unreachable.

Save the intended action and its unique identifier before dispatch. Record each attempt separately. If a reply disappears, look up the original action or ask for human reconciliation. Offer **Check outcome** while the result is uncertain. A stop blocks new actions and stays unconfirmed on a disconnected device until acknowledged or its authority expires. Independently reopen the workbook and check its totals before marking the request complete. External services may still leave an unknown outcome.

### Blocker 2. Selecting a device cannot guarantee uptime

Apply **preliminary action** and **beforehand cushioning**. At scheduling time, show the chosen device, last contact, required permissions, time zone, run window and expiry. Require the device to save and acknowledge the schedule before showing **Armed**. Otherwise show **Deferred**, explain why and give the next eligible window if one exists. Warn then, while a screen is available. A sleeping device cannot promise a later alert.

Recheck authority immediately before acting. On reconnect, surface missed windows and expire overdue work. Never silently transfer jobs to another device or the cloud. These extra checks establish readiness at a point in time. Keep remote execution unavailable until enrollment, consent and revocation pass a separate trial.

### Blocker 3. An upgrade must leave only one writer

Opening a second view leaves execution in place. A real transfer requires explicit consent, a durable record that prevents the former owner from dispatching and acknowledgement by the new owner. Preserve schedule IDs, pending actions and receipts. Pause if either side is uncertain. Refuse rollback to a version that cannot honor the record.

Keep one native authority for each responsibility, including scheduling, credentials, routing, budgets and policy. Addat identifies enrolled devices and transport. Orcel performs the final native policy check. Extract any required IDE-bound unit once for both hosts. A narrow Build bridge needs capability discovery, authorized dispatch, cancellation, receipt lookup and verification. A failed bridge should hold only the affected Build step.

### Independent lens results

| Lens | Status | Distinct test or remedy |
|---|---|---|
| Design critic | Completed | Deduplicate before model calls. Share a request budget across retries, delegates and verification. Measure calls, storage and spend during 50 and 100 simulated reconnects. |
| Codebase details | Completed | Trace request, attempt, action, owner generation, policy decision, versions, receipt and verification locally. Offer redacted export by consent, excluding prompts and secrets. |
| Zoom out | Completed | Compare a minimal Zain package against the proposed service before accepting another runtime. |
| Comprehension | Completed | Show execution device and freshness on both screens. Distinguish missing, incompatible and disconnected Build with localized recovery actions. |
| Implementation readiness | Completed | Interrupt upgrade and rollback at each ownership change. Test current and previous bridge versions in both directions. |
| Structural | Completed | Keep Build internals behind the bridge. Revoke access just before dispatch and lose the reply just after execution. |
| Inventive catalyst | Completed | Use revision checks for stale approvals and an acknowledged overnight schedule with an explicit fallback to deferral. |

Seven fresh reviewers read their assigned personas and the options document in two waves without parent conversation turns. Host instruction exclusion was unverified. The terminal obscured the Arabic example for at least one reviewer. The source contains Arabic characters, but wording, accessibility and mixed-direction display still need direct testing. This is a concept review. No runtime, migration, availability or cost claims have been demonstrated.

## Goals vs. Non-Goals

* **In-Scope Goals:** Standalone bilingual use, private cross-device continuation, one responsible device, visible spending and stop controls, independent verification, opt-in scheduling and scoped Build work. When Build is missing, offer an expiring queue only by explicit choice.
* **Out-of-Scope Non-Goals:** Silent cloud fallback, competing schedulers or policy stores, automatic retries of uncertain actions, unrestricted phone control and live financial activity in these trials. Later fleet, remote ownership and settlement requirements remain open.

## Alternatives Weighed

| Option | Current assessment | What would change the choice |
|---|---|---|
| A. Minimal Zain-native module | Strongest reuse. An engineering installation or dependence on an open UI would undermine standalone use. | Prefer A if a small independent package survives UI exit, isolates Build faults and passes the same offline and resource tests with fewer maintained boundaries. |
| B. Local service with versioned Build bridge | First experiment. Independent installation costs an extra process, authentication and compatibility testing. | Reconsider if upgrade permits two writers, revocation misses dispatch or startup and idle budgets fail on two hardware classes. |
| C. Hermes with native adapters | Existing sessions and mobile support are useful. Gateway state and plugin permissions could compete with native controls. | Reconsider if denial, provider pinning, zero network egress and crash recovery all pass without a second policy engine or persistent fork. |

## Key Decisions & Staging for Next Steps

**Provisional direction.** Test B against A. Keep execution local until the remote trial passes. The architecture and implementation remain unapproved.

1. **J01, J04, J05, J12.** Start offline without Build. Teach read-only extraction on a synthetic bilingual report. Approve the same schedule from two views. Kill the owner after dispatch, restart and independently verify one artifact and its totals. Change a field and require a visible stop for renewed approval.
2. **J08, J09, J18 and J07.** Use a disposable two-account peer and an isolated Build fixture. Test stale approval, revoked access, lost receipts, version mismatch and rollback. Require no unauthorized dispatch, preserved private context and continued standalone use.
3. **J02 and J10.** Put the selected device to sleep, disconnect it and wake the former owner after transfer. Require an advance warning when readiness is missing, visible missed windows, no expired replay and no competing writer.
4. **Decision gate.** Set resource budgets before comparison. Measure clean installation, cold start, idle memory, UI exit and recovery on two hardware classes. Decide whether the bridge earns its maintenance cost. Resolve any failed ownership or revocation test before expanding access.
