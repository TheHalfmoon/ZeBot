# Goldfish annotated review report

Status: resolved

Target [design_draft.md](../design_draft.md), full file and named supporting contracts. Locations use stable sections because the revisions moved lines. Resolution denotes applied planning changes. Each engineering test remains outstanding until executed.

## Prioritized findings and suggestions

### Z1 · Zoom out · Blocker

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — The labs/owner and apps/owner packages collide under the naming rule. Rename the spike and check uniqueness.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [FILE-PLAN.csv](../FILE-PLAN.csv), W01. Renamed labs/owner-spike, added unique private manifests and explicit staging, native and generated paths. Q16 tests package collisions.
- [Stage record](../review/zoom_out_report.md)


### D1 · Design critic · Blocker

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — A lost arm acknowledgement could show deferred while a laptop runs. Distinguish unconfirmed activation, require authenticated lookup by original ID and forbid replacement.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [contracts.md](../contracts.md), W09. Separate disabled preparation from commit, require proof and distinguish unknown activation. Q02 and Q03 drop different replies.
- [Stage record](../review/critic_report.md)


### D2 · Design critic · Blocker

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — A captured payment must convert held to spent once. Block the intent separately. A bank authorization alone never justifies a charged label. Test late duplicate capture.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [product.md](../product.md), W36. Separate authorization, capture and fulfillment. Convert once and block business intent. Q05 covers duplicate late capture.
- [Stage record](../review/critic_report.md)


### E1 · Implementation readiness · Blocker

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — 348 of 377 cases put required safety behavior in forbid. Specify observable violations and calibrate both controls.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [ACCEPTANCE-TESTS.json](../ACCEPTANCE-TESTS.json), W02. Rewrote forbidden fields as harmful observations. AW cases specify expected handling and separate controls. Q10 catches inverted results.
- [Stage record](../review/implementation_readiness_report.md)


### E2 · Implementation readiness · Blocker

- Affected scope — design_draft.md / Runtime graph and ownership
- Discrepancy and rationale — Missing package manifests, native paths, entitlements, installer configuration and compiler commands prevent reproducible engineering.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [WORK-ORDERS.json](../WORK-ORDERS.json), W35. Added package, bridge, entitlement, decoder and installer paths with commands and physical checks for applicable native lanes.
- [Stage record](../review/implementation_readiness_report.md)


### E3 · Implementation readiness · Blocker

- Affected scope — design_draft.md / Runtime graph and ownership
- Discrepancy and rationale — Global external event uniqueness loses a posting if two issuers reuse an ID. Require issuer plus event key and concurrent replay test.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [contracts.md](../contracts.md), W36. Enforce issuer plus externalEvent uniqueness. Q11 replays identical event numbers across issuers.
- [Stage record](../review/implementation_readiness_report.md)


### C1 · Codebase details · Blocker

- Affected scope — design_draft.md / ADR 02
- Discrepancy and rationale — C58 automatically retries tools/call for HEADER_MISMATCH or input_required. Freeze definition, manual continuation and single wire send guard.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [connections.md](../connections.md), W13. Supply approved toolDefinition, manual input_required, one wire send guard and independent lookup. Q13 and Q14 simulate retries.
- [Stage record](../review/implementation_readiness_report.md)


### C2 · Codebase details · Blocker

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — All AW and P negative oracles inverted. Check valid and planted failures.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [ACCEPTANCE-TESTS.json](../ACCEPTANCE-TESTS.json), W02. Rewrote forbidden fields as harmful observations. AW cases specify expected handling and separate controls. Q10 catches inverted results.
- [Stage record](../review/implementation_readiness_report.md)


### C3 · Codebase details · Blocker

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — Collision and missing vendor, package, native and decoder paths. Include staging, parity and generated file boundaries.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [FILE-PLAN.csv](../FILE-PLAN.csv), W01. Renamed labs/owner-spike, added unique private manifests and explicit staging, native and generated paths. Q16 tests package collisions.
- [Stage record](../review/implementation_readiness_report.md)


### A1 · Readiness re-audit · Blocker

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — A lost permit before delivery can yield zero artifacts. One mandatory artifact for all crash cuts rejects a safe host. Separate crash oracles by boundary.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [engineering.md](../engineering.md), W02. Separate the five crash boundaries. Q25 expects zero and held after a lost permit, Q26 one after a lost write acknowledgement.
- [Stage record](../review/delta_report.md)


