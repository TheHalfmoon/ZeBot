# Windows 0.14.27 connection consent

688f46c78518b84544c48d6257880c2058fa52d4 passed the report workflow, all 2,424 package hashes, [standalone connection launch](chat-connections.json) and [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51553591028). Run python -I tools/portable/build.py then python -I tools/portable/chat.py <package-directory> --connections. [0.14.24](../desktop-01424/README.md) remains the most recent full five-phase run.

The worker now scopes session-only consent to the focused conversation, bot and route. It reuses W19 revision checks and W11 live document challenges. A draft edit leaves the permission intact. Switching to a [new conversation](chat-connections-scope.png) ends access. The owner rechecks authorization and invalidates pending replies when consent changes, including after the SDK returns.

[The prior failure](../desktop-01426/README.md) included a cancelled preview that still displayed a connected status. The corrected package passed cancellation, explicit revocation and a new consent scope. [The worker regression](cancel-green.txt) uses a private fork to delay the release response until after cancel or revoke. Both cases now return STALE without the rows. Run node --test --test-name-pattern="connection consent" acceptance/W13.desktop.test.mjs with the approved SDK stage.

The UI uses bundled read-only invoice samples. Physical profile replacement, hosted account revocation and general external operations are outside these results.
