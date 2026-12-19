# ZeBot foundation drift · historical review

## README.md

*   **[High] Missing implementation** Automatic routing without addressing the assistant cannot be inferred from a successful composer example.
    *   Design: docs/zebot/README.md:60 requires automatic natural-language Build routing and held-out thresholds.
    *   Code: apps/web/src/components/chat/zeBot.ts:3–4 returns native without a prefix. apps/web/src/components/chat/useComposerSend.ts:603–619 bypasses direct annotations and holds mixed drafts and pending approvals.
    *   Priority: Unaddressed corrections and ambiguous projects must never result in unreviewed edits.
    *   Proposed action: Code change
*   **[High] Missing implementation** No durable assistant execution across the proposed boundaries.
    *   Design: docs/zebot/README.md:22–26,59 requires transactional ingress, receipts, leases, outbox and restart recovery.
    *   Code: search for outbox, idempotencyKey and startTurn under apps/server/src/zebot returns no implementation. apps/web/src/components/chat/useComposerSend.ts:344 uses the existing thread command.
    *   Priority: A lost acknowledgement could turn a retry into a second effect.
    *   Proposed action: Code change

## DEVICES-AND-WATCH.md

*   **[High] Missing implementation** Process-local reservations and replay protection end on restart.
    *   Design: docs/zebot/DEVICES-AND-WATCH.md:14,19,33 requires input drain, fresh observation and durable event and edit handling.
    *   Code: apps/server/src/zebot/DevicePlanner.ts:13–15,73–80 stores pauses in maps. DiscordWatch.ts:19,25–38 keeps seen messages locally and ages entries out.
    *   Priority: A surviving external session or redelivered alert can outlive that state.
    *   Proposed action: Code change

## VOICE-FLEET.md

*   **[High] Missing implementation** Stop only reaches the preview planner.
    *   Design: docs/zebot/VOICE-FLEET.md:34–36 requires native interruption and correction handling.
    *   Code: apps/server/src/zebot/VoiceFleet.ts:37–60 matches completed phrases after transcription and confidence validation. scripts/zebot-voice.ps1:6–13 selects four English phrases.
    *   Priority: A UI acknowledgement cannot establish that input stopped at a disconnected host.
    *   Proposed action: Code change

## ZECARD-AND-BOTS.md

*   **[High] Missing implementation** The ticket demo cannot reconcile settlement or refunds and bot routes cannot prove principal isolation.
    *   Design: docs/zebot/ZECARD-AND-BOTS.md:5,16,45–46 requires issuer reconciliation, challenge handling and refund states.
    *   Code: scripts/zebot-zecard-lab.mjs:80–102 trusts the fixture, records a simulated local receipt and returns unused reservation. apps/server/src/zebot/BotTeam.ts:31–46 returns workspace and bot as its memory key.
    *   Priority: Neither a synthetic balance nor a route plan can authorize spending or sensitive retrieval.
    *   Proposed action: Code change

## FEATURE-SOURCING.md

*   **[High] Missing implementation** A draft cannot attest safe replay.
    *   Design: docs/zebot/FEATURE-SOURCING.md:204–208 requires isolated replay, target drift detection, version approval and scheduled delivery.
    *   Code: apps/server/src/zebot/TeachDraft.ts:6–30 stops at first submit and emits review-only steps. No trusted recorder, replay or scheduling binding appears in that module.
    *   Priority: An opaque control number alone cannot identify a changed page.
    *   Proposed action: Code change

## SOURCES.md

*   **[Medium] Unexplained deviation** The Hermes integration points at a different phone-harness revision.
    *   Design: docs/zebot/SOURCES.md:11 identifies 8f1e0ffb as the candidate to evaluate.
    *   Code: Hermes 2819be45 plugin-catalog/phone-harness.yaml:2–6 selects 549d300e and the integrations/hermes subdirectory.
    *   Priority: Testing the candidate alone would leave the plugin's actual dependency unexamined.
    *   Proposed action: Design correction

## orcel-coverage.csv

No drift detected
