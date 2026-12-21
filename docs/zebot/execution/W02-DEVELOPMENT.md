# W02 development qualification and engineering foundation

21 December 2026. This record applies the [gate amendment](GATE-AMENDMENT.md) authorized by the founder. The historical records [W02-UI.md](W02-UI.md), [W02.json](W02.json) and [base-decision.json](base-decision.json) remain unchanged.

**Result: both candidates are development unqualified. No engineering host is provisionally selected. W03 remains blocked. Reference hardware qualification remains pending and release blocking.**

## Development machine

| Property | Recorded value |
|---|---|
| Manufacturer and model | HUAWEI MCLG-XX |
| Processor | 13th Gen Intel Core i5-13420H, 8 cores, 12 logical processors |
| Memory | 16,888,094,720 bytes, about 15.7 GiB |
| Storage | SSD Device 512GB |
| Operating system | Microsoft Windows 11 Home 10.0.26300 |
| Battery | HB4692Z9ECW-22T, design capacity 55,237 mWh, full charge capacity 51,103 mWh, 214 cycles |
| Power plan | Balanced |
| Last boot | 18 December 2026, 17:22 +03:00 |
| Graphics | Intel UHD Graphics |
| Machine identity | SHA-256 `dbdbf5deda1dae1ac7f343efd7692ee9186daa0064c9dc4b35e0f0d8107c73c1` |

This machine is physical. Windows reports a hypervisor as present because virtualization features are enabled. The machine is not the i5-1135G7 reference class, and no equivalence is claimed.

The founder's MacBook was not accessible from this Windows session. No macOS development evidence was collected.

During collection, processor load was about 65% because other applications were running. The launch measurements therefore describe a shared development machine.

## Qualification runner

[labs/owner-spike/ui/qualify.ts](../../../labs/owner-spike/ui/qualify.ts) now decides from evidence contents. It checks file digests, duplicate JSON keys, machine identity, candidate identity, renderer identity, launch samples, idle and battery measurements, latency, the 18-cut fault ledger, duplicate prevention, revocation, cancellation, approval integrity, installed bytes, process trees and a signed independent verdict. It distinguishes the five states listed in the amendment. It exits with code 0 only when the requested scope passes.

[acceptance/W02.ui.test.mjs](../../../acceptance/W02.ui.test.mjs) includes synthetic evidence used only to test the evaluator. Signed complete synthetic evidence reaches `development-qualified`. Tampered files, a signature from another key, a missing signature, duplicate effects, dispatch after revocation, an accepted forged total, a mismatched candidate, a failed recovery state, cold launches without reboot, idle memory above the limit, identical launch durations, duplicate sample IDs, missing battery runs, failed observer controls and failed graphical checks are rejected. The synthetic evidence is not a measurement and is not stored as qualification evidence.

## Comparison on the Windows development machine

Raw evidence: [W02-development-evidence](W02-development-evidence). Collector: [labs/owner-spike/ui/collect.ts](../../../labs/owner-spike/ui/collect.ts).

| Measurement | A, minimal independent Zain host | B, extracted standalone Zain service | Requirement |
|---|---|---|---|
| Warm launches reaching input readiness | 100/100 | 100/100 | 100 |
| Warm launch minimum | 418.48 ms | 818.80 ms | |
| Warm launch median | 519.46 ms | 1,016.30 ms | |
| Warm launch p95, nearest rank | 655.39 ms | 1,532.25 ms | ≤ 600 ms |
| Warm launch maximum | 839.13 ms | 3,287.86 ms | |
| 18-cut fault cases | 180/180 with expected states | 180/180 with expected states | 180 |
| Graphical and owner checks | 19/19 passed | 19/19 passed | all passed |
| Duplicate effects | 0 | 0 | 0 |
| Forged total of 9,501 | rejected | rejected | rejected |
| Acknowledgement p95 | 9.40 ms, 170 events | 9.61 ms, 170 events | ≤ 100 ms |
| Store reopen p95 | 1,018.42 ms, 180 events | 803.90 ms, 180 events | ≤ 5,000 ms |
| Installed bytes, unpacked application and Electron runtime | 387,065,721 | 492,385,473, including Node 26.12.1 for the service | ranking input |
| Processes with one idle view | 4 | 6, including the separate `node.exe` service | |
| Processes surviving exit | 0 | 0 | 0 |
| Rebooted cold launches | not performed | not performed | 30 |
| Paired 30-minute idle intervals | not performed | not performed | 3 |
| Paired eight-hour battery runs | not performed | not performed | 3 |
| Independent signed verdict | absent | absent | required |

Qualification output: [A development](W02-development-qualify-A.json), [B development](W02-development-qualify-B.json), [A reference](W02-reference-qualify-A.json), [B reference](W02-reference-qualify-B.json), [selection](W02-development-selection.json).

Both candidates exceeded the warm launch limit of 600 ms at p95. The final plan requires investigation and one full repeat of a resource miss. The repeat has not been run. The machine load during collection is a possible contributor, but it has not been established as an invalid instrument.

The first launch-probe attempt for A is preserved in [failed-attempts](W02-development-evidence/failed-attempts). In 37 of its 100 probes, the probe did not count a first paint that arrived before the native keystroke, and each of those probes waited for its 10-second limit. The probe was corrected to count the first paint of the window, and the full series was repeated for both candidates.

Two metadata corrections were made after collection and are recorded in each `evidence-manifest.json`. The renderer inventory had recorded the embedded Node version 24.22.1 as the Electron version; it now records Electron 44.10.1 from the release archive. The candidate inventory wrapper digest was recomputed after the digest definition excluded the qualification runner and collector; the original value is retained as `wrapperAtCollection`.

## Engineering foundation decision

No provisional engineering host is selected.

The founder prefers B because ZeBot is an independent personal assistant with background execution and multiple device controllers. On this development machine, the measured evidence favors A on warm launch p95 and installed bytes, and B adds one maintained IPC interface. The final-plan ranking uses changed upstream files plus maintained protocol interfaces, installed bytes and cold launch p95. Neither candidate passed the development requirements, so the ranking cannot select a passing candidate. Selecting either candidate now would bypass missing measurements, the warm launch failure and independent review.

Both candidates passed the safety, recovery, duplicate prevention, revocation and approval checks that were run. The runtime boundary remains the existing owner interface in `labs/owner-spike/ui/owner-host.ts`, which both candidates use. Product interfaces are not coupled to either candidate.

### What would allow provisional selection

1. Run 30 rebooted cold launches for each candidate.
2. Run three paired 30-minute idle intervals with one view and three paired eight-hour battery runs for each candidate.
3. Investigate the warm launch p95 miss and repeat the affected cell once.
4. Collect the same development evidence on the founder's MacBook.
5. Obtain an independent reviewer verdict signed with an Ed25519 key that is supplied outside the evidence.
6. Run `node labs/owner-spike/ui/qualify.ts --select --profile report-01 --installed --physical --offline --scope development --evidence-root evidence/W02`.

### Reversal

The reversal procedure is in [GATE-AMENDMENT.md](GATE-AMENDMENT.md#reversal).

## Effort

The ten-engineer-day limit was removed by the founder. Historical hours were not reconstructed. This session's development comparison ran on 21 December 2026 between about 13:12 and 14:20 +03:00. No financial expense was incurred.

## Dependencies

W03 through W46 and S01 through S04 depend on W02. They remain blocked while W02 development qualification is unqualified. NuboBot rows NB01–NB11 remain unverified and NB12 remains deferred, as recorded in [NUBOBOT-PARITY.csv](NUBOBOT-PARITY.csv).
