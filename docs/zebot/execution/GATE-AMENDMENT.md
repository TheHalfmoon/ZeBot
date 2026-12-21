# W02 engineering gate amendment

21 December 2026. Authority: the founder engineering decision "FOUNDER ENGINEERING DECISION — RESUME ZEBOT", received in the implementation session on 21 December 2026.

This amendment changes the active engineering gate for development. It does not rewrite the historical planning evidence. The final plan at `1081db05ec18b636fd1541f176468c13dd113215`, including [W02.md](https://github.com/TheHalfmoon/ZeBot/blob/1081db05ec18b636fd1541f176468c13dd113215/docs/zebot/final-plan/W02.md) and [GRAPH.json](https://github.com/TheHalfmoon/ZeBot/blob/1081db05ec18b636fd1541f176468c13dd113215/docs/zebot/final-plan/GRAPH.json), stays as published. [base-decision.json](base-decision.json) keeps its historical `host.selected: null`. Commit `481ee7f` and the earlier verified work are preserved.

## Changes authorized by the founder

| Item | Historical rule | Amended active rule |
|---|---|---|
| Engineering effort | ADR 01 allowed ten engineer-days for W02, and missing dated effort records blocked further work. | The ten-engineer-day administrative limit for W02 is removed. Historical hours are not reconstructed. Future effort is recorded from actual work. No additional financial expense is authorized. |
| Development hardware | Development could proceed only on the i5-1135G7 Windows 11 and M1 MacBook Air reference machines. | The founder's available physical Windows PC and MacBook may be used for development qualification and provisional engineering selection. Actual specifications are recorded. |
| Reference hardware | Required for W02 qualification. | Still mandatory for final performance claims, reference hardware qualification and production qualification. It remains an explicit release blocker. |
| Dependency gate | W03 required full W02 physical qualification on both reference classes. | W03 and its descendants may start when W02 development qualification genuinely passes and a provisional engineering host is selected. |
| NuboBot text | The earlier checkpoint recorded that the requirement text was absent. | [NUBOBOT-GAP-ANALYSIS.md](NUBOBOT-GAP-ANALYSIS.md) and [NUBOBOT-PARITY.csv](NUBOBOT-PARITY.csv) supply the text. Their rows remain unverified, and NB12 remains deferred. |

## Requirements that stay unchanged

Authorization, device ownership, duplicate prevention, credential isolation, transaction integrity, financial safeguards, recovery verification and independent review keep their original requirements. The measurement counts and resource limits in the final plan also stay in force for development qualification: 30 rebooted cold launches, 100 warm launches, three paired 30-minute idle intervals with one view, three paired eight-hour battery runs, 100 events per latency case, and all 18 cuts ten times with 100 deliveries each. The amendment changes which physical machines may supply development evidence. It does not remove measurements or permit missing measurements to be filled in.

No live financial action, contact with real recipients, expense or production release is authorized.

## Qualification states

[labs/owner-spike/ui/qualify.ts](../../../labs/owner-spike/ui/qualify.ts) evaluates the contents of an evidence directory and returns one of these states.

| State | Identifier | Meaning |
|---|---|---|
| Development unqualified | `development-unqualified` | Required development evidence is missing, invalid, inconsistent, failed or not independently approved. |
| Development qualified | `development-qualified` | One candidate passed every development requirement on authorized physical development hardware, with a verified independent verdict. |
| Provisionally selected | `provisionally-selected` | Both candidates were compared and one was selected for engineering under a replaceable runtime boundary. |
| Reference hardware qualified | `reference-hardware-qualified` | The evidence came from the i5-1135G7 or M1 reference class and passed the reference requirements. |
| Production eligible | `production-eligible` | Reserved for both reference classes, release gates W27–W29 and separate founder release approval. The W02 runner never grants this state. |

The runner exits with code 0 when the requested scope passes and code 2 otherwise.

## Evidence checks

- Each evidence file is bound by SHA-256 in `evidence-manifest.json`. A changed file is rejected.
- JSON with duplicate keys, empty objects, malformed values and missing files is rejected.
- The machine manifest must identify a physical Windows or macOS machine. Reference scope additionally requires the reference class.
- Candidate and renderer inventories must match the requested candidate, the historical harness digest `a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490`, the current wrapper digest and the built renderer.
- Launch samples need unique IDs, consistent timestamps and input readiness through focus, accepted keystroke and first paint. Cold launches must be rebooted with distinct boot identities. Identical durations across all launches are rejected as fabricated.
- Idle, battery and latency measurements must meet the original counts and limits.
- The fault ledger must contain every cut ten times with the expected state, one writer, 100 deliveries, bridge loss, and no dispatch after cancellation, expiry, revocation or invalid input.
- Effects must show no duplicate effect, no network request, no Build dependency, the verified total of 9,500 minor units and rejection of the forged total.
- Graphical checks must include cancellation, two controllers, closed views, reattachment, the verified report, repeated approval and refusal of a second launch.
- The independent verdict must bind the manifest, harness and wrapper, and must be signed with Ed25519 by a reviewer key supplied outside the evidence through `--reviewer-key` or `ZEBOT_REVIEWER_PUBLIC_KEY`. The reviewer must differ from the evidence producer. A verdict that only declares itself independent is rejected.

## Active dependency graph

[engineering-gates.json](engineering-gates.json) records the active graph. The edge from W02 to W03 is satisfied only by `provisionally-selected` backed by development-qualified evidence for both candidates. Reference hardware qualification is recorded as a release-blocking requirement on W29 and on any production claim.

[check-recovery.py](check-recovery.py) validates this record. It keeps the historical assertion that `base-decision.json` has no selected host, and it rejects any active selection that lacks passing development qualification, a verified independent approval or the retained reference release blocker.

## Reversal

1. Set the provisional selection in `engineering-gates.json` back to `null` and return W03 to `blocked`.
2. Revert the implementation commits that depend on the provisional host.
3. Keep all evidence files and failure records.
4. The runtime boundary stays replaceable, so product interfaces do not need to change when the host changes.
5. Reference hardware qualification can still replace the provisional choice if its measurements support the other candidate.
