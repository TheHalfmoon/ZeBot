# Windows desktop 0.14.35-dev

[569d9503](https://github.com/TheHalfmoon/ZeBot/commit/569d9503889fb19462ace742755b593c4cbf6356) passed [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51562856276), [45 W30 tests](find.txt), report smoke, 2,424 file checks and all five packaged launches.

Use Ctrl+F or the conversation menu. [Reopen](chat-reopen-find.png) found the saved message. The 64-turn test checks 32 matches in pages of ten, including an older message, excluding drafts and other threads.

The W30 worker test stops the report controller during W08 expiry correction. It refuses obsolete approval on reopen and commits the corrected version. Moving the disposable history aside still allows CLI review without replaying the receipt. This covers the local worker and trusted test authority. Physical controller and multi-view qualification remain open.

Run node --test --test-concurrency=1 "acceptance/W30*.test.mjs", python -I tools/portable/build.py and python -I tools/portable/chat.py <package-directory>.
