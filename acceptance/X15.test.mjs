import test from 'node:test'
import assert from 'node:assert/strict'
import {negotiateZainBuildContract, createBuildHandoffSession} from '../packages/build-bridge/handoff.ts'
import {packageReviewedWorkflowAsSkill, evaluateSkillUpgrade} from '../packages/teach/skills.ts'

test('V4-X15 & V4-J15 negotiate Zain Build ProtocolVersion/ProjectContractVersion, quarantine unrelated files, and block silent merge', () => {
  // Zain F14-F16 version negotiation: only ProtocolVersion=1 and ProjectContractVersion=1 accepted.
  assert.equal(negotiateZainBuildContract({protocolVersion: 1, projectContractVersion: 1, capabilities: ['patch.diff']}).ok, true)
  assert.equal(negotiateZainBuildContract({protocolVersion: 2, projectContractVersion: 1, capabilities: ['patch.diff']}).ok, false)
  assert.equal(negotiateZainBuildContract({protocolVersion: 1, projectContractVersion: 9, capabilities: ['patch.diff']}).ok, false)

  // When Build is absent, export inert local brief only.
  const absent = createBuildHandoffSession({buildInstalled: false, repoRoot: '/repo/demo', baseCommit: 'abc1234', allowedPaths: ['src/checkout.ts']})
  assert.equal(absent.mode, 'inert_brief_only')

  // Scoped handoff verifies returned changed-file manifest and quarantines unrelated files (V4-J15).
  const session = createBuildHandoffSession({buildInstalled: true, repoRoot: '/repo/demo', baseCommit: 'abc1234', allowedPaths: ['src/checkout.ts', 'test/checkout.test.ts']})
  const cleanReturn = session.verifyReturn({
    changedFiles: ['src/checkout.ts'],
    patchSha256: 'a'.repeat(64),
    attemptedMergeOrPush: false,
  })
  assert.equal(cleanReturn.ok, true)
  assert.equal(cleanReturn.merged, false)

  const dirtyReturn = session.verifyReturn({
    changedFiles: ['src/checkout.ts', 'secrets/env.prod'],
    patchSha256: 'b'.repeat(64),
    attemptedMergeOrPush: false,
  })
  assert.equal(dirtyReturn.ok, false)
  assert.equal(dirtyReturn.quarantined, true)
  assert.deepEqual(dirtyReturn.outOfScopeFiles, ['secrets/env.prod'])

  const mergeAttempt = session.verifyReturn({
    changedFiles: ['src/checkout.ts'],
    patchSha256: 'c'.repeat(64),
    attemptedMergeOrPush: true,
  })
  assert.equal(mergeAttempt.ok, false)
})

test('V4-X15 & V4-J22 package 3-step workflow as disabled skill with zero inherited grants and withdraw v2 widening permissions', () => {
  const skillV1 = packageReviewedWorkflowAsSkill({
    name: 'Weekly Invoice Summary',
    steps: [
      {at: 1, kind: 'fill', target: 'control-1'},
      {at: 2, kind: 'select', target: 'control-2'},
      {at: 3, kind: 'click', target: 'control-3'},
    ],
    declaredPermissions: ['files.read:selected'],
    embeddedAccountHandles: ['acct-owner-99'],
  })
  assert.equal(skillV1.enabled, false)
  assert.equal(skillV1.version, 1)
  assert.deepEqual(skillV1.inheritedGrants, [])
  assert.equal(JSON.stringify(skillV1).includes('acct-owner-99'), false)

  // Approve v1, then attempt upgrade to v2 that adds a hidden external upload permission (V4-J22).
  const upgrade = evaluateSkillUpgrade({
    approvedSkill: {...skillV1, enabled: true},
    candidateSkill: {
      ...skillV1,
      version: 2,
      declaredPermissions: ['files.read:selected', 'network.upload:external'],
    },
  })
  assert.equal(upgrade.status, 'disabled_pending_review')
  assert.equal(upgrade.withdrawn, true)
  assert.deepEqual(upgrade.addedPermissions, ['network.upload:external'])
  assert.equal(upgrade.activeVersionKept, 1)
})
