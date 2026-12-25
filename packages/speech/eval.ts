// X12 Speech Evaluation Harness — WER/CER & Critical-Slot Scorer.
// COPY-FIRST: Ported from TheHalfMoon/Wispral F06 (crates/wispral-speech/src/lib.rs
// compute_wer_cer, Apache-2.0; preserve packages/speech/Wispral-LICENSE.txt and
// packages/speech/Wispral-NOTICE.txt).

function normalizeArabicDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
}

function normalizeForScoring(text: string, arabicNormalize: boolean): string {
  let out = normalizeArabicDigits(text).normalize('NFC').toLowerCase()
  if (arabicNormalize) {
    out = out
      .replace(/[\u0640\u064b-\u065f\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
  }
  const tokens = out.match(/[\p{L}\p{N}]+/gu) ?? []
  return tokens.join(' ')
}

function levenshtein<T>(a: readonly T[], b: readonly T[]): number {
  const m = a.length
  const n = b.length
  const dp = new Uint32Array((m + 1) * (n + 1))
  for (let i = 0; i <= m; i++) dp[i * (n + 1)] = i
  for (let j = 0; j <= n; j++) dp[j] = j
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const del = dp[(i - 1) * (n + 1) + j]! + 1
      const ins = dp[i * (n + 1) + (j - 1)]! + 1
      const sub = dp[(i - 1) * (n + 1) + (j - 1)]! + cost
      dp[i * (n + 1) + j] = Math.min(del, ins, sub)
    }
  }
  return dp[m * (n + 1) + n]!
}

export function computeWerCer(
  reference: string,
  hypothesis: string,
  options?: {arabicNormalize?: boolean},
): {wer: number; cer: number; normalizedReference: string; normalizedHypothesis: string} {
  const arabicNormalize = options?.arabicNormalize ?? true
  const normRef = normalizeForScoring(reference, arabicNormalize)
  const normHyp = normalizeForScoring(hypothesis, arabicNormalize)

  const refWords = normRef ? normRef.split(' ') : []
  const hypWords = normHyp ? normHyp.split(' ') : []
  const wer =
    refWords.length === 0 ? (hypWords.length === 0 ? 0 : 1) : levenshtein(refWords, hypWords) / refWords.length

  const refChars = [...normRef.replace(/\s+/g, '')]
  const hypChars = [...normHyp.replace(/\s+/g, '')]
  const cer =
    refChars.length === 0 ? (hypChars.length === 0 ? 0 : 1) : levenshtein(refChars, hypChars) / refChars.length

  return {wer, cer, normalizedReference: normRef, normalizedHypothesis: normHyp}
}

export function scoreCriticalSlots(input: {reference: string; hypothesis: string}) {
  const extract = (text: string) =>
    normalizeArabicDigits(text).match(/\b(?:\d{4}-\d\d-\d\d|\d+(?:\.\d+)?|SAR|USD|EUR|GBP)\b/gi)?.map((s) => s.toUpperCase()) ?? []
  const refSlots = extract(input.reference)
  const hypSlots = extract(input.hypothesis)
  const matched = refSlots.filter((slot, idx) => hypSlots[idx] === slot).length
  const allCriticalMatched = refSlots.length === hypSlots.length && matched === refSlots.length
  return {refSlots, hypSlots, matched, allCriticalMatched}
}
