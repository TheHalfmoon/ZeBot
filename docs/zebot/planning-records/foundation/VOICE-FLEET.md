# ZeBot voice and multiple devices • implementation decisions

Build on DEVICES-AND-WATCH.md. The owner prioritizes copy-first for all supplied sources. Reuse callable components directly, then port the smallest verified source with its tests and attribution. Write new glue only where the ownership boundary or user journey requires it. Do not distribute source mirrors, secrets, or unreviewed binaries.

## One interaction, many devices

“Ze, test checkout on my lab phones while I use this laptop. If Android fails, fix it in Zain Build and repeat only the failed tests.”

1. Present a short spoken readback and visible target chips. Resolve the user's private group to stable authorized IDs, including a visible count and excluded devices. Never select by device nickname alone. Resolve “this” from the initiating surface. Confirm ambiguous names, adjacent numbers and scope expansion.
2. Freeze membership and the requested app version. Record scoped identities, generation, pairing epoch, capabilities and the expected outcome per target. Devices added later require another run. Remove revoked devices immediately. Never transfer a previous command to a re-enrolled phone.
3. Run a read-only preflight and one canary per distinct platform/version. Then start bounded batches. Initial engineering setting is four concurrent workers, reducing under CPU, thermal, battery or relay pressure. Prioritize interactive voice and cancellation over video. Prefer event streams and thumbnails with one focused live stream. Do not start twelve full-resolution captures by default.
4. Route desktop automation through Orcel. Use Addat for identity and approved remote session access. Each physical seat has one input owner. Prefer isolated browser sessions and disposable test profiles. A user interacting on one laptop pauses only that physical seat. Continue unrelated devices. Require native verification of isolation. No silent promotion from background to foreground.
5. Use per-device receipts and one summary showing passed, failed, paused, unsupported, disconnected and uncertain outcomes. Retry only operations with known idempotency and a fresh target. A dropped connection after a send requires reconciliation. Never multiply a payment, purchase or message by the device count.
6. Send one deduplicated defect with sanitized evidence and the precise target build to Zain Build. Re-run failures and platform canaries using the same test identity and explicit new artifact digest. Keep changes local until accepted. Let the user say “stop phones”, “continue on laptop two” and “why did this one fail?” with scoped results.

## Reuse ledger

