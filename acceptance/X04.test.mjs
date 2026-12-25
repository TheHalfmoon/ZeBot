import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {createGroupRoomAndCouncil} from '../packages/teams/council.ts'

test('V4-X04, V4-J23: 4-route sealed Council enforces deterministic arithmetic override (17+25=42 vs unanimous memo 45)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x04-'))
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x04', ownerKey: 'ok1', profile: 'p-x04'})
  try {
    const engine = createGroupRoomAndCouncil(owner)
    let independentPeerBytesSeen = 0
    let callCount = 0

    // Extended adversarial 2-round preset: 3 voters + 1 chair -> n*(1+r)+1 = 3*(1+1)+1 = 7 calls!
    const result = await engine.runCouncil({
      roomId: 'room-finance-council',
      preset: 'extended',
      challengeRounds: 1,
      taskPrompt: 'Invoice lines: 17, 25 units. A memo claims 45 units. Review the contradiction.',
      arithmeticCheck: {terms: [17, 25], unit: 'units', memoClaim: 45},
      seats: [
        {agentId: 'seat-local', role: 'voter', required: true, route: {provider: 'ollama', accountGrantId: 'g-local', baseModelFamily: 'qwen2.5:7b', locality: 'loopback-isolated-11435'}},
        {agentId: 'seat-oai-1', role: 'voter', required: true, route: {provider: 'openai', accountGrantId: 'g-oai-personal', baseModelFamily: 'gpt-5-mini', locality: 'remote-vendor'}},
        {agentId: 'seat-oai-2', role: 'voter', required: false, route: {provider: 'openai', accountGrantId: 'g-oai-work', baseModelFamily: 'gpt-5-mini', locality: 'remote-vendor'}},
        {agentId: 'seat-chair', role: 'chair', required: true, route: {provider: 'anthropic', accountGrantId: 'g-anth', baseModelFamily: 'claude-3-7', locality: 'remote-vendor'}},
      ],
      invokeSeat: async ({phase, seat, peerProposals}) => {
        callCount++
        if (phase === 'independent') {
          independentPeerBytesSeen += JSON.stringify(peerProposals).length - 2 // '[]' is 2 bytes
          // Negative control (V4-J23): ALL voters unanimously endorse the WRONG memo value 45!
          return {stance: 'endorse_memo', claimedTotal: 45, reasoning: `${seat.agentId} agrees with memo 45`}
        }
        if (phase === 'challenge') {
          return {stance: 'endorse_memo', claimedTotal: 45, reasoning: `${seat.agentId} still endorses 45`}
        }
        return {stance: 'synthesize', claimedTotal: 45, reasoning: 'Chair summarizes unanimous model endorsement of 45'}
      },
    })

    // 1. Sealed first pass saw zero peer proposal bytes.
    assert.equal(independentPeerBytesSeen, 0)
    // 2. Extended preset call count equals exact n*(1+r)+1 = 7.
    assert.equal(callCount, 7)
    // 3. Same-underlying-model correlation warning emitted for seat-oai-1 & seat-oai-2.
    assert.equal(result.correlationWarnings.length, 1)
    // 4. Deterministic verifier overrides unanimous model consensus (45 -> 42 VERIFICATION_FAILED).
    assert.equal(result.verification.status, 'VERIFICATION_FAILED')
    assert.equal(result.verification.expectedTotal, 42)
    assert.equal(result.verification.observedModelConsensus, 45)
    assert.equal(result.verifiedAnswer, 42)
    // 5. Council vote NEVER executes external actions automatically.
    assert.equal(result.executedExternalActions, 0)
    assert.equal(result.state, 'human_review')
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})

test('V4-J04, V4-J09, V4-J10, V4-NB07: @mention routing, private side work, mid-run amendment keep[], and specialist survival', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x04-room-'))
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x04-r', ownerKey: 'ok1', profile: 'p-x04-r'})
  try {
    const engine = createGroupRoomAndCouncil(owner)
    const room = engine.createRoom({
      roomId: 'room-trip',
      members: [
        {agentId: 'agent-travel', displayName: 'Travel Analyst'},
        {agentId: 'agent-finance', displayName: 'Finance Analyst'},
        {agentId: 'agent-build', displayName: 'Build Specialist'},
      ],
    })

    // @mention wakes ONLY the mentioned stable agentId, not unmentioned seats.
    const post = engine.postMessage({
      roomId: room.roomId,
      senderId: 'user-1',
      text: '@agent-travel check flights for Sunday',
      mentionedAgentIds: ['agent-travel'],
      visibility: 'shared',
    })
    assert.deepEqual(post.wokenAgentIds, ['agent-travel'])

    // Private side assignment stays invisible to shared room & chair.
    engine.postMessage({
      roomId: room.roomId,
      senderId: 'user-1',
      text: 'Private personal medical stopover note',
      mentionedAgentIds: ['agent-travel'],
      visibility: 'private-side',
    })
    const sharedView = engine.visibleMessages(room.roomId, 'agent-finance')
    assert.equal(sharedView.some((m) => m.text.includes('medical stopover')), false)

    // Mid-run amendment (V4-J09 / V4-J10): "Move meeting to Sunday, keep Friday hotel" locks exception and rejects stale rev reply!
    const amend = engine.amendRun({
      roomId: room.roomId,
      parentRevision: 1,
      patch: [{field: 'meeting_day', value: 'Sunday'}],
      keep: ['exc-friday-hotel'],
      lockedExceptions: {'exc-friday-hotel': 'Keep Friday hotel reservation'},
    })
    assert.equal(amend.ok, true)
    assert.equal(amend.newRevision, 2)
    assert.deepEqual(amend.preservedExceptions, ['exc-friday-hotel'])
    const staleChair = engine.acceptLateReply({roomId: room.roomId, taggedRevision: 1, currentRevision: 2, text: 'Old rev 1 chair reply'})
    assert.equal(staleChair.accepted, false)

    // V4-J04 & V4-NB07: Parallel specialist deliverables survive Build disconnect; retired seat replacement inherits zero history.
    const deliverables = engine.collectParallelSpecialists([
      {agentId: 'agent-travel', status: 'completed', artifactRef: 'art-itinerary-v1'},
      {agentId: 'agent-finance', status: 'completed', artifactRef: 'art-budget-v1'},
      {agentId: 'agent-build', status: 'disconnected', artifactRef: null},
    ])
    assert.deepEqual(deliverables.retainedArtifacts, ['art-itinerary-v1', 'art-budget-v1'])
    assert.deepEqual(deliverables.disconnectedAgents, ['agent-build'])

    // Retire agent-finance and add a new agent with the exact same display name: zero inherited history!
    engine.retireSeat(room.roomId, 'agent-finance')
    const newcomer = engine.addSeat(room.roomId, {agentId: 'agent-finance-v2', displayName: 'Finance Analyst'})
    assert.equal(newcomer.inheritedHistoryCount, 0)
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
