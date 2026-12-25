// X09 — Multi-Device Assignment Board, Scheduling, Supervision & Monotonic Stop (XDevices).
// COPY-FIRST: Adapts Addat F28/F29/F30 (Registry, LeaseWindow, BoundHost) and
// Golam GL13 (resolve_desktop_reconciliation). Uses single-use W19 assignment
// proofs distinct from enrollment proofs and enforces all 8 device journeys DA–DH.
import {createHash, randomBytes, randomUUID} from 'node:crypto'
import type {V4OwnerExtension} from '../../apps/owner/v4.ts'
import {V4_BOUNDS, isStableV4Id} from '../contracts/v4.ts'

export type DevicePlatform = 'windows' | 'macos' | 'linux' | 'android' | 'ios'

export interface EnrolledBoardDevice {
  deviceId: string
  label: string
  platform: DevicePlatform
  capabilities: string[]
  awake: boolean
  reachable: boolean
  status: 'active' | 'revoked'
  grantGeneration: number
  enrollmentProof: string
  inheritedGrants: string[]
}

export interface DagNode {
  nodeId: string
  targetDeviceId: string
  requiredCaps: string[]
  dependsOn: string[]
  exclusiveSeat?: string
}

export interface AssignmentOffer {
  offerId: string
  taskId: string
  operationId: string
  targetDeviceId: string
  leaseRef: string
  epoch: number
  grantGeneration: number
  deadline: number
  assignmentProof: string
  status: 'offered' | 'waiting_host_asleep' | 'accepted' | 'outcome_unknown' | 'completed' | 'revoked' | 'expired'
  acceptRequestId?: string
  receiptId?: string
}

