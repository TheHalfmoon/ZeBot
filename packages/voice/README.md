# W20 local voice turns

Use voiceSeats from a trusted host. Supply a monotonic millisecond clock, current recording permission and microphone identity for each seat, an immediate input inhibition callback and a playback interruption callback. Keep one registry per owner. Stop releases capture and inhibits before producing a handback ticket. Explicit handback requires the current ticket after three quiet seconds. Signal human activity via hardwareStop to restart that interval. Do not infer handback from silence.

No input executor is exposed. Speech can select a preview or stop. Stop all covers registered seats in this owner. The local ticket is not remote confirmation. Lost remote acknowledgements must keep dependent work held. Raw microphone access, echo classification and physical stop latency require separate qualification.

## AUTH-1

- C05 from TheHalfmoon/Zain dac15f2df131f5e6c1074fd84d999c76ee749e29, apps/server/src/zebot/VoiceFleet.ts, blob 3998535a5290d53fba86724e202be1989d6cc4d4. Copied the English and Arabic phrases and adapted the confidence bound for preview only.
- C10 at the same revision, packages/client-runtime/src/voice-input/controller.ts, blob 968ae7b215e5358f3c59f0b5a456430333d85d4e. Adapted capture ownership, five minute limit and cancellation per seat. Retain the [T3 Code notice](../teams/T3-Code-LICENSE.txt). No public redistribution clearance.
- C21 Orcel qualification and C51 Pipecat user turn completion remain references. No native input code, speech engine or third-party audio is included.

## Windows dictation

The separate composer action uses the installed Windows System.Speech recognizer after a native confirmation per phrase. It stops on focus loss, cancellation, window closure or the 20 second timeout. The result is editable and goes only to the draft after explicit insertion. English and Arabic require an installed Windows recognizer in that language. No speech transcript is interpreted as a device instruction here. No audio is saved by this code.
