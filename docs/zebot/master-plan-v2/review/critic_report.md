# Feature review · design_draft.md, 1–40

All three reviewers confirmed their assigned persona, range, standards where supplied and 18 context files. Large data inputs were aggregated.

- D1 | Blocker | Critical user journeys | A lost arm acknowledgement could show deferred while a laptop runs. Distinguish unconfirmed activation, require authenticated lookup by original ID and forbid replacement.
- D2 | Blocker | Critical user journeys | A captured payment must convert held to spent once. Block the intent separately. A bank authorization alone never justifies a charged label. Test late duplicate capture.
- D3 | Major | Critical user journeys | Race correction before both approvals and after dispatch. Reject old decisions or hold an unresolved predecessor respectively.
- D4 | Major | User model and alternatives | A previously composed brief can leak after revocation. Filter at composition, delivery, reconnect and open.
- T1 | Major | Overview | Distinguish view, owner and executor. Require disconnected phone refusal and real qualification separately from W10.
- T2 | Major | Critical user journeys | Split T08 revoked response and cursor discard from T09 scope change and reapproval.
- T3 | Major | Success and constraints | Seven examples can mask 12 journeys. Map trials explicitly, separate recovery classes and require all UX checks.
- S1 | Major | Success and constraints | Calibrate recovery per class and state minimum requirements for comparison.
- S2 | Major | Critical user journeys | Calibrate busy, absent and returned Build results separately.
- S3 | Major | User model and alternatives | Replace unmeasured recovery and isolation adjectives with observed source behavior and testable hypotheses.
