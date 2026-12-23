# Windows portable 0.14.3-dev

Application [84ad647d](https://github.com/TheHalfmoon/ZeBot/commit/84ad647d8037112b9ad7646511834d9b8688a0bb) passed [intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51397558946) and [portable verification](../../../../tools/portable/README.md) with all 2,422 hashes and five successive launches on one disposable Windows profile.

[First launch](chat-first.json) · [Reopen](chat-reopen.json) · [Connections](chat-connections.json) · [Transfer and interruption](chat-deleted.json) · [Resume](chat-resume.json)

## What changed

[Previous result](../desktop-0142/chat-reopen-invoice.png) showed 15.00 below the trusted net. [Direct result](chat-reopen-invoice.png) now shows 95.00, returned in 99 ms. The owner reuses W06 identifyInvoice, calculateReport and verifyReport through the existing checkSample function. Only a complete approved table and a supported exact net question qualify. Historical differing replies get a separate warning. The local-only marker stays out of exports. Model turns on modified samples remain available for follow-up. Imported sample-shaped turns are conservatively excluded. This is a narrow sample workflow.

[Council](chat-reopen-council-answer.png) showed the independent 42 units and conflicting memo before the proposal. The proposal mentioned 42 but failed the requested opening format. [Quick](chat-reopen-quick-answer.png) generated a zero total in its output. Review the full proposals in the reopen receipt. The direct 17 + 25 calculation also passed [after restart](chat-resume-calculator.png).

[W11](https://github.com/TheHalfmoon/ZeBot/commit/b53357c2eff51bb29d7ba5ca6faf280e04ea03dd) reuses createTeam.resolve, W04 identities, current registry and C11 budget checks immediately before credential access and transmission. Tests cover synchronous policy changes, expired authorization and ancestor revocation with and without saved preferences. The added LM Studio and Ollama compatibility paths use synthetic loopback servers. They establish protocol behavior only. Desktop streaming still uses its existing separate adapter.

## Regression and benchmark

From a detached worktree on the same drive as the offline pnpm store, use the pinned toolchain and the verified SDK stage. Run the suites serially.

```powershell
pnpm install --offline --frozen-lockfile --ignore-scripts
node node_modules/typescript/bin/tsc --noEmit
node tools/intake/compose.ts --check
$files = (Get-ChildItem acceptance/*.test.mjs | Where-Object Name -ne W02.test.mjs).FullName
node --test --test-concurrency=1 $files
node --test acceptance/W02.test.mjs
```

The [workspace run](windows.txt) passed 331 tests with zero skips. It includes the original PB23 bound. The [W02 historical partition](historical.txt) passed 12 tests with zero skips. Focused and CI counts overlap these suites.

A [benchmark mismatch](benchmark-before.json) caught an outdated expected result for a corrected task. W11.verify requires the independent result to be withdrawn after a correction until the task is restated. The earlier harness expected 42 to remain verified. The revised fixtures require a null result and a correction warning, including a changed operand, and independently verify the restated 17 + 26. The [recheck](benchmark-after.json) used seed 412072031 with no live model attempts. All 37 checks passed. Its 24 Smart calculator inputs repeat the generated subset. They do not measure Smart model routing.
