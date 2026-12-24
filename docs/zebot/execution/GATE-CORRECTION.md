# W02 engineering gate correction

21 December 2026. Authority: the founder decision "FOUNDER DECISION — ZEBOT ENGINEERING GATE CORRECTION", received in the implementation session on 21 December 2026. The work continues from engineering commit `3820fde`.

This correction amends the active engineering gates recorded in [GATE-AMENDMENT.md](GATE-AMENDMENT.md). The historical planning documents, the final plan at `1081db05ec18b636fd1541f176468c13dd113215` and all earlier evidence stay unchanged. Every original performance threshold remains a formal platform and release obligation.

## 1. Candidate selection

The earlier selection rule required both candidates A and B to be development qualified before either could be selected. That rule is replaced.

- Both candidates must be included in a fair comparison.
- Only the selected candidate must pass the applicable development qualification requirements.
- A competitor that failed or has incomplete evidence does not prevent selection of a candidate that passed.
- Every failed result is preserved with its reasons.
- A candidate whose evidence shows a genuine safety or correctness failure is rejected and cannot be selected.
- The founder's earlier preference for candidate B is no longer a requirement. Ranking follows the final plan: changed upstream files plus maintained protocol interfaces, installed bytes, then launch time. An exact tie follows the original order A, B.

## 2. Three separate gates

| Gate | Decision | Requirements |
|---|---|---|
| A, provisional engineering foundation | Required before downstream development begins | Verified execution ownership, verified transaction integrity, verified authorization, verified cancellation, verified duplicate prevention, verified recovery, verified revocation, working graphical interaction, verified source identity, independent review of critical correctness, a documented provisional performance assessment, and a reversible runtime boundary. |
| B, full platform qualification | Required before claiming a platform is qualified | Physical platform testing, complete launch measurements, CPU and memory measurements, battery measurements, installed-package measurements, platform-specific compatibility, and the formal performance budgets. |
| C, production qualification | Required before production release | The original reference hardware requirements, complete security and privacy verification, full release gates, independent qualification, and owner release approval. |

Incomplete long-duration battery tests, reference hardware measurements and complete platform benchmarking belong to Gates B and C. They do not block Gate A. They are still required at their own gates, and missing or failing measurements are recorded as outstanding. A failing measurement is never reported as passing.

Windows development may proceed after genuine provisional engineering qualification on Windows. macOS qualification remains mandatory before claiming macOS support. Pending macOS testing does not block platform-independent engineering.

## 3. Independent review

Gate A requires an independent review of critical correctness by a separate reviewer or agent. The review must name its reviewer, differ from the evidence producer, cover the reviewed candidate, bind the historical harness digest and the candidate evidence manifest, list unresolved critical findings, and include a report. The implementation session does not sign its own evidence. Formal signed qualification, including the Ed25519 independent verdict, remains required for the full development and reference qualification stages at Gates B and C.

## 4. Startup measurement categories

The earlier warm-launch series created a fresh profile for every launch. Those results are preserved in [W02-development-evidence](W02-development-evidence). [startup.ts](../../../labs/owner-spike/ui/startup.ts) measures these categories separately:

| Category | Meaning |
|---|---|
| First installation launch | A fresh copy of the application package and a new profile. |
| First profile launch | The installed package with a new profile. |
| Returning-user warm launch | The installed package with a profile that was used before. |
| Existing background owner reopening | A new view opened while the owner is running with all views closed. |
| Cold system launch | A launch after a system reboot. It requires a reboot and explicit permission, so it is recorded as not performed. |

## 5. Unlocking development

When Gate A genuinely passes for the selected candidate, `engineering-gates.json` records the provisional engineering foundation and W03 becomes eligible. Gates B and C remain pending, and Gate C remains release blocking.

## Reversal

Set the provisional selection back to `null`, return W03 to `blocked`, revert implementation commits that depend on the provisional host, and keep all evidence. The runtime boundary stays replaceable.
