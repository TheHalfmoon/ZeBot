# Windows 0.14.15-dev

Application 90f99868ca9fd7fe5eb76fbdb00f644b43068c79. The [portable verifier](../../../../tools/portable/README.md) matched 2,424 files. [First](chat-first.json), [reopen](chat-reopen.json), [connections](chat-connections.json), [deleted](chat-deleted.json) and [resume](chat-resume.json) completed. The same profile used both local models and the packaged MCP peer.

W11 now asks the authenticated Electron frame owner before local discovery, model metadata, dispatch and publication. The private handshake does not renew the session. Normal authenticated commands, including team polling, renew it. The sliding timeout measures channel inactivity. Closing the host discards pending stream content. This reuses the W04-derived W06 bridge. It does not confer a hosted account or OS identity. See [limits](../../../../packages/teams/README.md).

[12 focused checks](host.txt) ran with node --test --test-concurrency=1 acceptance/W11.local.test.mjs acceptance/W06.bridge.test.mjs acceptance/W30.channel.test.mjs. [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51410519305) passed at 5e8ae97. Independent review identified a remaining transport error path and a stale memory card after a rejected insert. Both are addressed in [0.14.16](../desktop-01416/README.md).

The clean detached checkout at 90f99868 passed frozen offline installation, TypeScript, composition and [361 workspace tests](windows.txt) plus [12 historical tests](historical.txt). Both partitions had zero skips. Use the [partition commands](../desktop-0143/README.md).
