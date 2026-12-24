# W41 local speech contracts

Run `node --test acceptance/W41.test.mjs`. The fixture supplies synthetic frame sequence numbers, captions, confidence and local asset bytes. It opens no microphone, loads no weights and has no recording, network or audio output port.

## Owner integration

Use one `localSpeech` instance per exclusive W20 seat. Keep the grant, expected SHA-256 digest, asset bytes, local frame observer and clock under trusted owner control. Use the same current equipment and permission source for W20 and W41. Increment the grant generation on every permission, microphone or identity transition. Call `mute()` immediately on revoke or interruption, even when no samples are arriving. This retires the current turn. Keep the host's muted flag set until explicit unmute. For rollback call `unload()`, release the owner's local resources and retain the text editor.

1. Start each turn explicitly. Wake requires both opt-in and platform approval. Echo, mute or missing permission inhibits capture. A changed asset fails before W20 interrupts playback.
2. Use `state()` for the input indicator and plain-text caption. Use automatic text direction and polite announcements only for final results. Keep one `voicePreferences` registry per team. Select each reviewed voice by bot ID and use `project(bot)` for a detached owner-side copy. Voice selection leaves both bots’ response languages, routing, memory scopes, revisions and captions unchanged. Keep the owner copy private.
3. Use `previewTarget(text)` only for displaying a target. It accepts six W20 check phrases and four explicit mixed corrections. Stop, uncertain negation, control characters and arbitrary recipients return null. W20 retains the separate trusted interruption path. The T03 Arabic final interrupts all seats and returns the corrected desktop category for display only.
4. Recheck the closure from `readback()` before showing a reviewed transcript. A caption or target confers no authority. The T18 fixture separately verifies a signed W16 work event for tomorrow and private Arabic delivery.
5. For PD19 the trusted owner calls `reviewStatus(speech, devices, approved, visible)` for a separately approved simulated phone or laptop. Supply the approved W19 ID and fingerprint, the matching device category, and an independent focus observer. Return null when visibility is lost. Increase the focus generation on every transition, including a change away and back. Invoke the returned one-use closure after review. It checks the live final caption, seat, focus and peer identity before the W19 status probe and before releasing a receipt. Failed attempts need fresh review. The fixture reads no window fields and performs no clicks.

The fixture checks exact strings and interruption under a burst of callbacks. It cannot establish recognition accuracy, real echo detection, accessible rendering, operating system wake approval, actual device focus, spoken output, native microphone safety or P5 latency. These require independent qualification.

## COPY-FIRST and AUTH-1

Before adaptation, W20 returned `clarify` for `Ze check phones أقصد اللابتوبات`. Its capture lifecycle does not verify local asset bytes or bind wake approval. The W41 residual work is an exact correction table, a bounded asset check, live turn and caption checks, and independent per-bot preference selection. No speech engine was imported.

| Unit | Pinned source and Git blob | Treatment |
| --- | --- | --- |
| C05 | TheHalfmoon/Zain `dac15f2df131f5e6c1074fd84d999c76ee749e29`, `apps/server/src/zebot/VoiceFleet.ts`, `3998535a5290d53fba86724e202be1989d6cc4d4` | Reused W20. Adapted the six planning phrases in preview.ts and added exact corrections. |
| C10 | Same Zain commit, `packages/client-runtime/src/voice-input/controller.ts`, `968ae7b215e5358f3c59f0b5a456430333d85d4e` | Reused W20 capture cancellation, microphone checks, silence and interruption. Keep the [W20 attribution](../voice/README.md) and [T3 Code license](../teams/T3-Code-LICENSE.txt). |
| C43 | TheHalfMoon/Wispral `3945fed6b713da23c0ec954b3a95234ff41dd8df`, `crates/wispral-speech/src/lib.rs`, `5ee7d4210eacd0273c9f3f0532e939c0fbefee7b` | Adapted sha256_file_hex in index.ts to hash 64 KiB blocks of bounded local bytes. No filesystem or model selection from a caller. Retain [LICENSE](Wispral-LICENSE.txt) and [NOTICE](Wispral-NOTICE.txt). |

Verified these three source blob IDs against local Git objects and the final source lock. Wispral LICENSE and NOTICE are unchanged blobs `d645695673349e3947e8e5ae42332d0ac3164cd7` and `aceae78d150f08b9af3f279e529a66afb1bca23d`. Public redistribution remains on hold pending component review. P04 is conditional mobile phase display only. V02 is deferred. Neither unit, native entitlement, recorded voice nor asset rights are imported. Upstream runtime suites were not run.

The trusted final capture recognizes a bounded correction followed by an explicit stop in Arabic or English. Laptop, desktop and phone names may switch languages. The correction is display-only. The typed desktop preview accepts check phrases and never inhibits an active seat.