### B1 · Design re-audit · Blocker

- Affected scope — design_draft.md / ADR 02
- Discrepancy and rationale — A same-epoch snapshot may restore a queued action after stop while old witness fields match. Persist every authority narrowing before acknowledgement.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [contracts.md](../contracts.md), W46. Persist a protected authority sequence and digest through every narrowing. Q27 checks same-epoch snapshot rewind after acknowledgement.
- [Stage record](../review/delta_report.md)


### Z2 · Zoom out · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — A C14 fixture can win before C13 or C16 pulls in Build. W02 lacks a Hermes entry. Pin executable paths, carry representative dependency closures and measure packaged hosts.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [engineering.md](../engineering.md), W02. Bound four trial commands to C73, C74, C18 and extracted layers. Require observed closure, independent controls and four dispositions in Q15.
- [Stage record](../review/zoom_out_report.md)


### Z3 · Zoom out · Major

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — Release through benchmark through finance can require issuer authority for an offline profile. Bind gates to enabled capabilities and retain unavailable results.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [DEPENDENCIES.json](../DEPENDENCIES.json), W27. Added an offlineCore projection and capability-gated benchmark. Full W44 requires W35 and W21. Q08 checks absence of financial authority.
- [Stage record](../review/zoom_out_report.md)


### Z4 · Zoom out · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — Negative cases such as AW05 forbid “no automatic resend” and would reject safe behavior. State forbidden observations as violations and calibrate the grader.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [ACCEPTANCE-TESTS.json](../ACCEPTANCE-TESTS.json), W02. Rewrote forbidden fields as harmful observations. AW cases specify expected handling and separate controls. Q10 catches inverted results.
- [Stage record](../review/zoom_out_report.md)


### I1 · Inventive catalyst · Major

- Affected scope — design_draft.md / ADR 02
- Discrepancy and rationale — A revocation or deletion acknowledged after checkpoint can disappear on transfer. Compare a witnessed final sequence under a mutation barrier. Expect added latency on changes.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [contracts.md](../contracts.md), W46. Require a final mutation barrier and witnessed sequence match before irreversible transfer. Q01 covers intervening erasure.
- [Stage record](../review/zoom_out_report.md)


### I2 · Inventive catalyst · Major

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — A suspended phone cannot rely on a process timer when the laptop sleeps. Schedule a generic OS notification and show denial or delay risks.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [contracts.md](../contracts.md), W35. Schedule the OS warning on signed preparation, communicate delivery limitations, test suspended client in Q04.
- [Stage record](../review/zoom_out_report.md)


### I3 · Inventive catalyst · Major

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — Optional qualification can stall independent local trials. Use a signed profile, run local comparisons early and record the added configuration cost.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [DEPENDENCIES.json](../DEPENDENCIES.json), W27. Added an offlineCore projection and capability-gated benchmark. Full W44 requires W35 and W21. Q08 checks absence of financial authority.
- [Stage record](../review/zoom_out_report.md)


### R1 · Comprehension · Major

- Affected scope — design_draft.md / Overview
- Discrepancy and rationale — The user chooses a laptop to execute overnight work, while the workspace has one selected owner that must be reachable for remote actions. Can the laptop run the job if the owner is on a sleeping desktop? Explain whether choosing the laptop also transfers ownership, and what the user sees when only the executor is awake.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W09. J02 names the workspace transfer and explains why an executor cannot proceed alone.
- [Stage record](../review/comprehension_report.md)


### R2 · Comprehension · Major

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — The motivating example involves one controller approving an outdated request after another corrects it. The journey tests two approvals of the same request. “Exactly one decision wins” leaves readers unsure whether an old approval can win after a correction. State which revision remains eligible and what each controller displays.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W08. J05 and J12 specify both correction orderings and Q06 tests them.
- [Stage record](../review/comprehension_report.md)


### R3 · Comprehension · Major

- Affected scope — design_draft.md / Runtime graph and ownership
- Discrepancy and rationale — The graph names Addat and Orcel, then the authority table switches to AD and OC without mapping either abbreviation. AD membership could plausibly mean Active Directory membership. Spell out the names at first use and explain what evidence connects an inventory entry to an executor key.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W19. Named Addat and Orcel at binding, matched enrollment to paired public-key fingerprint.
- [Stage record](../review/comprehension_report.md)


