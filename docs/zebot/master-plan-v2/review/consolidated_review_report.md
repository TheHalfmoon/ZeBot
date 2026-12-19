# Consolidated EGM review

The first audit evaluated the design at lines 1–40 and 41–108. The revised boundary moved to 44. The [input inventory](intake.csv) and [second reading list](reaudit.csv) fingerprint the snapshots before their respective reviews. Large tables were parsed or aggregated. Source inspection used separate read-only checks. These reports preserve criticisms of earlier text, including now-superseded statements. Read the [resolution register](../REVIEW-FINDINGS.json) for final decisions.

The founder accepted the previous concept brief, selected personal-host acknowledgement and delegated routine decisions. Google EGM 0.2.0 was used with repository access, installed persona and standard files, and native fresh conversations on 19 December 2026. Drafting and resolution proceeded under that delegation without separate interactive approval of individual sections. Direct dispatch used fork_turns set to none. The same model family and filesystem were available. Exclusion of host instructions is unverified. This is an architectural review, not an independent security certification or a reproduced product test.

The stages were [initial scope](zoom_out_report.md), [unaided readback](comprehension_report.md), [feature critique](critic_report.md), [intermediate scope](intermediate_zoom_out_report.md) and [implementation](implementation_readiness_report.md), followed by [focused re-audit](delta_report.md). Comprehension used the target alone. The subsequent review covered architecture, source reuse, UX, distributed state, security, desktop and mobile limits, MCP reach, performance, feasibility, differentiation, money and maintenance. The [annotated register](goldfish_review_report.md) records each disposition.

## Findings to actions

| Finding | Priority | Engineering owner | Applied change |
|---|---|---|---|
| Z1 | Blocker | W01 | Renamed labs/owner-spike, added unique private manifests and explicit staging, native and generated paths. Q16 tests package collisions. |
| D1 | Blocker | W09 | Separate disabled preparation from commit, require proof and distinguish unknown activation. Q02 and Q03 drop different replies. |
| D2 | Blocker | W36 | Separate authorization, capture and fulfillment. Convert once and block business intent. Q05 covers duplicate late capture. |
| E1 | Blocker | W02 | Rewrote forbidden fields as harmful observations. AW cases specify expected handling and separate controls. Q10 catches inverted results. |
| E2 | Blocker | W35 | Added package, bridge, entitlement, decoder and installer paths with commands and physical checks for applicable native lanes. |
| E3 | Blocker | W36 | Enforce issuer plus externalEvent uniqueness. Q11 replays identical event numbers across issuers. |
| C1 | Blocker | W13 | Supply approved toolDefinition, manual input_required, one wire send guard and independent lookup. Q13 and Q14 simulate retries. |
| C2 | Blocker | W02 | Rewrote forbidden fields as harmful observations. AW cases specify expected handling and separate controls. Q10 catches inverted results. |
| C3 | Blocker | W01 | Renamed labs/owner-spike, added unique private manifests and explicit staging, native and generated paths. Q16 tests package collisions. |
| A1 | Blocker | W02 | Separate the five crash boundaries. Q25 expects zero and held after a lost permit, Q26 one after a lost write acknowledgement. |
| B1 | Blocker | W46 | Persist a protected authority sequence and digest through every narrowing. Q27 checks same-epoch snapshot rewind after acknowledgement. |
| Z2 | Major | W02 | Bound four trial commands to C73, C74, C18 and extracted layers. Require observed closure, independent controls and four dispositions in Q15. |
| Z3 | Major | W27 | Added an offlineCore projection and capability-gated benchmark. Full W44 requires W35 and W21. Q08 checks absence of financial authority. |
| Z4 | Major | W02 | Rewrote forbidden fields as harmful observations. AW cases specify expected handling and separate controls. Q10 catches inverted results. |
| I1 | Major | W46 | Require a final mutation barrier and witnessed sequence match before irreversible transfer. Q01 covers intervening erasure. |
| I2 | Major | W35 | Schedule the OS warning on signed preparation, communicate delivery limitations, test suspended client in Q04. |
| I3 | Major | W27 | Added an offlineCore projection and capability-gated benchmark. Full W44 requires W35 and W21. Q08 checks absence of financial authority. |
| R1 | Major | W09 | J02 names the workspace transfer and explains why an executor cannot proceed alone. |
| R2 | Major | W08 | J05 and J12 specify both correction orderings and Q06 tests them. |
| R3 | Major | W19 | Named Addat and Orcel at binding, matched enrollment to paired public-key fingerprint. |
| D3 | Major | W08 | J05 and J12 specify both correction orderings and Q06 tests them. |
| D4 | Major | W16 | Check item-level access at composition, notification and open. Q07 removes access before delivery. |
| T1 | Major | W35 | Separated controller, owner and executor. Q17 checks stale disconnected phone. Physical gates remain separate. |
| T2 | Major | W14 | Split T08 and T09. Discard revoked response and cursor before rendering. Q09 checks the unaffected account. |
| T3 | Major | W28 | Scope examples against all 19 journeys, 22 UX surfaces, per-class recovery and adjusted paired gain. |
| S1 | Major | W28 | Scope examples against all 19 journeys, 22 UX surfaces, per-class recovery and adjusted paired gain. |
| S2 | Major | W18 | J07 now distinguishes a busy task from an absent bridge and a returned patch. |
| S3 | Major | W02 | Frame isolation as a test. Compare A and B with C76 pure recurrence. Screen C and D first and label unmeasured candidates. |
| M1 | Major | W02 | Frame isolation as a test. Compare A and B with C76 pure recurrence. Screen C and D first and label unmeasured candidates. |
| M2 | Major | W27 | Added an offlineCore projection and capability-gated benchmark. Full W44 requires W35 and W21. Q08 checks absence of financial authority. |
| M3 | Major | W28 | All 19 journeys have a candidate and manual control. J12 explicitly includes 100 deliveries and prohibits unsupported comparisons. |
| E4 | Major | W32 | Persist source edges, replica watermarks and pending purges, deny stale reads and exercise restart and restore in Q12. |
| E5 | Major | W02 | Bound four trial commands to C73, C74, C18 and extracted layers. Require observed closure, independent controls and four dispositions in Q15. |
| C4 | Major | W02 | Bound four trial commands to C73, C74, C18 and extracted layers. Require observed closure, independent controls and four dispositions in Q15. |
| C5 | Major | W15 | Enumerate raw pages separately from C61 fallback and UI. Add Q18–24 and per-binding evidence keys. |
| L1 | Major | W02 | Retain valid misses, replace only independently invalidated measurements, include full installed footprint and rank worst-platform results. |
| L2 | Major | W02 | Retain valid misses, replace only independently invalidated measurements, include full installed footprint and rank worst-platform results. |
| L3 | Major | W02 | Include one open view and descendants. Name optional on-demand workers. |
| A2 | Major | W10 | Use L05 and local PE01–03 in offline scope. Move physical T05 and device variants to W21 after W35 and W42. |
| A3 | Major | W44 | Add W24, W36 and W40 to W44 and verify all 22 UX owners transitively in validate.py. |
| B2 | Major | W36 | Record full issuer capture, freeze on mismatch and test split overcapture with duplicate callback in Q28. |
| B3 | Major | W36 | Require issuer-atomic cap and instrument binding across aliases. Q29 races separate workspaces. |
| R4 | Nit | W02 | Explained C11–16 and Build dispatch mediation before the comparison. |
