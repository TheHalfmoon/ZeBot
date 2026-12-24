# Desktop workflow preview and mobile invoice picker

In Follow-ups choose Try a workflow. Select one or both sample fields, swap their order, choose form presence and submission review, then simulate. This uses the local W39 compiler with a fresh in-memory database, retains no grant and has no submission path. Run python -I tools/portable/build.py then python -I tools/portable/chat.py PACKAGE --follow-ups for the packaged exercise.

[52 Windows tests](orders.txt) cover the channel, chat, W34, W39 and W40. A reviewer reproduced a cross-account receipt read and a workflow target change that bypassed simulation. Regression tests now require the original account binding and simulation on changed bindings even after reopening. The inventory is a compatibility ledger. Operation parity remains unproved. [Installer rehearsal](rehearse.json) and [disposable manifest signature](portable-signature.json) use synthetic data and the previous portable build. No native install, real migration or release signing.

[18 mobile checks](mobile.txt) and [Hermes bundle identities](metro.json) cover the three-sample picker and local calendar. Verification of the generated Android manifest confirmed seven removals and backup disabled. Physical platforms still require native tools and reviewed locks.

## Distinct revisions

The [775-test Windows run](qualified.txt) used a clean detached a37cd77f with offline frozen dependencies, strict type checking and composition. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51590058219) passed. W25 four-owner 100-offer p95 was 48.7928 ms batched and 180.1623 ms individually against 150 ms. Only the batch path met this target. W23 score reconstruction p95 was 0.6332 ms and W42 simulated interruption p95 was 3.272 ms.

The subsequent 8428a70b Windows package verified 2,458 files. [First launch](chat-task-save.json) checked [field order](chat-task-save-workflow.png), absent form and submission hold. [Reopen](chat-task-resume.json) checked the Arabic timeline and date adjustment. The 52 targeted tests apply to these later changes.
