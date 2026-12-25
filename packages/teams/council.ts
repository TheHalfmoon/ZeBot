// X04 — Genuine Group Discussions & Adversarial Multi-Provider Council.
// COPY-FIRST: Adapts Bostan F12/F13 team roles/fault matrix and Telecrew F25
// checkpoint semantics. Enforces sealed independent first pass, audience-filtered
// cross-examination, same-model correlation warnings, deterministic arithmetic
// verification overriding unanimous wrong model consensus (V4-J23), locked
// amendment exceptions (V4-J09/J10), and zero automatic external execution.
import {randomUUID} from 'node:crypto'
import type {V4OwnerExtension} from '../../apps/owner/v4.ts'

export interface RoomMember {
  agentId: string
  displayName: string
  active: boolean
  joinedAtSeq: number
}

export interface RoomMessage {
  seq: number
  roomId: string
  senderId: string
  text: string
  mentionedAgentIds: string[]
  wokenAgentIds: string[]
  visibility: 'shared' | 'private-side'
}

export interface CouncilSeat {
  agentId: string
  role: 'voter' | 'chair'
  required: boolean
  route: {
    provider: string
    accountGrantId: string
    baseModelFamily: string
    locality: string
  }
}

export interface CouncilSeatReply {
  stance: string
  claimedTotal?: number
  reasoning: string
}

export interface CouncilRunInput {
  roomId: string
  preset: 'compatibility' | 'extended'
  challengeRounds: number
  taskPrompt: string
  arithmeticCheck?: {terms: number[]; unit: string; memoClaim?: number}
  seats: CouncilSeat[]
  invokeSeat: (ctx: {
    phase: 'independent' | 'challenge' | 'chair'
    round: number
    seat: CouncilSeat
    peerProposals: Array<{agentId: string; stance: string; claimedTotal?: number; reasoning: string}>
  }) => Promise<CouncilSeatReply>
}

