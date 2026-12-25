import test from 'node:test'
import assert from 'node:assert/strict'
import {computeWerCer, scoreCriticalSlots} from '../packages/speech/eval.ts'
import {createVoiceAmendmentController} from '../packages/voice/v4-amend.ts'

test('V4-X12 (F06) computes exact WER/CER and critical-slot accuracy for Arabic Eastern and Western digits', () => {
  const exact = computeWerCer('حجز اجتماع يوم ١٥ يناير الساعة ٣', 'حجز اجتماع يوم 15 يناير الساعة 3', {arabicNormalize: true})
  assert.equal(exact.wer, 0)
  assert.equal(exact.cer, 0)

  const err = computeWerCer('pay 95 SAR on Friday', 'pay 99 SAR on Friday', {arabicNormalize: false})
  assert.ok(err.wer > 0)

  const slots = scoreCriticalSlots({reference: 'SAR 95 on 2026-12-25 for Sara', hypothesis: 'SAR 95 on 2026-12-25 for Sara'})
  assert.equal(slots.allCriticalMatched, true)
  const badSlots = scoreCriticalSlots({reference: 'SAR 95 on 2026-12-25', hypothesis: 'SAR 99 on 2026-12-25'})
  assert.equal(badSlots.allCriticalMatched, false)
})

test('V4-X12, V4-J17, V4-NB04 block partial dispatch, flag low-confidence numerals/Bluetooth loss, preserve keep[], and enforce barge-in quiet window', () => {
  let now = 1_700_000_000_000
  const voice = createVoiceAmendmentController({now: () => now})

  // Negative control: interim streaming partial transcript NEVER dispatches an action.
  const partial = voice.receiveTranscript({
    utteranceId: 'utt-1',
    isFinal: false,
    text: 'Send 500 SAR to',
    locale: 'en',
    audioRoute: 'bluetooth_headset',
    slotConfidences: {amount: 0.99},
  })
  assert.equal(partial.status, 'draft_only')
  assert.equal(partial.dispatched, false)

  // V4-J17: Final transcript with low-confidence digit OR Bluetooth drop requires explicit typed/tap confirmation!
  const lowConf = voice.receiveTranscript({
    utteranceId: 'utt-2',
    isFinal: true,
    text: 'غيّر الموعد إلى يوم ١٥ الساعة ٤',
    locale: 'ar',
    audioRoute: 'bluetooth_headset',
    slotConfidences: {day: 0.62, hour: 0.95},
  })
  assert.equal(lowConf.requiresConfirmation, true)
  assert.equal(lowConf.dispatched, false)

  const btDrop = voice.receiveTranscript({
    utteranceId: 'utt-3',
    isFinal: true,
    text: 'Change Thursday to Friday except Sara',
    locale: 'en',
    audioRoute: 'speaker_after_bluetooth_drop',
    routeChangedMidUtterance: true,
    slotConfidences: {day: 0.98},
  })
  assert.equal(btDrop.requiresConfirmation, true)
  assert.deepEqual(btDrop.lockedExceptions, ['Sara'])

  // Headphone-to-speaker privacy pause refuses speaking restricted content aloud.
  const tts = voice.prepareSpokenReply({audioRoute: 'speaker', restrictedContent: true, agentLanguage: 'ar'})
  assert.equal(tts.pausedForPrivacy, true)

  // Barge-in silences playback immediately and enforces 3000ms quiet window before re-arming mic.
  const barge = voice.bargeIn()
  assert.equal(barge.playbackSilenced, true)
  assert.equal(voice.canRearmMic(), false)
  now += 3_000
  assert.equal(voice.canRearmMic(), true)

  // Local Stop inhibits immediately before any network call.
  const stop = voice.localStop()
  assert.equal(stop.inhibitedLocallyFirst, true)
  assert.equal(stop.networkCallsMade, 0)
})
