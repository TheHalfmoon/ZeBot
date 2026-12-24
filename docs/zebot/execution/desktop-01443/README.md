# Windows desktop 0.14.43-dev

[b26f77b0](https://github.com/TheHalfmoon/ZeBot/commit/b26f77b0e65c41910bc0e79a30ff07ae065fae7b) passed [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51568901520), [49 focused tests](cases.txt), report smoke and 2,433 file checks. [e420f1d1](https://github.com/TheHalfmoon/ZeBot/commit/e420f1d1b57984b39d03e0f4e6117c0d7a21c06c) extracted the W30 test-only invoice bytes and timeline expectations to fixtures/W30.json. [10 tests](vector.txt) passed again.

Build with python -I tools/portable/build.py. Run python -I tools/portable/chat.py <package-directory> --accounts and repeat with --follow-ups.

- [Account events](chat-accounts.json) and [removed model](chat-accounts-removed.png). The test parent assigns a separate local HTTP receiver per account and counts every POST, including invalid credentials. On the second West request the selected model disappears before reply. The child holds 30 units. The next explicit East selection cannot dispatch under the 46-unit child ceiling. Ze still checks North after disconnecting Research. Final receiver counts are North 2, East 1 and West 2, with 32 settled tokens. No hosted billing or stored user credentials.
- [Save](chat-task-save.json) and [restart](chat-task-resume.json). Synthetic schedule tests exercise both online controllers and an offline controller. An independent Node client obtains its own authority and computes the artifact digest from bytes. Changed content and revoked access are denied. The local editor preserves an existing repeated-hour instant and rejects nonexistent local times. No scheduling or external notification is inferred.
- See [identity evidence](../evidence/W11/README.md), [experience evidence](../evidence/W30/README.md) and [strict source comparison](parity.json).


## Verification at e420f1d1

[CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51569151277) passed. The [clean Windows suite](windows.txt) passed 498 tests with no skipped or cancelled cases. Intake, frozen offline install, TypeScript, composition and strict W11 and W30 parity passed. Both independent synthetic reviews are retained in the linked evidence bundles.
