# Windows 0.14.27 connection consent

688f46c78518b84544c48d6257880c2058fa52d4 passed the report workflow, all 2,424 package hashes, [standalone connection launch](chat-connections.json) and [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51553591028). Run python -I tools/portable/build.py then python -I tools/portable/chat.py <package-directory> --connections. The [first full attempt](discovery-failure.json) stopped at local model discovery. The endpoint subsequently listed both models. The failure code was lost in the picker, so its cause is unknown. A fresh profile passed all five launches without code changes. Omit --connections to reproduce.

[first](../desktop-01427-full/chat-first.json) · [reopen](../desktop-01427-full/chat-reopen.json) · [connections](../desktop-01427-full/chat-connections.json) · [deleted](../desktop-01427-full/chat-deleted.json) · [resume](../desktop-01427-full/chat-resume.json)

The worker now scopes session-only consent to the focused conversation, bot and route. It reuses W19 revision checks and W11 live document challenges. A draft edit leaves the permission intact. Switching to a [new conversation](chat-connections-scope.png) ends access. The owner rechecks authorization and invalidates pending replies when consent changes, including after the SDK returns.

[The prior failure](../desktop-01426/README.md) included a cancelled preview that still displayed a connected status. The corrected package passed cancellation, explicit revocation and a new consent scope. [The worker regression](cancel-green.txt) uses a private fork to delay the release response until after cancel or revoke. Both cases now return STALE without the rows. Run node --test --test-name-pattern="connection consent" acceptance/W13.desktop.test.mjs with the approved SDK stage.

The UI uses bundled read-only invoice samples. Physical profile replacement, hosted account revocation and general external operations are outside these results.

Clean detached 688f46c7 with offline frozen dependencies passed TypeScript, composition, [414 workspace tests](windows.txt) and [12 historical tests](historical.txt) with zero skips.
