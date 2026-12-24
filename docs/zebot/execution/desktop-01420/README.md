# Windows 0.14.20-dev

Application a9014639e77323be8d0eeee9a1be7678a6220bff. The [portable build and launch instructions](../../../../tools/portable/README.md) verified 2,424 files. [First](chat-first.json), [reopen](chat-reopen.json), [connections](chat-connections.json), [deleted](chat-deleted.json) and [resume](chat-resume.json) completed on one synthetic profile. The [group page](chat-reopen-group-page.png) preserved selection of the first and 51st messages. After reopening, the check required zero selected posts on the newest page. It navigated back to the older post before using [its private audience](chat-connections-private-draft.png). This corrects the [earlier test error](../desktop-01418/README.md). The run also covers [one-time consent](chat-first-once.png) and the [checked calculation](chat-reopen-checked-draft.png).

## Local SDK checks

With the [isolated SDK](../../../../tools/intake/mcp-sdk/README.md) staged and ZEBOT_MCP_STAGE set, run node --test --test-concurrency=1 over the expanded acceptance/W13*.test.mjs list. The [35 checks](sdk.txt) include a cumulative one MiB Streamable HTTP response bound for declared-length and chunked replies. Earlier chunks may reach the SDK before a limit violation. Only the approved local stdio programs are supported.

Owner service 8fdca0d7145e8509eb3f04752a8fc1ca4887464b passed [43 overlapping checks](gateway.txt). The SDK linked pair exposes a single argument-free read of the already approved invoice. Independent inbound and outbound grants are rechecked before delivery. A release callback revoking the forwarding grant cannot obtain the result. Cancelling the SDK request closes the local pair. An initial test incorrectly assumed the signal was on the context itself. The staged SDK exposes it on mcpReq. Disconnect, error projection and cancellation tests passed after correction. See the [authority contract](../../../../packages/mcp/README.md). This owner service is separate from the portable sample UI. There is no external gateway, user account onboarding or production qualification.

The clean detached Windows checkout at a9014639 passed offline frozen installation, TypeScript, composition and [377 workspace tests](windows.txt) plus [12 historical tests](historical.txt) without skips. See the [partition commands](../desktop-0143/README.md). This precedes the private gateway service. [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51414055484) covered the later evidence revision including the gateway.

See the later [recovery and bilingual draft checks](witness/README.md).