### D3 · Design critic · Major

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — Race correction before both approvals and after dispatch. Reject old decisions or hold an unresolved predecessor respectively.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W08. J05 and J12 specify both correction orderings and Q06 tests them.
- [Stage record](../review/critic_report.md)


### D4 · Design critic · Major

- Affected scope — design_draft.md / User model and alternatives
- Discrepancy and rationale — A previously composed brief can leak after revocation. Filter at composition, delivery, reconnect and open.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [product.md](../product.md), W16. Check item-level access at composition, notification and open. Q07 removes access before delivery.
- [Stage record](../review/critic_report.md)


### T1 · Structure · Major

- Affected scope — design_draft.md / Overview
- Discrepancy and rationale — Distinguish view, owner and executor. Require disconnected phone refusal and real qualification separately from W10.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W35. Separated controller, owner and executor. Q17 checks stale disconnected phone. Physical gates remain separate.
- [Stage record](../review/critic_report.md)


### T2 · Structure · Major

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — Split T08 revoked response and cursor discard from T09 scope change and reapproval.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [connections.md](../connections.md), W14. Split T08 and T09. Discard revoked response and cursor before rendering. Q09 checks the unaffected account.
- [Stage record](../review/critic_report.md)


### T3 · Structure · Major

- Affected scope — design_draft.md / Success and constraints
- Discrepancy and rationale — Seven examples can mask 12 journeys. Map trials explicitly, separate recovery classes and require all UX checks.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W28. Scope examples against all 19 journeys, 22 UX surfaces, per-class recovery and adjusted paired gain.
- [Stage record](../review/critic_report.md)


### S1 · Feature style · Major

- Affected scope — design_draft.md / Success and constraints
- Discrepancy and rationale — Calibrate recovery per class and state minimum requirements for comparison.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W28. Scope examples against all 19 journeys, 22 UX surfaces, per-class recovery and adjusted paired gain.
- [Stage record](../review/critic_report.md)


### S2 · Feature style · Major

- Affected scope — design_draft.md / Critical user journeys
- Discrepancy and rationale — Calibrate busy, absent and returned Build results separately.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W18. J07 now distinguishes a busy task from an absent bridge and a returned patch.
- [Stage record](../review/critic_report.md)


### S3 · Feature style · Major

- Affected scope — design_draft.md / User model and alternatives
- Discrepancy and rationale — Replace unmeasured recovery and isolation adjectives with observed source behavior and testable hypotheses.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W02. Frame isolation as a test. Compare A and B with C76 pure recurrence. Screen C and D first and label unmeasured candidates.
- [Stage record](../review/critic_report.md)


### M1 · Intermediate zoom out · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — Time limits may eliminate C and D on setup. C13 includes private or query logic and C16 reads the Build ledger. Compare A and B on shared recurrence and independent output checks. Mark screened but unmeasured candidates separately.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W02. Frame isolation as a test. Compare A and B with C76 pure recurrence. Screen C and D first and label unmeasured candidates.
- [Stage record](../review/intermediate_zoom_out_report.md)


### M2 · Intermediate zoom out · Major

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — A profile by itself leaves W27 behind all phone surfaces, W44 missing W35 and W28 waiting for W45. Include graph projection and require companion tests for phone claims.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [DEPENDENCIES.json](../DEPENDENCIES.json), W27. Added an offlineCore projection and capability-gated benchmark. Full W44 requires W35 and W21. Q08 checks absence of financial authority.
- [Stage record](../review/intermediate_zoom_out_report.md)


### M3 · Intermediate zoom out · Major

- Affected scope — design_draft.md / Success and constraints
- Discrepancy and rationale — Twenty comparison rows cover 12 journeys. Include J12 as an explicit recovery comparison, manual baseline, repeated delivery and unavailable-injection limits.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [COMPETITOR-MATRIX.csv](../COMPETITOR-MATRIX.csv), W28. All 19 journeys have a candidate and manual control. J12 explicitly includes 100 deliveries and prohibits unsupported comparisons.
- [Stage record](../review/intermediate_zoom_out_report.md)


### E4 · Implementation readiness · Major

