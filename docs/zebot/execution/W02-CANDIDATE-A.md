# Candidate A capability assessment

21 December 2026. The founder decision "ZEBOT ENGINEERING GATE CORRECTION" asks for candidate A, the minimal independent Zain host with the owner inside the application process, to be investigated as the leading provisional engineering foundation. Speed alone does not decide the selection. This record maps each requested capability to the code and evidence that supports it.

Candidate A and candidate B call the same owner implementation in [labs/owner-spike/zain.ts](../../../labs/owner-spike/zain.ts) through [labs/owner-spike/ui/owner-host.ts](../../../labs/owner-spike/ui/owner-host.ts). A runs that owner inside the Electron main process. B runs it in a separate Node service process and communicates over IPC. The transaction, authorization, recovery and revocation logic is therefore shared, and the difference between the candidates is the process boundary.

| Capability | Supporting implementation | Recorded evidence for A |
|---|---|---|
| Independent ZeBot operation | The owner, database and graphical views run inside the ZeBot application process. | Fault ledger: 180 of 180 rows reached the expected state. Effects: verified total 9,500 minor units, zero network requests. |
| Operation without Zain Build | No Build service is started or contacted. | `effects.json`: `buildDependency: false`, `networkRequests: 0`. |
| Background execution after UI closure | `window-all-closed` does not quit the application, so the owner stays alive while every view is closed. | Graphical checks: "owner survives closing every window during a pending decision", "reattached view shows the same committed pending decision", and "reopened Arabic view shows the independently verified report" passed. |
| Multiple authorized controllers | Arabic and English views send decisions to the same owner, and one receipt accepts one decision. | Graphical check "two controllers produce one accepted decision" passed. |
| Durable scheduling | Decisions insert a row in the SQLite table `scheduled_tasks`, and consumption selects due tasks from that table. The database uses WAL with `synchronous=FULL`. | Recovery cuts after the decision, including `after-outbox`, reached `verified` in 10 of 10 repeats. |
| Single execution ownership | [labs/owner-spike/guard.ts](../../../labs/owner-spike/guard.ts) holds an exclusive SQLite lock on `writer.lock` for the profile. The operating system releases the lock when the process ends. | Every fault row records one writer. Graphical check "second launch refused while owner holds profile" passed. |
| Crash recovery | Durable outbox states and independent lookup of the written report reconcile interrupted effects after restart. Unknown outcomes stay held. | Cuts `after-outbox`, `after-consume`, `after-write`, `before-receipt`, `after-receipt`, `before-verify`, `after-verify`, `lost-result` and `no-lookup` each reached the expected state in 10 of 10 repeats. |
| Permission revocation | `invalidate` marks the pending effect revoked and increases its epoch. Consumption refuses revoked or expired effects before dispatch. | Cuts `revoked` and `expired` reached the expected state in 10 of 10 repeats, with no dispatch. |
| Duplicate prevention | The receipt table uses the command ID as its primary key, and insertion uses `ON CONFLICT DO NOTHING`. Consumption requires `spent=0`. | `effects.json`: `duplicateEffects: 0`, `maxArtifactsPerEffect: 1`. Graphical check "repeated approval does not create a second effect" passed. Each fault row delivered the request 100 times. |
| Future runtime replaceability | Views use the `Intent` and `OwnerView` interface in `owner-host.ts`. A and B implement that interface with different process boundaries. | Both candidates passed the same 19 graphical checks and the same fault ledger through this interface. |

## Comparison with candidate B

| Measure from the preserved Windows evidence | A | B |
|---|---:|---:|
| Warm launch p95, fresh profile for each launch | 655.39 ms | 1532.25 ms |
| Installed footprint | 387,065,721 bytes | 492,385,473 bytes |
| Maintained protocol interfaces | 0 | 1 |
| Fault rows with the expected state | 180/180 | 180/180 |
| Graphical checks passed | 19/19 | 19/19 |
| Processes surviving after quit, preserved development evidence | 0 | 0 |
| Processes surviving after quit, Gate A evidence | 0 | 5 |

The later Gate A evidence in [W02-gate-a-evidence](W02-gate-a-evidence) records 0 surviving processes for A and 5 for B. Repeated forced-exit checks in [process-exit-recheck.json](W02-gate-a-evidence/process-exit-recheck.json) found 0 surviving processes for B in three runs. The recorded B result is preserved, and B remains rejected by Gate A because of it.

B adds a service process, a `conhost.exe` child and an IPC protocol. That adds startup work and an interface to maintain. B's separate process would isolate a service crash from the interface, but the recorded recovery evidence does not show a correctness advantage for B. Both candidates remain replaceable through the shared interface.

The original warm-launch threshold of 600 ms is not met by either candidate in the preserved series. That threshold stays a formal obligation for Gate B and Gate C.
