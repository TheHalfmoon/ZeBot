import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {
  V4_BOUNDS,
  V4_EXTENSION_VERSION,
  negotiateV4Extension,
  validateV4Envelope,
} from '../packages/contracts/index.ts'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'

test('V4 W03 extension negotiation rejects unknown major, feature, and required fields', () => {
  const ok = negotiateV4Extension({
    extensionVersion: V4_EXTENSION_VERSION,
    requiredFeatures: ['v4.routes', 'v4.council'],
    optionalFeatures: ['v4.future-optional'],
  })
  assert.equal(ok.ok, true)
  if (ok.ok) {
    assert.deepEqual(ok.acceptedFeatures, ['v4.routes', 'v4.council'])
    assert.deepEqual(ok.ignoredOptionalFeatures, ['v4.future-optional'])
  }

  const badMajor = negotiateV4Extension({extensionVersion: 2})
  assert.equal(badMajor.ok, false)
  if (!badMajor.ok) assert.equal(badMajor.error.code, 'UNSUPPORTED')

  const badFeature = negotiateV4Extension({extensionVersion: 1, requiredFeatures: ['v4.nonexistent']})
  assert.equal(badFeature.ok, false)
  if (!badFeature.ok) assert.equal(badFeature.error.code, 'UNSUPPORTED')

  const badField = negotiateV4Extension({extensionVersion: 1, requiredFields: ['unknownRequiredField']})
  assert.equal(badField.ok, false)
  if (!badField.ok) assert.equal(badField.error.code, 'UNSUPPORTED')
})

test('V4 W03 envelope rejects localized display labels as IDs and enforces 64-node bound', () => {
  const localizedId = validateV4Envelope({
    requestId: 'req-1',
    workspaceId: 'مساحة-عمل',
    expectedEpoch: 7,
    expectedRevision: 0,
    idempotencyKey: 'idem-1',
    purpose: 'test',
    expiry: Date.now() + 60_000,
    method: 'runs.quote',
    payload: {taskRef: 'task-1', mode: 'Council', recipients: ['agent-a']},
  })
  assert.equal(localizedId.ok, false)

  const overNodes = validateV4Envelope({
    requestId: 'req-2',
    workspaceId: 'ws-main',
    expectedEpoch: 7,
    expectedRevision: 0,
    idempotencyKey: 'idem-2',
    purpose: 'test',
    expiry: Date.now() + 60_000,
    method: 'runs.quote',
    payload: {
      taskRef: 'task-1',
      mode: 'Team',
      recipients: ['agent-a'],
      nodes: Array.from({length: V4_BOUNDS.maxAssignmentNodes + 1}, (_, i) => `n-${i}`),
    },
  })
  assert.equal(overNodes.ok, false)
  if (!overNodes.ok) assert.equal(overNodes.error.code, 'DENIED')
})