export function createDeviceAssignmentBoard(owner: V4OwnerExtension, options?: {now?: () => number}) {
  const clock = options?.now ?? (() => Date.now())
  const devices = new Map<string, EnrolledBoardDevice>()
  const offers = new Map<string, AssignmentOffer>()
  const consumedProofs = new Set<string>()
  const finalApprovals = new Map<string, {approvalId: string; taskId: string; draftDigest: string; status: 'awaiting_human_approval' | 'committed' | 'invalidated'}>()

  function sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex')
  }

  function enrollDevice(input: {
    deviceId: string
    label: string
    platform: DevicePlatform
    capabilities: string[]
    awake: boolean
  }): EnrolledBoardDevice {
    if (!isStableV4Id(input.deviceId)) throw Error('deviceId must be a stable ASCII ID')
    // Platform capability filtering (PLATFORM-CAPABILITIES.csv): iOS has no background desktop automation.
    const filteredCaps = input.capabilities.filter((cap) => {
      if (input.platform === 'ios' && cap === 'overnight_host') return false
      return true
    })
    const record: EnrolledBoardDevice = {
      deviceId: input.deviceId,
      label: input.label.trim(),
      platform: input.platform,
      capabilities: filteredCaps,
      awake: input.awake,
      reachable: true,
      status: 'active',
      grantGeneration: 1,
      enrollmentProof: `enroll-${randomBytes(16).toString('hex')}`,
      // Re-using an old nickname NEVER inherits prior grants or history.
      inheritedGrants: [],
    }
    devices.set(record.deviceId, record)
    return {...record, capabilities: [...record.capabilities], inheritedGrants: []}
  }

  function setDeviceAvailability(deviceId: string, awake: boolean): void {
    const dev = devices.get(deviceId)
    if (!dev) throw Error('unknown deviceId')
    dev.awake = awake
  }

  function setDeviceReachable(deviceId: string, reachable: boolean): void {
    const dev = devices.get(deviceId)
    if (!dev) throw Error('unknown deviceId')
    dev.reachable = reachable
  }

  function revokeDevice(deviceId: string, reason: string): EnrolledBoardDevice {
    const dev = devices.get(deviceId)
    if (!dev) throw Error('unknown deviceId')
    dev.status = 'revoked'
    dev.grantGeneration += 1
    for (const offer of offers.values()) {
      if (offer.targetDeviceId === deviceId && (offer.status === 'offered' || offer.status === 'waiting_host_asleep')) {
        offer.status = 'revoked'
      }
    }
    owner.recordTombstone(`device:${deviceId}`, dev.grantGeneration, 'device', reason)
    return {...dev, capabilities: [...dev.capabilities], inheritedGrants: []}
  }

  function planAssignment(input: {assignmentId: string; nodes: DagNode[]}): {ok: true; order: string[]} | {ok: false; reason: string} {
    if (input.nodes.length === 0 || input.nodes.length > V4_BOUNDS.maxAssignmentNodes) {
      return {ok: false, reason: `node count must be 1..${V4_BOUNDS.maxAssignmentNodes}`}
    }
    const byId = new Map<string, DagNode>()
    for (const node of input.nodes) {
      if (byId.has(node.nodeId)) return {ok: false, reason: `duplicate nodeId ${node.nodeId}`}
      const dev = devices.get(node.targetDeviceId)
      if (!dev || dev.status !== 'active') return {ok: false, reason: `target device ${node.targetDeviceId} unavailable`}
      if (!node.requiredCaps.every((cap) => dev.capabilities.includes(cap))) {
        return {ok: false, reason: `target device ${node.targetDeviceId} lacks required capabilities`}
      }
      byId.set(node.nodeId, node)
    }

    // Kahn's topological sort to detect cycles before reservation.
    const inDegree = new Map<string, number>()
    const dependents = new Map<string, string[]>()
    for (const node of input.nodes) {
      inDegree.set(node.nodeId, node.dependsOn.length)
      for (const dep of node.dependsOn) {
        if (!byId.has(dep)) return {ok: false, reason: `missing dependency ${dep}`}
        const list = dependents.get(dep) ?? []
        list.push(node.nodeId)
        dependents.set(dep, list)
      }
    }
    const queue = [...inDegree.entries()].filter(([, deg]) => deg === 0).map(([id]) => id)
    const order: string[] = []
    while (queue.length > 0) {
      const id = queue.shift()!
      order.push(id)
      for (const next of dependents.get(id) ?? []) {
        const deg = (inDegree.get(next) ?? 0) - 1
        inDegree.set(next, deg)
        if (deg === 0) queue.push(next)
      }
    }
    if (order.length !== input.nodes.length) {
      return {ok: false, reason: 'dependency cycle detected'}
    }
    return {ok: true, order}
  }

  function offerAssignment(input: {
    taskId: string
    operationId: string
    targetDeviceId: string
    requiredCaps: string[]
    deadline: number
  }): ({ok: true} & AssignmentOffer) | {ok: false; code: string; reason: string} {
    const dev = devices.get(input.targetDeviceId)
    if (!dev || dev.status !== 'active') {
      return {ok: false, code: 'DENIED', reason: 'target device missing or revoked'}
    }
    if (!input.requiredCaps.every((cap) => dev.capabilities.includes(cap))) {
      return {ok: false, code: 'UNSUPPORTED', reason: 'target device lacks required capability'}
    }
    const now = clock()
    if (now >= input.deadline) {
      return {ok: false, code: 'EXPIRED', reason: 'deadline already passed'}
    }
    const state = owner.state()
    const offerId = `offer-${randomUUID().slice(0, 12)}`
    const leaseRef = `lease-${randomUUID().slice(0, 10)}`
    // Single-use W19 assignment proof strictly distinct from enrollmentProof.
    const assignmentProof = `assign-${sha256(`${offerId}:${input.operationId}:${dev.deviceId}:${state.epoch}:${dev.grantGeneration}:${input.deadline}:${randomBytes(8).toString('hex')}`).slice(0, 32)}`
    const status: AssignmentOffer['status'] = dev.awake ? 'offered' : 'waiting_host_asleep'
    const offer: AssignmentOffer = {
      offerId,
      taskId: input.taskId,
      operationId: input.operationId,
      targetDeviceId: dev.deviceId,
      leaseRef,
      epoch: state.epoch,
      grantGeneration: dev.grantGeneration,
      deadline: input.deadline,
      assignmentProof,
      status,
    }
    offers.set(offerId, offer)
    return {ok: true, ...offer}
  }

  function acceptOffer(input: {
    offerId: string
    assignmentProof: string
    requestId: string
  }): {ok: true; offerId: string; receiptId: string; leaseRef: string} | {ok: false; code: string; reason: string} {
    const offer = offers.get(input.offerId)
    if (!offer) return {ok: false, code: 'DENIED', reason: 'unknown offer'}
    // Idempotent retry on identical requestId returns previous acceptance receipt.
    if (offer.status === 'accepted' && offer.acceptRequestId === input.requestId && offer.receiptId) {
      return {ok: true, offerId: offer.offerId, receiptId: offer.receiptId, leaseRef: offer.leaseRef}
    }
    if (offer.assignmentProof !== input.assignmentProof) {
      return {ok: false, code: 'DENIED', reason: 'invalid assignment proof'}
    }
    if (consumedProofs.has(input.assignmentProof)) {
      return {ok: false, code: 'DENIED', reason: 'single-use assignment proof already consumed'}
    }
    const dev = devices.get(offer.targetDeviceId)
    if (!dev || dev.status !== 'active' || dev.grantGeneration !== offer.grantGeneration) {
      return {ok: false, code: 'DENIED', reason: 'device grant revoked or rotated'}
    }
    if (offer.epoch !== owner.state().epoch) {
      return {ok: false, code: 'STALE', reason: 'owner epoch changed'}
    }
    const now = clock()
    if (now >= offer.deadline) {
      offer.status = 'expired'
      return {ok: false, code: 'EXPIRED', reason: 'assignment deadline expired before accept'}
    }
    if (!dev.awake) {
      return {ok: false, code: 'UNAVAILABLE', reason: 'host is still asleep'}
    }
    consumedProofs.add(input.assignmentProof)
    offer.status = 'accepted'
    offer.acceptRequestId = input.requestId
    offer.receiptId = `rcpt-${randomUUID().slice(0, 12)}`
    return {ok: true, offerId: offer.offerId, receiptId: offer.receiptId, leaseRef: offer.leaseRef}
  }

  function markOutcomeUnknown(offerId: string): void {
    const offer = offers.get(offerId)
    if (!offer) throw Error('unknown offerId')
    offer.status = 'outcome_unknown'
  }

  function reassignOffer(offerId: string, nextDeviceId: string): {ok: true; nextOffer: AssignmentOffer} | {ok: false; reason: string} {
    const offer = offers.get(offerId)
    if (!offer) return {ok: false, reason: 'unknown offer'}
    // Negative control (V4-X09 / V4-DC): never duplicate an ambiguous/unknown external effect onto another host!
    if (offer.status === 'outcome_unknown') {
      return {ok: false, reason: 'cannot reassign while prior effect outcome is unknown; reconcile first'}
    }
    offer.status = 'revoked'
    const replacement = offerAssignment({
      taskId: offer.taskId,
      operationId: `${offer.operationId}-r2`,
      targetDeviceId: nextDeviceId,
      requiredCaps: [],
      deadline: offer.deadline,
    })
    if (!replacement.ok) return {ok: false, reason: replacement.reason}
    return {ok: true, nextOffer: replacement}
  }

  function stopAll(input: {requestId: string; reason: string; stopAuthority: string}) {
    const state = owner.state()
    const confirmedPeers: string[] = []
    const outstandingPeers: string[] = []
    const affectedIds: string[] = []
    for (const dev of devices.values()) {
      if (dev.status !== 'active') continue
      if (dev.reachable) confirmedPeers.push(dev.deviceId)
      else outstandingPeers.push(dev.deviceId)
    }
    for (const offer of offers.values()) {
      if (offer.status === 'offered' || offer.status === 'waiting_host_asleep' || offer.status === 'accepted') {
        affectedIds.push(offer.offerId)
        offer.status = 'revoked'
      }
    }
    return owner.emergencyStop(
      {
        requestId: input.requestId,
        workspaceId: owner.workspaceId,
        expectedEpoch: state.epoch,
        method: 'workspace.stop',
        scope: 'all_devices',
        priorGeneration: state.stopGeneration,
        reason: input.reason,
        stopAuthority: input.stopAuthority,
      },
      {affectedIds, confirmedPeers, outstandingPeers},
    )
  }

  function prepareFinalAction(input: {taskId: string; draftDigest: string; actionGrantPresent: boolean}) {
    const approvalId = `appr-${randomUUID().slice(0, 12)}`
    const record = {
      approvalId,
      taskId: input.taskId,
      draftDigest: input.draftDigest,
      status: 'awaiting_human_approval' as const,
    }
    finalApprovals.set(approvalId, record)
    return {...record}
  }

  function confirmFinalAction(input: {approvalId: string; currentDraftDigest: string}): {ok: boolean; reason?: string} {
    const rec = finalApprovals.get(input.approvalId)
    if (!rec) return {ok: false, reason: 'unknown_approval'}
    if (rec.draftDigest !== input.currentDraftDigest) {
      rec.status = 'invalidated'
      return {ok: false, reason: 'draft_changed_after_review'}
    }
    rec.status = 'committed'
    return {ok: true}
  }

  return {
    enrollDevice,
    setDeviceAvailability,
    setDeviceReachable,
    revokeDevice,
    planAssignment,
    offerAssignment,
    acceptOffer,
    markOutcomeUnknown,
    reassignOffer,
    stopAll,
    prepareFinalAction,
    confirmFinalAction,
  }
}
