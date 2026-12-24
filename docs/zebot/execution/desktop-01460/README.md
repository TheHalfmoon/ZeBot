# Desktop results and Android dependency replay

W11 keeps the draft visible and preserves original excerpts beside omitted or conflicting references. Node 26.12.1 passed 33 cases across acceptance/W11.desktop.test.mjs and acceptance/W11.modes.test.mjs with concurrency one. The role draft smoke passed on cf9b9f28. The new local model smoke remains pending. Run python -I tools/portable/build.py and python -I tools/portable/chat.py PACKAGE --local-modes with the installed qwen2.5-coder:1.5b service on 127.0.0.1 port 11435.

## W35

In the disposable mobile-work-c5183fa8 Android stage, use the isolated SDK described in ../desktop-01457/README.md, JDK 17.0.20 and Gradle 9.4.1. The w35-locks.gradle init script contains allprojects { dependencyLocking { lockAllConfigurations() } }. With the isolated cache run

    gradle --no-daemon --no-parallel --max-workers=2 --no-scan --console=plain -I PATH/w35-locks.gradle -Pandroid.builder.sdkDownload=false -PreactNativeArchitectures=x86_64 --offline --dependency-verification strict :app:dependencies --configuration debugRuntimeClasspath

The first pass used --write-locks --write-verification-metadata sha256 in place of --offline --dependency-verification strict. Resolution took 22m33s and offline replay took 3m31s. Neither graph contained FAILED. The SDK warned about missing platform-tools. No app compilation or device operation.

[Candidate digests](android-candidate/review.json) cover app/gradle.lockfile and gradle/verification-metadata.xml archived with .txt suffixes. Compare the 380 modules and 1,558 artifact entries with independently trusted publisher evidence before approval. The original cache supplied both the baseline and replay. Keep these candidates out of active native locks. iOS dependencies, merged permissions, hardware, pairing, lifecycle and release qualification remain open.
