# Windows typed preview and integration

At 5aa90e8e the package verified 2,446 files. Run python -I tools/portable/build.py then python -I tools/portable/chat.py PACKAGE --actions twice. Both [first run](chat-actions.json) and [repeat](repeat.json) passed. See [English](chat-actions-corrected-en.png) and [Arabic](chat-actions-corrected-ar.png). Typed corrections changed only the preview. This machine listed en-US. No microphone, recording, native execution, live connector or payment was exercised.

[122 focused tests](final.txt) passed on the follow-up changes after the first combined run found a stale studio owner. Run node --test --test-concurrency=1 followed by acceptance/W10.test.mjs, W15, W16, W17, W22, W23, W25, W30.channel, W33, W41 and W42 with the same path and extension. Preserve W04-R10 and W05-R12, native gates, owner storage and formal load tests. Review status.json before opening dependent orders.
