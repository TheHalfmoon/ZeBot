# Portable roles and local recovery

[61 targeted checks](delta.txt) across W35, W38, W43 and W45 passed. Run node --test --test-concurrency=1 acceptance/W35*.test.mjs acceptance/W38*.test.mjs acceptance/W43.test.mjs acceptance/W45.test.mjs. Run python -I tools/portable/build.py then python -I tools/portable/chat.py PACKAGE --role-draft.

W38 now records pending operations before sampling time. A process exit at any of four observed boundaries requires explicit room recovery. Only a trusted owner can retire links and retain private drafts. Role export remaps IDs and drops prompts, messages, grants, provider settings and names. Review never activates roles. W43 requires one monotonic owner generation across listening and private delivery checks. W45 adds a clock-independent durable revocation record. Live access remains disabled.

[Android SDK preflight](android.txt) used an isolated Android SDK with Platform 37.0 revision 2, Build Tools 37.0.0 and NDK 27.1.12297006. The existing Android SDK license was reused and new license requests were declined. An isolated Gradle 9.4.1 distribution matched SHA-256 2ab2958f2a1e51120c326cad6f385153bb11ee93b3c216c5fccebfdfbb7ec6cb. Dependency resolution does not qualify a build. Keep native locks, merged permissions, paired devices, platform reviews and release holds open.


The [Arabic portable role run](chat-role-draft.json) at f38d1c29 verified 2,462 files, configured two local models without contacting them, and [previewed two inactive roles](chat-role-draft-roles.png) after checking that prompts and model labels were absent.
