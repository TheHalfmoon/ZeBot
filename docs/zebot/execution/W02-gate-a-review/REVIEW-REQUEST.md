# Independent review request: W02 Gate A

The founder decision "ZEBOT ENGINEERING GATE CORRECTION" of 21 December 2026 requires an independent review of critical correctness before Gate A, the provisional engineering foundation, can pass. The reviewer must be separate from the implementation session that produced the evidence. The implementation session does not write or sign this review.

[package-manifest.json](package-manifest.json) lists every file in the package with its SHA-256 digest, the base commit, the historical harness digest and the evidence manifest digests for candidates A and B.

## Scope

Review the critical correctness of candidates A and B for Gate A:

1. Execution ownership: one writer per profile, and refusal of a second launch while the owner holds the profile.
2. Transaction integrity: the verified total of 9,500 minor units and rejection of the forged total.
3. Authorization: refusal of changed, null, malformed and missing input before any decision.
4. Cancellation without a write.
5. Duplicate prevention, including 100 deliveries per fault row.
6. Recovery after interruption at each recorded cut.
7. Revocation and expiry before dispatch.
8. Graphical interaction, including native keystrokes, two controllers, closing every window and reattachment.
9. Source identity against the pinned donor objects.
10. The reversible runtime boundary shared by A and B.
11. The correctness of the Gate A evaluation and selection logic in `labs/owner-spike/ui/qualify.ts`, including whether a failed competitor can block a passing candidate and whether failed results are preserved.
12. The concurrent owner and window startup in `labs/owner-spike/ui/main.ts`, including whether a view can observe or change state before the owner is ready.
13. The candidate B process-tree record that reports five surviving processes, and the repeated checks in `docs/zebot/execution/W02-gate-a-evidence/process-exit-recheck.json`.
14. The two failed first-installation launches of candidate B in `docs/zebot/execution/W02-startup-evidence/startup-B.json`.

The review covers correctness. Missing Gate B and Gate C measurements, such as rebooted cold launches, idle intervals, battery runs and reference hardware, remain outstanding obligations and are not Gate A requirements.

## Reproduce

```powershell
$env:PATH = "C:\Users\Shehr\AppData\Local\Temp\zebot-w02-sources\package;C:\Users\Shehr\AppData\Local\Temp\zebot-w02-sources\node\node-v26.12.1-win-x64;" + $env:PATH
node --test acceptance/W02.ui.test.mjs
node --test "acceptance/*.test.mjs"
node labs/owner-spike/ui/qualify.ts --scope gate-a --evidence-root docs/zebot/execution/W02-gate-a-evidence --performance docs/zebot/execution/W02-gate-a-evidence/performance-assessment.json --source-parity docs/zebot/execution/W02-gate-a-evidence/source-parity-W02.json --select
```

Strict source parity uses the recovered roots in [SOURCE-RECOVERY.md](../SOURCE-RECOVERY.md).

## Required output

Write `docs/zebot/execution/W02-gate-a-review/independent-review.json` with these fields:

```json
{
  "independent": true,
  "reviewer": "the actual identity of the reviewing tool or person",
  "decision": "pass or fail",
  "candidatesReviewed": ["A", "B"],
  "harness": "a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490",
  "evidenceManifests": { "A": "<sha256>", "B": "<sha256>" },
  "packageManifestSha256": "<sha256 of package-manifest.json>",
  "unresolvedCriticalFindings": [],
  "findings": [],
  "commandsRun": [],
  "report": "the reviewer's findings and reasoning"
}
```

Report every critical correctness problem in `unresolvedCriticalFindings`. Decide `fail` when any critical finding remains unresolved. This review is not the signed formal qualification verdict required for later qualification stages.