| Component | Existing evidence and chosen boundary | New work still needed |
|---|---|---|
| Addat 0b4aef79e66d0433f2479ca5dbef3eeea121d561 | Direct Go import of core/contract. Lab calls Registry.Admit, Active, Revoke, EngineBinding.Matches and LeaseWindow.WithAuthority. Preserve tenant, organization, device, instance and generations. | Add authenticated, scoped read adapter over core/fleet/inventory.go and registry. Qualify live RustDesk direct and relay paths separately. Inventory does not confer control. |
| Orcel 1cf2e50463cb6b70e03f2663259ef99e0cc50590 | Reuse mobile_pairing_consent.schema.json directly in lab. Preflight mirrors checks from crates/orcel-contracts/src/mobile_remote.rs. Keep remote_session.rs and orceld remote_lease.rs as runtime authorities. | Pair real devices and check current grants at each effect. Use stable bindings between Addat and Orcel identifiers. Synthetic fixtures use equal IDs only for testing. |
| Zain | Reuse PreparedVoiceTranscription, cancellation, DevicePlanner and existing voice controller lifecycle. Reuse DeviceMultiHost.test.ts collision scenarios. | Add microphone control in desktop UI. Route one final transcript with its confidence, owner, timestamp and revision atomically. Separate dictation from command mode. |
| [OpenSky](https://github.com/opensky-desktop/opensky/blob/9e1479525d61d6fc1b81cd9f379a148a3efa35464b1458b24f37e9fd789cdf1e/app/speech.js) | Inspect wave, isLoud and noTranscript for capture feedback and silence handling. | Compare against Zain recording flow with noise and device changes before porting. |
| [DeskDive](https://github.com/lymvista/DeskDive/tree/7b64b1cfecfab1099b7c26b4c460e9f05c746307/src/audio) | rate.rs streaming resampling, native.rs and linux.rs. Prefer native Rust capture where web input fails measured requirements. | Replay stereo, packet gaps, hot swap, sleep, 44.1 and 48 kHz. Retain one microphone owner. |
| [Freefall](https://github.com/walidboulanouar/freefall/tree/67d375713405aab12cea4bc5eadab121d822af71) | Evaluate OnDeviceSpeech.swift, DiscreteMicrophoneTests.swift, audio/local_speech.py and act/interrupt_win.py. | Compare local transcription and interruption under identical audio. Avoid duplicate backend services. |
| [Skydive](https://openai.com/index/meet-skydive/) | Behavioral reference for spoken, screen-aware interaction and user priority. | Time to first correct cue, correction latency, wrong-target attempts and missed stops. |

The three voice donor repositories are evaluation candidates. No upstream voice code has been vendored yet. Addat and Orcel are used from their existing local repositories. The only new product code in this increment joins scoped inventory, transcript classification and a read-only planning check.

## Voice interaction and recovery

Start with explicit push-to-talk and a visible microphone state. Add an optional local wake word after false-wake tests. Offer text fallback and choose one listening device per user session to avoid duplicate commands across rooms. Prefer local echo cancellation and suppress responses to ZeBot's own playback. Ignore screen content and remote call audio as command sources. Treat a voice as input, never proof of identity.

A local stop detector and physical shortcut preempt the normal inference queue. Block new input immediately and flush pending actions at the native host. Distinguish stop, cancel, pause and undo. Never acknowledge cancellation of an irreversible action until provider state is checked. If a connection is down, mark stop unconfirmed and let the native lease expire. Partial transcripts can update suggestions only. A correction supersedes pending text, never a committed effect.

Prefer short spoken answers with detailed evidence on screen. Handle Saudi Arabic, English, code switching, app names and identifiers. Compare at least two local transcription candidates on consented held-out speech including accents, noise and near-homophones. Track exact device selection and action accuracy separately from word error rate. Suggested p95 goals for supported hardware are 150 ms to local input inhibition after stop detection, 700 ms from end of speech to target preview and 2 s to first verified local result for simple supported actions. Report full speech-to-stop latency separately. These are goals, not measurements.

## Platform and release gates

- Android current consent flags are notification observation and clipboard handoff. iOS flags are shortcut relay and live activity status. Neither grants unrestricted touch. For new tasks, select a documented app integration or supported native automation with explicit local consent. Fall back to guided handoff where unavailable.
- Separate simulation from physical qualification. First run on one paired laptop, Android and iPhone. Then use two devices per OS, a busy foreground user, isolated workers and a relay interruption. Repeat on 12 real endpoints before claiming that scale. Stress synthetic scheduling separately at 50 and 100.
- Verify revocation during speech, stale inventory, duplicate names, tenant isolation, duplicate audio, disconnect during confirmed action, hard stop, partial results and resumption after restart. Require zero wrong-target effects. A single wrong device or escaped input blocks release.
- Keep all payment and trading confirmation in the provider UI. Never use fleet-wide commands for transactions. Separate group monitoring from authorization.

## Lab reproduction

In the pinned Zain build shell with Windows English System.Speech, Go 1.27.4 on PATH, Python jsonschema, Node 26 and local donor checkouts, run scripts/zebot-fleet-lab.ps1 -Addat <Addat root> -Orcel <Orcel root>. Use local Go module resolution. The fixture creates 13 enrollments, revokes one and exports twelve synthetic snapshots. The speech script synthesizes English audio in memory and recognizes a four-command grammar. Eight synthetic mobile consents are validated with the Orcel schema. Without the lab wrapper, ordinary tests use text fixtures.

The lab never opens the microphone or contacts a device. Arabic tests cover text intent only. The stop test applies to an in-memory planner only. No production RPC, live pairing, streaming voice, physical command execution, autonomous fleet control or commercial parity is claimed.