export function createGroupRoomAndCouncil(_owner: V4OwnerExtension) {
  const rooms = new Map<string, {roomId: string; members: Map<string, RoomMember>; messages: RoomMessage[]; revision: number}>()

  function createRoom(input: {roomId: string; members: Array<{agentId: string; displayName: string}>}) {
    const members = new Map<string, RoomMember>()
    for (const m of input.members) {
      members.set(m.agentId, {agentId: m.agentId, displayName: m.displayName, active: true, joinedAtSeq: 0})
    }
    const room = {roomId: input.roomId, members, messages: [] as RoomMessage[], revision: 1}
    rooms.set(input.roomId, room)
    return {roomId: room.roomId, revision: room.revision}
  }

  function postMessage(input: {
    roomId: string
    senderId: string
    text: string
    mentionedAgentIds: string[]
    visibility: 'shared' | 'private-side'
  }): RoomMessage {
    const room = rooms.get(input.roomId)
    if (!room) throw Error('unknown roomId')
    // Wake ONLY explicitly mentioned active stable agentIds; never wake-all on ordinary messages.
    const wokenAgentIds = input.mentionedAgentIds.filter((id) => room.members.get(id)?.active === true)
    const msg: RoomMessage = {
      seq: room.messages.length + 1,
      roomId: input.roomId,
      senderId: input.senderId,
      text: input.text,
      mentionedAgentIds: [...input.mentionedAgentIds],
      wokenAgentIds,
      visibility: input.visibility,
    }
    room.messages.push(msg)
    return structuredClone(msg)
  }

  function visibleMessages(roomId: string, viewerAgentId: string): RoomMessage[] {
    const room = rooms.get(roomId)
    if (!room) return []
    const member = room.members.get(viewerAgentId)
    if (!member || !member.active) return []
    return room.messages
      .filter((m) => {
        if (m.seq <= member.joinedAtSeq) return false
        if (m.visibility === 'shared') return true
        return m.senderId === viewerAgentId || m.mentionedAgentIds.includes(viewerAgentId)
      })
      .map((m) => structuredClone(m))
  }

  function retireSeat(roomId: string, agentId: string): void {
    const room = rooms.get(roomId)
    if (!room) throw Error('unknown roomId')
    const member = room.members.get(agentId)
    if (member) member.active = false
  }

  function addSeat(roomId: string, input: {agentId: string; displayName: string}) {
    const room = rooms.get(roomId)
    if (!room) throw Error('unknown roomId')
    const joinedAtSeq = room.messages.length
    // Newcomer even with a retired displayName starts at joinedAtSeq and inherits ZERO prior history or grants.
    room.members.set(input.agentId, {
      agentId: input.agentId,
      displayName: input.displayName,
      active: true,
      joinedAtSeq,
    })
    return {agentId: input.agentId, displayName: input.displayName, inheritedHistoryCount: 0}
  }

  function amendRun(input: {
    roomId: string
    parentRevision: number
    patch: Array<{field: string; value: string}>
    keep: string[]
    lockedExceptions: Record<string, string>
  }) {
    const room = rooms.get(input.roomId)
    if (!room) throw Error('unknown roomId')
    if (room.revision !== input.parentRevision) {
      return {ok: false as const, reason: 'stale_revision'}
    }
    const preservedExceptions = input.keep.filter((k) => k in input.lockedExceptions)
    room.revision += 1
    return {
      ok: true as const,
      newRevision: room.revision,
      appliedPatch: structuredClone(input.patch),
      preservedExceptions,
      invalidatedPriorVotes: true,
    }
  }

  function acceptLateReply(input: {roomId: string; taggedRevision: number; currentRevision: number; text: string}) {
    if (input.taggedRevision !== input.currentRevision) {
      return {accepted: false as const, reason: 'stale_revision_rejected'}
    }
    return {accepted: true as const}
  }

  function collectParallelSpecialists(
    jobs: ReadonlyArray<{agentId: string; status: 'completed' | 'disconnected' | 'failed'; artifactRef: string | null}>,
  ) {
    const retainedArtifacts: string[] = []
    const disconnectedAgents: string[] = []
    for (const job of jobs) {
      if (job.status === 'completed' && job.artifactRef) retainedArtifacts.push(job.artifactRef)
      if (job.status === 'disconnected') disconnectedAgents.push(job.agentId)
    }
    return {retainedArtifacts, disconnectedAgents}
  }

  async function runCouncil(input: CouncilRunInput) {
    const councilId = `council-${randomUUID().slice(0, 12)}`
    const voters = input.seats.filter((s) => s.role === 'voter')
    const chairs = input.seats.filter((s) => s.role === 'chair')
    if (voters.length < 2 || chairs.length !== 1) {
      throw Error('Council requires at least 2 voters and exactly 1 chair')
    }
    const chair = chairs[0]!

    // Detect same-underlying-model correlation across seats.
    const familyMap = new Map<string, string[]>()
    for (const seat of input.seats) {
      const list = familyMap.get(seat.route.baseModelFamily) ?? []
      list.push(seat.agentId)
      familyMap.set(seat.route.baseModelFamily, list)
    }
    const correlationWarnings: string[] = []
    for (const [family, seatIds] of familyMap.entries()) {
      if (seatIds.length > 1) {
        correlationWarnings.push(`Correlated underlying model family ${family} shared by: ${seatIds.join(', ')}`)
      }
    }

    // Phase 1: Sealed independent first pass (ZERO peer proposals visible!).
    const independentProposals: Array<{agentId: string; stance: string; claimedTotal?: number; reasoning: string}> = []
    for (const seat of voters) {
      const reply = await input.invokeSeat({phase: 'independent', round: 0, seat, peerProposals: []})
      independentProposals.push({agentId: seat.agentId, ...reply})
    }

    // Phase 2: Cross-examination challenge rounds.
    const rounds = input.preset === 'compatibility' ? 0 : Math.max(1, input.challengeRounds)
    const challengeHistory: Array<{round: number; agentId: string; stance: string; claimedTotal?: number; reasoning: string}> = []
    for (let r = 1; r <= rounds; r++) {
      for (const seat of voters) {
        const peerProposals = independentProposals.filter((p) => p.agentId !== seat.agentId)
        const reply = await input.invokeSeat({phase: 'challenge', round: r, seat, peerProposals})
        challengeHistory.push({round: r, agentId: seat.agentId, ...reply})
      }
    }

    // Phase 3: Deterministic verification BEFORE final chair acceptance (V4-J23).
    // Model consensus NEVER overrides independently verified arithmetic!
    const latestVoterClaims = (rounds > 0 ? challengeHistory.filter((c) => c.round === rounds) : independentProposals)
      .map((p) => p.claimedTotal)
      .filter((n): n is number => typeof n === 'number')

    let verification: {
      status: 'VERIFIED' | 'VERIFICATION_FAILED' | 'NOT_APPLICABLE'
      expectedTotal?: number
      observedModelConsensus?: number
      unit?: string
    } = {status: 'NOT_APPLICABLE'}

    let verifiedAnswer: number | null = null
    if (input.arithmeticCheck) {
      const expectedTotal = input.arithmeticCheck.terms.reduce((sum, n) => sum + n, 0)
      const unanimousClaim =
        latestVoterClaims.length > 0 && latestVoterClaims.every((v) => v === latestVoterClaims[0])
          ? latestVoterClaims[0]
          : undefined
      const anyMismatch =
        latestVoterClaims.some((v) => v !== expectedTotal) ||
        (input.arithmeticCheck.memoClaim !== undefined && input.arithmeticCheck.memoClaim !== expectedTotal)
      verification = {
        status: anyMismatch ? 'VERIFICATION_FAILED' : 'VERIFIED',
        expectedTotal,
        observedModelConsensus: unanimousClaim,
        unit: input.arithmeticCheck.unit,
      }
      verifiedAnswer = expectedTotal
    }

    // Phase 4: Chair synthesis (with deterministic verifier override attached).
    const chairReply = await input.invokeSeat({
      phase: 'chair',
      round: rounds + 1,
      seat: chair,
      peerProposals: independentProposals,
    })

    const dissentBoard = independentProposals.map((p) => ({
      agentId: p.agentId,
      stance: p.stance,
      claimedTotal: p.claimedTotal,
      reasoning: p.reasoning,
      overriddenByVerifier:
        verification.status === 'VERIFICATION_FAILED' &&
        p.claimedTotal !== undefined &&
        p.claimedTotal !== verification.expectedTotal,
    }))

    return {
      councilId,
      roomId: input.roomId,
      state: 'human_review' as const,
      preset: input.preset,
      correlationWarnings,
      independentProposals,
      challengeHistory,
      chairReply,
      verification,
      verifiedAnswer,
      dissentBoard,
      executedExternalActions: 0,
    }
  }

  return {
    createRoom,
    postMessage,
    visibleMessages,
    retireSeat,
    addSeat,
    amendRun,
    acceptLateReply,
    collectParallelSpecialists,
    runCouncil,
  }
}
