// X12 — Voice Correction, Amendment Bridge & Barge-In Arbitration.
// COPY-FIRST: Preserves Wispral F05/F07 queue/ring semantics & F09 output-device
// awareness. Interim transcripts stay draft_only; low-confidence numerals or
// Bluetooth drops require explicit typed/tap confirmation; locked exceptions
// ("except Sara") survive amendment; local Stop inhibits before any network I/O.

export interface VoiceTranscriptInput {
  utteranceId: string
  isFinal: boolean
  text: string
  locale: 'en' | 'ar'
  audioRoute: string
  routeChangedMidUtterance?: boolean
  slotConfidences: Record<string, number>
}

export function createVoiceAmendmentController(options?: {now?: () => number; confidenceThreshold?: number}) {
  const clock = options?.now ?? (() => Date.now())
  const threshold = options?.confidenceThreshold ?? 0.85
  let quietUntilMs = 0
  let inhibited = false

  function extractExceptions(text: string): string[] {
    const out: string[] = []
    const enMatch = /\b(?:except|keep)\s+([A-Z][a-zA-Z0-9_-]{1,40})/g
    let m: RegExpExecArray | null
    while ((m = enMatch.exec(text)) !== null) {
      if (m[1]) out.push(m[1])
    }
    const arMatch = /(?:ما عدا|باستثناء|أبقِ)\s+([\u0600-\u06FFa-zA-Z0-9_-]{2,40})/g
    while ((m = arMatch.exec(text)) !== null) {
      if (m[1]) out.push(m[1])
    }
    return [...new Set(out)]
  }

  function receiveTranscript(input: VoiceTranscriptInput) {
    if (inhibited) {
      return {
        utteranceId: input.utteranceId,
        status: 'inhibited_by_stop' as const,
        dispatched: false as const,
        requiresConfirmation: true as const,
        lockedExceptions: [] as string[],
      }
    }
    const lockedExceptions = extractExceptions(input.text)
    if (!input.isFinal) {
      // Negative control (V4-X12): partial/interim speech NEVER dispatches or mutates runs!
      return {
        utteranceId: input.utteranceId,
        status: 'draft_only' as const,
        dispatched: false as const,
        requiresConfirmation: true as const,
        lockedExceptions,
      }
    }
    const lowConfidenceSlots = Object.entries(input.slotConfidences)
      .filter(([, score]) => score < threshold)
      .map(([slot]) => slot)
    const hasMixedDateOrDigits = /[٠-٩\d]/.test(input.text)
    const routeDropped = input.routeChangedMidUtterance === true || /drop/i.test(input.audioRoute)
    const requiresConfirmation = lowConfidenceSlots.length > 0 || routeDropped || (input.locale === 'ar' && hasMixedDateOrDigits)

    return {
      utteranceId: input.utteranceId,
      status: requiresConfirmation ? ('awaiting_typed_confirmation' as const) : ('ready_to_amend' as const),
      dispatched: false as const,
      requiresConfirmation,
      lowConfidenceSlots,
      routeDropped,
      lockedExceptions,
    }
  }

  function prepareSpokenReply(input: {audioRoute: string; restrictedContent: boolean; agentLanguage: 'en' | 'ar'}) {
    const isSpeaker = /speaker/i.test(input.audioRoute)
    if (input.restrictedContent && isSpeaker) {
      return {pausedForPrivacy: true as const, spoken: false as const, reason: 'headphone_to_speaker_privacy_pause'}
    }
    return {pausedForPrivacy: false as const, spoken: true as const, language: input.agentLanguage}
  }

  function bargeIn() {
    quietUntilMs = clock() + 3000
    return {playbackSilenced: true as const, quietUntilMs, freshTicketRequired: true as const}
  }

  function canRearmMic(): boolean {
    return !inhibited && clock() >= quietUntilMs
  }

  function localStop() {
    inhibited = true
    quietUntilMs = clock() + 3000
    return {inhibitedLocallyFirst: true as const, networkCallsMade: 0 as const}
  }

  function rearm() {
    inhibited = false
    quietUntilMs = 0
    return {rearmed: true as const}
  }

  return {receiveTranscript, prepareSpokenReply, bargeIn, canRearmMic, localStop, rearm}
}
