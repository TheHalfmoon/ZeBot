# Windows desktop 0.14.29-dev

[Source d9ae3090](https://github.com/TheHalfmoon/ZeBot/commit/d9ae30903db8046b97f649515d1191d1ff976e02) passed [all GitHub jobs](https://github.com/TheHalfmoon/ZeBot/actions/runs/51557083299), local TypeScript, the portable report check and 2,424 package hashes. Rebuild with python -I tools/portable/build.py from a clean source checkout. Run python -I tools/portable/chat.py <package-directory> with local Ollama on 11435 and the approved SDK stage.

[Focused tests](focused.txt) ran via node --test --test-concurrency=1 acceptance/W11.desktop-provider.test.mjs acceptance/W19.counters.test.mjs acceptance/W30.channel.test.mjs.

- W11 binds the trusted desktop bot roster and saved provider choices to the existing authenticated team dispatcher. Four tests exercise separate local OpenAI and Anthropic compatible endpoints, distinct test keys, forged identities, clearing, closure and revocation. The application still needs a genuine W04 owner session. No remote provider is enabled. Failed team tasks now explain timeouts and the verifier checks job failure before inspecting the answer layout. Preserve the [0.14.28 timeout](../desktop-01428/README.md).
- W19 reuses DeviceOwner selection, preflight and signed proofs for a 30-second review. A change before confirmation stops the batch. The counters advance only after every simulated proof succeeds and the selection is rechecked. [Review](chat-first-batch-review.png) and [result](chat-first-batch-result.png) exercise two selected installations. No physical enrolment or durable identity claim.
- W30 exercises the new document checkpoint in the second launch. Review switches language without losing files. Removing the invoice, closing the panel and reselecting both files restores only the retained document. The draft and answer are checked. See the [sequence 12 worker test](../desktop-01428/README.md) for process interruption. This packaged run uses a controlled file chooser.

All five launches passed. [first](chat-first.json) · [reopen](chat-reopen.json) · [connections](chat-connections.json) · [deleted](chat-deleted.json) · [resume](chat-resume.json)
