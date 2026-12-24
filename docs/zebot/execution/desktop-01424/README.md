# Windows 0.14.24 development evidence

Revision f32b9c317a6f18c5e167caf96bbb24ce1e43747e passed the packaged report workflow and 2,424 file hashes. [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51549404578) passed. [95 focused Windows checks](focused.txt) covered W11 providers, W12 owner and desktop memory, W30 chat and W46. These overlap wider suites.

## Packaged data-only restore

Run python -I tools/portable/build.py then python -I tools/portable/chat.py <package-directory> --partial-memory. The harness uses the verified packaged Node runtime and W12 owner in a fresh disposable profile. It records three notes, corrects one, deletes another and restores only the older data file. The later deletion record survives. The [English](chat-partial-memory-partial-en.png) and [Arabic](chat-partial-memory-partial-ar.png) views report incomplete recovery and keep the unaffected note. [The test](chat-partial-memory.json) rejects stale notes, revived deletions and a visible bulk deletion control. The W12 owner independently rejects that batch action. The test does not establish recovery after simultaneous loss of every trust store.

## Owner integrations

- [W11](../../../../packages/teams/README.md) adapts the authenticated provider editor for desktop bot identifiers. Test coverage includes isolated choices after restart and rejecting substitution. No hosted credential entry is enabled.
- [W46](../../../../packages/fencing/README.md) now holds the same W05 owner through an independently admitted report write. The integration test recovers a lost reply, settles and rejects a restored profile. The live application still needs trusted provisioning. W04-R10 and W05-R12 remain open.

Reproduce focused checks with node --test --test-concurrency=1 acceptance/W11.providers.test.mjs acceptance/W12.test.mjs acceptance/W12.desktop.test.mjs acceptance/W30.chat.test.mjs acceptance/W46.test.mjs. Keep the pinned Windows SDK environment and synthetic profiles.

A second fresh profile passed the [first launch](chat-first.json), [reopen](chat-reopen.json), [connections](chat-connections.json), [deletion](chat-deleted.json) and [resume](chat-resume.json) phases. Run the same verifier without --partial-memory. All outputs are synthetic. The simulated counter and packaged memory checks confer no physical-device or personal-data approval.
