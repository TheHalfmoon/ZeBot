# W30 synthetic experience evidence

| Cases | Observation | Evidence |
| --- | --- | --- |
| AW30 and PA01–05 | Arabic to English during review, restart at sequence 12, one retained attachment in the same thread. Two explicit file and cropped-image handles survive reconnect in the owner tests. | [Packaged document recovery](../../desktop-01432/README.md) and [owner tests](../../desktop-01443/vector.txt) |
| PA06–07 and negative | Two online controllers observe revision 3 then 4. The superseded approval is refused. One occurrence is armed and replay is duplicate. A separate offline controller fails closed. | [Dual-controller observations](../../desktop-01443/cases.txt) |
| PN03 and PN09 | Open Follow-ups then Overdue. Revisit five changes after restart and recover the original draft. Completed and erased tasks leave the list. | [Packaged Arabic resume](../../desktop-01443/chat-task-resume.json) |
| PN04 | A second process obtains fresh authority, reads CSV bytes independently and resumes only the expected artifact. Same-size changed bytes and revoked membership fail. | [Fixed digest](../../../../../fixtures/W30.json), [reader](../../../../../fixtures/W30.resume.mjs) and [test](../../desktop-01443/vector.txt) |
| PN05 | Ten commands each take two keyboard chords in two languages. IME and modifier guards are tested. | [20 DOM keyboard actions](../../desktop-01440/chat-actions.json) |
| Rollback | The CLI reopened the verified receipt after the worker stopped and the disposable projection was moved aside. No duplicate effect. | [Offline worker and CLI](../../desktop-01435/README.md) |

[Source mappings](../../../../../apps/shell/README.md) cover C08/C09, OpenWorker and Nod. The packaged UI reuses the W06 isolated window and preload. The [100-frame offscreen measurement](../../desktop-01438/README.md) gave 16.7 ms p95 after a hidden-window failure of 1,016.6 ms. The [latest 50 of 100k](../../desktop-01443/vector.txt) is a separate indexed read measurement.

Independent reviewer experience42 held c4a0ea45 for online controller, independent digest, evidence and local-time gaps. The new tests cover all four, including spring-forward refusal and saving a repeated-hour deadline unchanged. Foreground P3, real second applications, native image input, screen readers, touch, additional platforms and standalone mobile R20 remain unqualified.

## Reproduction

Use detached engineering commit [e420f1d1](https://github.com/TheHalfmoon/ZeBot/commit/e420f1d1b57984b39d03e0f4e6117c0d7a21c06c), Windows x64 and Node 26.12.1 with the approved SDK stage. The last change only extracts fixture data. The packaged runtime was built from [b26f77b0](../../desktop-01443/README.md).

Run the following from a clean checkout with the frozen offline store. Use the pinned pnpm 12.14.0 CLI. Use [source recovery](../../SOURCE-RECOVERY.md) to restore local source roots for strict parity.

```powershell
pnpm install --offline --frozen-lockfile --ignore-scripts
node tools/intake/index.ts check --offline
node node_modules/typescript/bin/tsc --noEmit
node tools/intake/compose.ts --check
node --test --test-concurrency=1 "acceptance/*.test.mjs"
node tools/intake/parity.ts --order W30 --offline
```

[Sources and receipt digests](sources.json) identify pinned units, dependency evidence and selected traces. [Strict parity](../../desktop-01443/parity.json) covers the six active orders. Retain upstream notices and distribution holds.

For the [red](red.txt) and [green](green.txt) transcripts, feed the same test file W30.chat.test.mjs from e420f1d1 to Node on stdin from each checkout's acceptance directory, first at 735ec37a and then at e420f1d1. Use node --test-name-pattern="PN03 PN09 follow-ups" --input-type=module - with UTF-8 input. Each run executed one matching test. The retrospective baseline failed and the current code passed. Absolute paths were removed.


At e420f1d1 experience42 independently reviewed the revised implementation, focused results and 15 receipt digests. The synthetic experience review passed conditional on full verification and evidence retention. No outstanding synthetic blocker was identified.
