# Windows desktop 0.14.33-dev

[ccb3ae67](https://github.com/TheHalfmoon/ZeBot/commit/ccb3ae67b55a9c7cffdaac5d07d04b9b84b89496) passed [GitHub CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51561095076), [43 W30 checks](edit.txt), report smoke and 2,424 package hashes. Strict [offline parity](parity.json) matched all pinned inputs across W11, W12, W13, W19, W30 and W46 with ZEBOT_REQUIRE_SOURCE=1 and the source mappings in SOURCE-RECOVERY.md.

## Correct an earlier message

Edit a user message and choose Save as draft or Send edit. Reuse the existing W30 retry branch and composer draft transaction. Copy only the preceding transcript. Keep the original and its unsent draft separate. Verify the current owner generation, original thread, index, role and message before committing. Send edit starts generation only after the new draft is confirmed. Unconfirmed changes remain visible for copying.

Run node --test "acceptance/W30*.test.mjs". The worker test kills the process before correction and again after committing the edit. Stale attempts, a mismatched thread, assistant target and changed original are refused. Both drafts survive reopening. This covers the local conversation writer. Durable decision correction with a disconnected secondary controller still needs its own integrated test.

All five packaged launches passed. Run python -I tools/portable/build.py and python -I tools/portable/chat.py <package-directory>. The [saved correction](chat-resume-correction.png) produced a new draft without running the model.

[first](chat-first.json) · [reopen](chat-reopen.json) · [connections](chat-connections.json) · [deleted](chat-deleted.json) · [resume](chat-resume.json)
