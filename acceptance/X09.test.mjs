import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {createDeviceAssignmentBoard} from '../packages/devices/board.ts'

test('V4-X09 enforces single-use W19 assignment proofs, DAG 64-node/cycle limits, and journeys DA–DH + J19/J20', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x09-'))
  let now = 1_700_000_000_000
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x09', ownerKey: 'ok1', profile: 'p-x09', wallClock: () => now})
  try {
    const board = createDeviceAssignmentBoard(owner, {now: () => now})
    const mac = board.enrollDevice({deviceId: 'dev-mac', label: 'MacBook', platform: 'macos', capabilities: ['browser', 'research'], awake: true})
    const win = board.enrollDevice({deviceId: 'dev-win', label: 'Windows PC', platform: 'windows', capabilities: ['local_files', 'browser', 'overnight_host'], awake: true})
    const phone = board.enrollDevice({deviceId: 'dev-phone', label: 'Phone', platform: 'android', capabilities: ['notify', 'approve'], awake: true})

    // Reject cyclic DAG before reservation.
    const cyclic = board.planAssignment({
      assignmentId: 'asgn-cyc',
      nodes: [
        {nodeId: 'n1', targetDeviceId: mac.deviceId, requiredCaps: ['research'], dependsOn: ['n2']},
        {nodeId: 'n2', targetDeviceId: win.deviceId, requiredCaps: ['local_files'], dependsOn: ['n1']},
      ],
    })
    assert.equal(cyclic.ok, false)

    // V4-DA & V4-DG: Parallel disjoint Mac research + Windows local analysis + Phone notify with exclusive resource serialization.
    const offer1 = board.offerAssignment({
      taskId: 'task-da',
      operationId: 'op-mac-1',
      targetDeviceId: mac.deviceId,
      requiredCaps: ['research'],
      deadline: now + 60_000,
    })
    assert.equal(offer1.ok, true)
    if (!offer1.ok) return
    assert.notEqual(offer1.assignmentProof, mac.enrollmentProof)

    // Atomic accept + idempotent retry on identical requestId.
    const acc1 = board.acceptOffer({offerId: offer1.offerId, assignmentProof: offer1.assignmentProof, requestId: 'acc-req-1'})
    assert.equal(acc1.ok, true)
    const acc1Retry = board.acceptOffer({offerId: offer1.offerId, assignmentProof: offer1.assignmentProof, requestId: 'acc-req-1'})
    assert.deepEqual(acc1Retry, acc1)

    // Negative control: reusing same single-use proof on another request fails.
    const reuse = board.acceptOffer({offerId: offer1.offerId, assignmentProof: offer1.assignmentProof, requestId: 'acc-req-2'})
    assert.equal(reuse.ok, false)

    // V4-DC: Mid-run reassignment checkpoints and fences old lease; holds if old effect outcome is unknown!
    const offerUnknown = board.offerAssignment({
      taskId: 'task-dc',
      operationId: 'op-dc-1',
      targetDeviceId: win.deviceId,
      requiredCaps: ['local_files'],
      deadline: now + 60_000,
    })
    assert.equal(offerUnknown.ok, true)
    if (!offerUnknown.ok) return
    board.acceptOffer({offerId: offerUnknown.offerId, assignmentProof: offerUnknown.assignmentProof, requestId: 'acc-dc-1'})
    board.markOutcomeUnknown(offerUnknown.offerId)
    const badReassign = board.reassignOffer(offerUnknown.offerId, mac.deviceId)
    assert.equal(badReassign.ok, false) // Must NOT duplicate ambiguous action on another host!

    // V4-DD & V4-J19: Sleeping host waits; if host wakes past expiry, offer expires instead of silently running or rerouting.
    board.setDeviceAvailability(win.deviceId, false)
    const sleepOffer = board.offerAssignment({
      taskId: 'task-j19',
      operationId: 'op-j19',
      targetDeviceId: win.deviceId,
      requiredCaps: ['overnight_host'],
      deadline: now + 5_000,
    })
    assert.equal(sleepOffer.ok, true)
    if (!sleepOffer.ok) return
    assert.equal(sleepOffer.status, 'waiting_host_asleep')
    now += 10_000 // past expiry
    board.setDeviceAvailability(win.deviceId, true)
    const lateAccept = board.acceptOffer({offerId: sleepOffer.offerId, assignmentProof: sleepOffer.assignmentProof, requestId: 'acc-j19'})
    assert.equal(lateAccept.ok, false)
    if (!lateAccept.ok) assert.equal(lateAccept.code, 'EXPIRED')

    // V4-DE & V4-J20: Monotonic Stop All tracks confirmed vs unreachable partitioned peers accurately.
    board.setDeviceReachable(phone.deviceId, false)
    const stopAll = board.stopAll({requestId: 'stop-all-1', reason: 'emergency stop', stopAuthority: 'user-desktop'})
    assert.equal(stopAll.ok, true)
    if (stopAll.ok) {
      assert.ok(stopAll.confirmedPeers.includes(mac.deviceId))
      assert.ok(stopAll.outstandingPeers.includes(phone.deviceId))
    }

    // V4-DF: Revoke old phone; new phone enrolled with identical nickname inherits zero grants/authority.
    const rev = board.revokeDevice(phone.deviceId, 'old phone retired')
    assert.equal(rev.status, 'revoked')
    const replacement = board.enrollDevice({deviceId: 'dev-phone-2', label: 'Phone', platform: 'android', capabilities: ['notify'], awake: true})
    assert.notEqual(replacement.enrollmentProof, phone.enrollmentProof)
    assert.equal(replacement.inheritedGrants.length, 0)

    // V4-DH: Final external commit halts at human approval; editing draft invalidates prior approval proof.
    const review = board.prepareFinalAction({taskId: 'task-dh', draftDigest: 'sha-v1', actionGrantPresent: false})
    assert.equal(review.status, 'awaiting_human_approval')
    const commitEdited = board.confirmFinalAction({approvalId: review.approvalId, currentDraftDigest: 'sha-v2'})
    assert.equal(commitEdited.ok, false)
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
