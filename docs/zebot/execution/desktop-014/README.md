# Ze Verify and scoped collaboration

[Application 9e142dd](https://github.com/TheHalfmoon/ZeBot/commit/9e142dd9ae2808588a402eca15d7beeb7d986854) · [Previous failure](../desktop-0137/chat-reopen.json) · [Windows checks](ze14focus.txt) · [First launch](chat-first.json) · [Comparison](chat-reopen.json) · [Reopen](chat-connections.json) · [Stop](chat-deleted.json) · [Resume](chat-resume.json)

## Reproducing the invoice case

In Teams choose Smart. Enter the task below and select Calculate locally. Quick and Council remain available to compare actual model proposals with the local computation.

> Calculate the total. Invoice lines list 17 and 25 units. A memo claims 45. Review the contradiction using only this evidence. Start with the correct total, then briefly explain.

[Smart displayed 42 units](chat-reopen-smart.png) and identified the conflicting memo. The calculator extracts the two quantities from the invoice clause. The memo is a separate claim. It never supplies operands. The original $340 model output is retained in the regression test input. In this run the Council lead [invented a $620 total](chat-reopen-council-answer.png). Its output was marked unverified. The independent result in the receipt remained 42 units. [Quick](chat-reopen-quick-answer.png) calculated 42 but missed the requested opening. Quick took 13.265 seconds and Council took 78.554 seconds including interface polling and local load. No general speed comparison follows from this sample.

| Surface | What the user can rely on | Limit |
|---|---|---|
| Exact mode | Bounded arithmetic with terminating decimals, supported same-unit and currency operations, percentages, explicit conversions and literal spreadsheet aggregates | No formulas referring to other cells or exchange rates. Unsupported syntax has no verified result. |
| Dates | ISO calendar days and explicit UTC minute to IANA zone using platform data and offset | No inferred locale, missing time zone or ambiguous local fold |
| Model review | Number, unit, citation, action and correction warnings | Heuristics can miss or over-report issues. Action language alone never gets a receipt. |
| Smart | A supported expression bypasses generation. A history pair recognized as a calculation is omitted from later chat model context. | Other Smart suggestions use local patterns and require review. |
| Group messages | Load a saved team, select a recipient and save a message. Select messages to share with a reviewed task. The owner checks every actual recipient, including the lead. | Latest 50 messages for this roster revision. No public or cross-device messaging. |
| Corrections | Unchecked changes and their revised responses are withheld from subsequent synthesis. Sharing is explicit. | Previous disclosures cannot be recalled. A model may ignore an explicitly shared change. |

## Test separation

The [benchmark](zeVerifyBench.json) ran during development. Its hashes describe the sources at that point. Repeat with node tools/portable/verify-bench.mjs --seed=3761988495 --live=2 using the pinned Node toolchain. The seed controls tasks only. All 11 fixed and 24 generated calculator checks passed. Median was 0.0808 ms and p95 was 1.4256 ms. Both Quick and both Council jobs completed. Quick started with the correct total in zero of two cases. Council did so in one of two. This metric tests the opening total, not reasoning quality. The lead was matched within each pair. CPU and resident memory describe the harness only. Actual model token counts, server utilization and citation accuracy remain unmeasured.

The focused W11/W30 partition passed 110 tests. The portable runner verified 2,421 files. During the first run, the Windows host experienced memory pressure while separate regression work was active. Three completed launch receipts survived. After rechecking all package hashes the runner resumed the deleted and resume phases on the same disposable profile. All five phase receipts are included. This was a split run. The interrupted clean-checkout test log reported a W01 offline cache failure, W06–W08 process failures and fatal Node allocation errors. It is excluded from passing totals. The separate [historical partition](ze14history.txt) passed 12 tests.

## Independent service checks

[Owner adapter changes](https://github.com/TheHalfmoon/ZeBot/commit/cb2997c582bcf5a70f61c0a67902b4ab99e0070b) passed [27 focused tests](ze14services.txt). W13 uses the W04 authenticated connection, grant identity, grant snapshot, arguments and expiry to constrain the SDK operation. The report is checked against a local W06 fixture. W19 checks membership, a live lease, individual consent and fresh registration scope on the simulated path. No device was enrolled physically. W12 and W46 use a separate, trusted synthetic SQLite store as a comparison point outside the restored files. W12 includes the deletion ledger, observed time and installation identity. W46 commits the independent head before the local transition. Lost acknowledgements fence the caller. A failed external commit can require manual reconciliation. An outage that also destroys the local failure marker, rollback of all independent stores together, and hardware protection remain unqualified. No credential or personal-data migration was performed. The owner adapters are separate from the packaged demo.

## Copy-first evidence

The existing AUTH-1 notices continue to apply. W06 calculateReport and W30 references supply validation patterns for the bounded calculator and numerical review. W04 timezone.ts supplies the Intl conversion pattern. The local parser fills the missing independent calculation path. Group history reuses the W11 roster bindings, W30 ordering and W12 sensitive text checks. The W13 adapter reuses connectAuthorized, local peers and verifyReport. W19 reuses DeviceOwner, privateViewAllowed, GrantBook and LeaseWindow. W12 reuses the Nod-derived Memory transaction and Windows DPAPI envelope. W46 adapts existing witness and W05 compare-and-swap behavior. Preserve the notices under packages/memory, packages/teams and labs/owner-spike. No new third-party runtime dependency was added.
