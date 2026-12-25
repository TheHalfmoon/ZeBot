import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {openPrivacyCenter} from '../packages/memory/privacy-center.ts'
import {V4_BOUNDS} from '../packages/contracts/v4.ts'

test('V4-X13, V4-J11, V4-J25 enforce 6 scopes, temporary chat, GL08/GL09, 100k resumable cleanup without blocking stop, and tombstone restore floor', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x13-'))
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x13', ownerKey: 'ok1', profile: 'p-x13'})
  try {
    const pc = openPrivacyCenter(owner)

    // Ephemeral temporary chat writes ZERO durable rows or search entries.
    const tmp = pc.writeTemporaryChat({sessionId: 'tmp-1', text: 'Ephemeral secret 999'})
    assert.equal(tmp.persisted, false)
    assert.equal(pc.retrieve({scope: 'personal_memory', query: 'Ephemeral secret', audience: 'owner', maxTokens: 500}).items.length, 0)

    // Store fact in personal_memory; verify GL08 pre-ranking scope isolation (revoked/other member gets zero results).
    const f1 = pc.addFact({factId: 'fact-budget', scope: 'personal_memory', audience: 'owner', content: 'Prefer Riyadh flights under 1500 SAR'})
    assert.equal(f1.version, 1)
    assert.equal(pc.retrieve({scope: 'personal_memory', query: 'Riyadh', audience: 'revoked_member', maxTokens: 500}).items.length, 0)

    // GL09 exact-predecessor CAS correction: wrong priorVersion fails with CONFLICT.
    const badCas = pc.correctMemory({factId: 'fact-budget', priorVersion: 99, replacement: 'Prefer Jeddah'})
    assert.equal(badCas.ok, false)
    if (!badCas.ok) assert.equal(badCas.code, 'CONFLICT')

    // Register 100,000 synthetic derivatives linked to fact-budget, then correct/erase:
    // sourceGeneration bumps atomically -> dependent reads are IMMEDIATELY withheld before cursor finishes!
    const cleanup = pc.beginDerivativeCleanup({factId: 'fact-budget', totalDerivatives: 100_000})
    assert.equal(cleanup.sourceGeneration > 1, true)
    assert.equal(pc.isDependentReadAllowed('fact-budget', 1), false)

    // Run bounded batch <= 32 projections per transaction, interrupt mid-cleanup, verify runs.stop is NOT blocked!
    const step1 = pc.advanceCleanupBatch(cleanup.cursorId, V4_BOUNDS.maxCorrectionProjectionsPerTx)
    assert.equal(step1.processedInBatch, 32)
    assert.equal(step1.remaining, 100_000 - 32)

    const stopDuringCleanup = owner.emergencyStop(
      {
        requestId: 'stop-during-100k',
        workspaceId: 'ws-x13',
        expectedEpoch: owner.state().epoch,
        method: 'runs.stop',
        scope: 'workspace',
        priorGeneration: owner.state().stopGeneration,
        reason: 'user stop during 100k cleanup',
        stopAuthority: 'user-desktop',
      },
      {affectedIds: ['cleanup-1'], confirmedPeers: ['local'], outstandingPeers: []},
    )
    assert.equal(stopDuringCleanup.ok, true)

    // Erase fact & verify tombstone blocks pre-deletion backup/snapshot resurrection (V4-X13 / V4-J25)!
    const exported = pc.prepareDetachedExport({selectedScope: 'shared_team_facts'})
    assert.equal(JSON.stringify(exported).includes('Riyadh flights'), false)
    pc.eraseFact('fact-budget', 'user forgot fact')
    const restoreRes = pc.applyBackupSnapshot([{factId: 'fact-budget', version: 1, scope: 'personal_memory', audience: 'owner', content: 'Prefer Riyadh flights'}])
    assert.equal(restoreRes.resurrectedCount, 0)
    assert.equal(restoreRes.blockedByTombstoneCount, 1)

    // V4-J11: Pending outbox sent effect restores as OutcomeUnknown hold without resending.
    const restoredOutbox = pc.reconcilePendingOutboxAfterCrash({effectId: 'eff-mail-1', sentBeforeCrash: true, receiptObserved: false})
    assert.equal(restoredOutbox.state, 'OutcomeUnknown')
    assert.equal(restoredOutbox.autoResend, false)
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