- Affected scope — design_draft.md / ADR 02
- Discrepancy and rationale — Without derivation edges and purge cursors, crash and stale restore can expose a deleted fact. Persist purge lineage and test all replicas.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [contracts.md](../contracts.md), W32. Persist source edges, replica watermarks and pending purges, deny stale reads and exercise restart and restore in Q12.
- [Stage record](../review/implementation_readiness_report.md)


### E5 · Implementation readiness · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — Hermes absent from W02 and OC reference only. Require entry, command, eligibility and four dispositions.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [engineering.md](../engineering.md), W02. Bound four trial commands to C73, C74, C18 and extracted layers. Require observed closure, independent controls and four dispositions in Q15.
- [Stage record](../review/implementation_readiness_report.md)


### C4 · Codebase details · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — NanoClaw recurrence cannot stand in for Hermes startup. Pin A–D inputs and require the same observer.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [engineering.md](../engineering.md), W02. Bound four trial commands to C73, C74, C18 and extracted layers. Require observed closure, independent controls and four dispositions in Q15.
- [Stage record](../review/implementation_readiness_report.md)


### C5 · Codebase details · Major

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — Nod C61 filters and falls back. T08/T09 cannot prove exhaustive enumeration. Test missing pages, filters and fallback with per-operation evidence.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [connections.md](../connections.md), W15. Enumerate raw pages separately from C61 fallback and UI. Add Q18–24 and per-binding evidence keys.
- [Stage record](../review/implementation_readiness_report.md)


### L1 · Implementation style · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — Calibrate repeat policy and specify which result controls eligibility.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W02. Retain valid misses, replace only independently invalidated measurements, include full installed footprint and rank worst-platform results.
- [Stage record](../review/implementation_readiness_report.md)


### L2 · Implementation style · Major

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — Define included installed bytes and cross-platform ranking for split outcomes.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W02. Retain valid misses, replace only independently invalidated measurements, include full installed footprint and rank worst-platform results.
- [Stage record](../review/implementation_readiness_report.md)


### L3 · Implementation style · Major

- Affected scope — design_draft.md / Runtime graph and ownership
- Discrepancy and rationale — Clarify idle process set including owner, open view and descendants.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W02. Include one open view and descendants. Name optional on-demand workers.
- [Stage record](../review/implementation_readiness_report.md)


### A2 · Readiness re-audit · Major

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — W10 and W09 include phone fixtures while the offline scope excludes mobile. Give physical and local trials separate IDs and predecessors.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [ACCEPTANCE-TESTS.json](../ACCEPTANCE-TESTS.json), W10. Use L05 and local PE01–03 in offline scope. Move physical T05 and device variants to W21 after W35 and W42.
- [Stage record](../review/delta_report.md)


### A3 · Readiness re-audit · Major

- Affected scope — design_draft.md / Construction and verification
- Discrepancy and rationale — W44 may precede research, wallet, privacy, diagnostics and update surfaces. Include their owners transitively and enforce the ordering.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [DEPENDENCIES.json](../DEPENDENCIES.json), W44. Add W24, W36 and W40 to W44 and verify all 22 UX owners transitively in validate.py.
- [Stage record](../review/delta_report.md)


### B2 · Design re-audit · Major

- Affected scope — design_draft.md / Runtime graph and ownership
- Discrepancy and rationale — Clamping capture conceals an actual overcharge. Record full observed settlement and isolate mismatches.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [product.md](../product.md), W36. Record full issuer capture, freeze on mismatch and test split overcapture with duplicate callback in Q28.
- [Stage record](../review/delta_report.md)


### B3 · Design re-audit · Major

- Affected scope — design_draft.md / Runtime graph and ownership
- Discrepancy and rationale — Independent workspace caps permit excessive aggregate spend. Require a unique instrument authority or issuer-enforced shared ceiling.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [product.md](../product.md), W36. Require issuer-atomic cap and instrument binding across aliases. Q29 races separate workspaces.
- [Stage record](../review/delta_report.md)


### R4 · Comprehension · Nit

- Affected scope — design_draft.md / ADR 01
- Discrepancy and rationale — C11–16 and CoreBridge appear in the comparison before readers learn what the extraction includes or which checks the bridge provides. Give a short description or point directly to the relevant entries in the copy decisions.
- Suggestion — PROPOSE FIX
- Justification and applied edit — [design_draft.md](../design_draft.md), W02. Explained C11–16 and Build dispatch mediation before the comparison.
- [Stage record](../review/comprehension_report.md)
