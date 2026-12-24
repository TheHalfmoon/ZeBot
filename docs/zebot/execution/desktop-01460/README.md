# Desktop results and Android dependency replay

W11 keeps the draft visible and preserves original excerpts beside omitted or conflicting references. Node 26.12.1 passed 33 cases across acceptance/W11.desktop.test.mjs and acceptance/W11.modes.test.mjs with concurrency one. The role draft smoke passed on cf9b9f28. The new local model smoke remains pending. Run python -I tools/portable/build.py and python -I tools/portable/chat.py PACKAGE --local-modes with the installed qwen2.5-coder:1.5b service on 127.0.0.1 port 11435.

## W35

In the disposable mobile-work-c5183fa8 Android stage, use the isolated SDK described in ../desktop-01457/README.md, JDK 17.0.20 and Gradle 9.4.1. The w35-locks.gradle init script contains allprojects { dependencyLocking { lockAllConfigurations() } }. With the isolated cache run

    gradle --no-daemon --no-parallel --max-workers=2 --no-scan --console=plain -I PATH/w35-locks.gradle -Pandroid.builder.sdkDownload=false -PreactNativeArchitectures=x86_64 --offline --dependency-verification strict :app:dependencies --configuration debugRuntimeClasspath

The first pass used --write-locks --write-verification-metadata sha256 in place of --offline --dependency-verification strict. Resolution took 22m33s and offline replay took 3m31s. Neither graph contained FAILED. The SDK warned about missing platform-tools. No app compilation or device operation.

[Candidate digests](android-candidate/review.json) cover app/gradle.lockfile and gradle/verification-metadata.xml archived with .txt suffixes. Compare the 380 modules and 1,558 artifact entries with independently trusted publisher evidence before approval. The original cache supplied both the baseline and replay. Keep these candidates out of active native locks. iOS dependencies, merged permissions, hardware, pairing, lifecycle and release qualification remain open.

## Work on this phone

P02 local deletion now checks the selected role, revision and active edit before changing one entry. SQLite rejects a concurrent change. Pinned only combines with N04 search. The first deletion test observed Unsupported local action before implementation. Run node --test --test-concurrency=1 acceptance/W35*.test.mjs for [21 local checks](mobile-tests.txt). Run the frozen offline mobile install in a disposable directory, node node_modules/typescript/bin/tsc --noEmit and node node_modules/expo/bin/cli export --platform all --max-workers 1 --output-dir verify-guard. Both [Hermes exports](mobile.json) matched the tested sources. Screen interactions and OS lifecycle dismissal still require native testing.

Run python -I tools/mobile/manifest-inputs.py EXPO_STAGE GRADLE_USER_HOME with the Android candidate stage described above. [Manifest inputs](android-candidate/inputs.json) account for all 140 candidate AAR files across configurations by generated digest. The debug overlay adds SYSTEM_ALERT_WINDOW and enables cleartext traffic despite the main removal directive for the overlay permission. Confirm final variant behavior from merged manifests. Keep notification, boot, badge, biometric and network declarations under review. Input declarations do not establish installed grants.

## Corrected disposable Android inputs

[Recovery commands](../../../../apps/mobile/README.md) apply the same offline policy to both generated debug variants. In mobile-work-c5183fa8 the first pass updated two files. The second pass reported zero changes. Both canonical LF digests were e88c60d4d81159fc3c16aecabb48e33add289e0289a6fc32451f1f76133c0140. The [second inventory](android-candidate/after.json) still finds overlay requests in two React Android debug libraries. Verify actual merge results for every variant before claiming the permission absent. This correction is regenerated after prebuild and does not modify upstream Expo. [Mobile checks](mobile-debug.txt) include rejection of unexpected input.

## Windows 0.14.60-dev

Revision 542f07a3127083864a3ed7fbb6f2359dfaf5e16b passed [GitHub intake](https://github.com/TheHalfmoon/ZeBot/actions/runs/51603366966), pnpm exec tsc --noEmit, the 22 W35 tests and disposable Windows packaging. Run python -I tools/portable/build.py then python -I tools/portable/chat.py PACKAGE --role-draft. All 2,463 packaged files verified. The [Arabic role preview](chat-role-draft-roles.png) and [receipt](chat-role-draft.json) cover two inactive roles with prompts and model names excluded. No local model inference ran in this smoke. The 888-test clean sweep belongs to f38d1c29.

The isolated SDK at D:/ZeBot-Astra/android-sdk-w35-3afa82ae reported no missing Android inputs. Set ANDROID_HOME to this directory before running node tools/mobile/prepare.ts --offline --verify-locks. The approved native digest set is missing. Obtain independently reviewed Android locks and iOS Podfile.lock with macOS, Xcode and CocoaPods, then verify restoration, generated permissions, merged variants and pairing on authorized Pixel 7 Android 14 and iPhone 13 iOS 18 hardware. Preserve W04-R10, W05-R12 and physical and production holds.
