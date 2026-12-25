import test from 'node:test'
import assert from 'node:assert/strict'
import {createTraceableResearchWorkspace} from '../packages/research/index.ts'

test('V4-X08 & V4-J06 capture immutable citations, dedup syndicated copies, bound iterations, and selectively invalidate edited spans', () => {
  const ws = createTraceableResearchWorkspace({workspaceId: 'ws-x08'})

  const c1 = ws.captureEvidence({
    sourceId: 'src-orig',
    urlOrPath: 'https://primary.example/report.pdf',
    title: 'Q4 Report',
    fetchedAt: 1_700_000_000_000,
    pageNumber: 3,
    charSpan: [10, 80],
    excerpt: 'Net revenue reached 420 million SAR in Q4.',
    audienceScope: 'shared',
  })
  // Syndicated mirror with identical content lineage deduplicates to same lineage ID (counts as 1 independent source!).
  const c2Mirror = ws.captureEvidence({
    sourceId: 'src-mirror',
    urlOrPath: 'https://syndicate.example/repost',
    title: 'Reposted Q4 Report',
    fetchedAt: 1_700_000_010_000,
    pageNumber: 1,
    charSpan: [0, 70],
    excerpt: 'Net revenue reached 420 million SAR in Q4.',
    audienceScope: 'shared',
  })
  const cPrivate = ws.captureEvidence({
    sourceId: 'src-priv',
    urlOrPath: 'file:///local/board-notes.pdf',
    title: 'Board Private',
    fetchedAt: 1_700_000_020_000,
    pageNumber: 1,
    charSpan: [0, 40],
    excerpt: 'Confidential bonus pool 15M SAR',
    audienceScope: 'private',
  })
  assert.equal(c1.sourceLineageId, c2Mirror.sourceLineageId)
  assert.equal(ws.countIndependentLineages([c1.captureId, c2Mirror.captureId]), 1)

  // Bounded iterative research (<=3 iterations, stops after 2 non-improvements, retains negative attempts).
  const loop = ws.runBoundedResearch({
    maxIterations: 5, // capped internally to 3!
    steps: [
      {improved: true, note: 'Found primary filing'},
      {improved: false, note: 'Missing archive mirror (negative attempt)'},
      {improved: false, note: 'No new corroboration'},
      {improved: true, note: 'Should never execute'},
    ],
  })
  assert.ok(loop.executedIterations <= 3)
  assert.equal(loop.stoppedEarly, true)
  assert.equal(loop.negativeAttempts.length, 2)

  // Build versioned bilingual Canvas claims; edit src-orig -> selectively invalidates ONLY claims citing src-orig (V4-J06)!
  const report = ws.createCanvasReport({
    title: 'Q4 Comparison / مقارنة الربع الرابع',
    claims: [
      {claimId: 'clm-rev', text: 'Revenue was 420M SAR', captureIds: [c1.captureId]},
      {claimId: 'clm-priv', text: 'Bonus pool 15M SAR', captureIds: [cPrivate.captureId]},
    ],
  })
  const inv = ws.updateSourceAndInvalidate('src-orig', 'Net revenue revised to 410 million SAR in Q4.')
  assert.deepEqual(inv.invalidatedClaimIds, ['clm-rev'])
  assert.deepEqual(inv.unaffectedClaimIds, ['clm-priv'])

  // Detached export strips private spans, lists omission count, and never auto-publishes externally.
  const detached = ws.exportDetached(report.reportId, {targetAudience: 'shared'})
  assert.equal(detached.autoPublished, false)
  assert.equal(detached.omittedCount, 1)
  assert.equal(JSON.stringify(detached).includes('Confidential bonus pool'), false)
  // Negative control: unsupported quote without captureId is rejected.
  assert.throws(
    () => ws.createCanvasReport({title: 'Bad', claims: [{claimId: 'clm-bad', text: 'Unsupported quote', captureIds: ['nonexistent']}]}),
    /unsupported quote/i,
  )
})
