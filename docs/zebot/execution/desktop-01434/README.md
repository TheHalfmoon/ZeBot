# Windows desktop 0.14.34-dev

[2b6860a7](https://github.com/TheHalfmoon/ZeBot/commit/2b6860a74a03747154443a4436052056d9d26ee5) passed [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51561878311), TypeScript, composition, [130 Windows W11 tests](budget.txt), portable report smoke, 2,424 file hashes and all five launches. Run node --test --test-concurrency=1 "acceptance/W11*.test.mjs", python -I tools/portable/build.py and python -I tools/portable/chat.py <package-directory>.

## Per-bot local limits

Open model settings for a configured local bot. Expand Daily local limit and save a number from zero through the owner ceiling. [First launch](chat-first-daily-limit.png) changed Ze's limit from 2,000,000 to 1,900,000. Reopening the same chat verified the saved value. Setting zero blocks new model reservations. Existing in-flight requests are unaffected.

The C11 tracker reads the bot cap in the same immediate transaction that checks usage and creates a reservation. The limit applies across route changes, direct conversations and team assignments. Tests cover stale updates, old route holds, separate bots, reopen and the owner maximum. Input bytes plus the 2,048 output ceiling define local units. Settled use renews at midnight UTC. Held requests remain reserved. There is no claim of paid usage or billing reconciliation.

[first](chat-first.json) · [reopen](chat-reopen.json) · [connections](chat-connections.json) · [deleted](chat-deleted.json) · [resume](chat-resume.json)