test('V4 W05 owner extension enforces single writer, idempotency conflict, monotonic stop, and tombstones', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-v4-owner-'))
  let now = 1_700_000_000_000
  const owner = openV4OwnerExtension({
    directory: dir,
    workspaceId: 'ws-alpha',
    ownerKey: 'owner-k1',
    profile: 'prof-1',
    epoch: 7,
    wallClock: () => now,
  })
  try {
    // Second concurrent writer is refused immediately.
    assert.throws(
      () => openV4OwnerExtension({directory: dir, workspaceId: 'ws-alpha', ownerKey: 'owner-k2', profile: 'prof-1'}),
      /another owner already holds this profile/,
    )

    const env1 = {
      requestId: 'req-bind-1',
      workspaceId: 'ws-alpha',
      expectedEpoch: 7,
      expectedRevision: 0,
      idempotencyKey: 'idem-bind-1',
      purpose: 'bind agent route',
      expiry: now + 60_000,
      method: 'routes.bind',
      payload: {
        agentId: 'agent-analyst',
        expectedAgentVersion: 1,
        routeSetVersion: 1,
        stage: 'primary',
        profileId: 'prof-local',
        accountGrantId: 'grant-a1',
        modelId: 'llama3.2',
        ceiling: 100,
      },
    }
    const r1 = owner.executeMutation(env1, ({nextRevision}) => ({
      ok: true,
      operationId: 'op-bind-1',
      status: 'bound',
      eventType: 'Completed',
      evidenceRefs: ['ev-bind-1'],
      data: {revision: nextRevision},
    }))
    assert.equal(r1.ok, true)
    if (!r1.ok) return
    assert.equal(r1.revision, 1)

    // Replay same key + same canonical payload returns identical outcome without advancing revision.
    const replay = owner.executeMutation(env1, () => {
      throw Error('handler must not run on idempotent replay')
    })
    assert.deepEqual(replay, r1)
    assert.equal(owner.state().revision, 1)

    // Same key + changed payload returns CONFLICT without mutation.
    const conflict = owner.executeMutation(
      {...env1, requestId: 'req-bind-2', payload: {...env1.payload, modelId: 'different-model'}},
      () => {
        throw Error('handler must not run on conflict')
      },
    )
    assert.equal(conflict.ok, false)
    if (!conflict.ok) assert.equal(conflict.error.code, 'CONFLICT')

    // Stale revision rejected with zero mutation.
    const stale = owner.executeMutation(
      {...env1, requestId: 'req-bind-3', idempotencyKey: 'idem-bind-3', expectedRevision: 0},
      () => {
        throw Error('handler must not run on stale revision')
      },
    )
    assert.equal(stale.ok, false)
    if (!stale.ok) assert.equal(stale.error.code, 'STALE')
    assert.equal(owner.state().revision, 1)

    // Monotonic emergency stop: deduplicates by requestId BEFORE priorGeneration, never downgrades.
    const stop1 = owner.emergencyStop(
      {
        requestId: 'stop-req-1',
        workspaceId: 'ws-alpha',
        expectedEpoch: 7,
        method: 'workspace.stop',
        scope: 'workspace',
        priorGeneration: 0,
        reason: 'user pressed stop all',
        stopAuthority: 'user-desktop',
      },
      {affectedIds: ['run-1', 'run-2'], confirmedPeers: ['dev-win'], outstandingPeers: ['dev-phone-offline']},
    )
    assert.equal(stop1.ok, true)
    if (!stop1.ok) return
    assert.equal(stop1.generation, 1)
    assert.equal(stop1.deduplicated, false)
    assert.deepEqual(stop1.outstandingPeers, ['dev-phone-offline'])

    // New stop with stale priorGeneration=0 still increases monotonically to generation=2.
    const stop2 = owner.emergencyStop(
      {
        requestId: 'stop-req-2',
        workspaceId: 'ws-alpha',
        expectedEpoch: 7,
        method: 'workspace.stop',
        scope: 'workspace',
        priorGeneration: 0,
        reason: 'second stop from stale view',
        stopAuthority: 'user-phone',
      },
      {affectedIds: ['run-2'], confirmedPeers: ['dev-win'], outstandingPeers: []},
    )
    assert.equal(stop2.ok, true)
    if (!stop2.ok) return
    assert.equal(stop2.generation, 2)

    // Redelivering stop-req-1 returns original generation=1 (deduplicated BEFORE reading priorGeneration).
    const stop1Retry = owner.emergencyStop(
      {
        requestId: 'stop-req-1',
        workspaceId: 'ws-alpha',
        expectedEpoch: 7,
        method: 'workspace.stop',
        scope: 'workspace',
        priorGeneration: 0,
        reason: 'user pressed stop all',
        stopAuthority: 'user-desktop',
      },
      {affectedIds: [], confirmedPeers: [], outstandingPeers: []},
    )
    assert.equal(stop1Retry.ok, true)
    if (!stop1Retry.ok) return
    assert.equal(stop1Retry.deduplicated, true)
    assert.equal(stop1Retry.generation, 1)

    // Advance epoch; stale epoch cannot mutate new owner.
    owner.advanceEpoch(8, 'owner-k2')
    const staleStop = owner.emergencyStop(
      {
        requestId: 'stop-req-stale',
        workspaceId: 'ws-alpha',
        expectedEpoch: 7,
        method: 'workspace.stop',
        scope: 'workspace',
        priorGeneration: 2,
        reason: 'old owner stop',
        stopAuthority: 'old-controller',
      },
      {affectedIds: [], confirmedPeers: [], outstandingPeers: []},
    )
    assert.equal(staleStop.ok, false)
    if (!staleStop.ok) assert.equal(staleStop.error.code, 'STALE')

    // Tombstone floor & event observation survive close + reopen.
    owner.recordTombstone('fact-secret-1', 4, 'personal_memory', 'user erased')
    const obs = owner.observeEvents({afterSequence: 0, pageLimit: 50})
    assert.equal(obs.gapDetected, false)
    assert.equal(obs.events.length, 3)
    owner.close()

    const reopened = openV4OwnerExtension({
      directory: dir,
      workspaceId: 'ws-alpha',
      ownerKey: 'owner-k2',
      profile: 'prof-1',
      wallClock: () => now,
    })
    try {
      assert.equal(reopened.state().epoch, 8)
      assert.equal(reopened.state().stopGeneration, 2)
      assert.equal(reopened.tombstoneFloor('fact-secret-1'), 4)
    } finally {
      reopened.close()
    }
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
