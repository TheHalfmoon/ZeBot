import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {auditAndroidCandidateLockProvenance} from '../tools/mobile/lock-provenance.ts'
import {createMobilePairingController} from '../packages/devices/mobile-pairing.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const candidateDir = join(root, 'docs/zebot/execution/desktop-01460/android-candidate')

test('W35 Android candidate lockfile and manifest provenance audit classifies all modules honestly', () => {
  const report = auditAndroidCandidateLockProvenance(candidateDir)
  assert.equal(report.lockedModuleCount, 380)
  assert.equal(report.checksumArtifactCount, 1558)
  assert.equal(report.inspectedManifestInputs, 140)
  // Debug overlay removal isolated strictly to app/debug and app/debugOptimized.
  assert.deepEqual(report.removedSystemAlertInputs.sort(), ['app/debug', 'app/debugOptimized'])
  // Never misrepresent local Gradle-generated checksums as upstream publisher release signatures.
  assert.equal(report.upstreamReleaseSignatureVerified, false)
  assert.equal(report.iosPodfileLockPresent, false)
  assert.equal(report.physicalHardwareQualified, false)
  assert.ok(report.publisherSummary['androidx'] > 0)
  assert.ok(report.publisherSummary['com.facebook.react'] > 0)
  assert.equal(report.unexpectedTelemetrySdks.length, 0)
})

test('W35 mobile pairing host routing (E03/E04) isolates rooms and suppresses revoked device notifications', () => {
  const pairing = createMobilePairingController({workspaceId: 'ws-mobile', hostKey: 'host-k1'})
  const key1 = pairing.botGroupRoomKey({hostId: 'host-1', groupId: 'grp-1', roomId: 'room-a'})
  const key2 = pairing.botGroupRoomKey({hostId: 'host-2', groupId: 'grp-1', roomId: 'room-a'})
  assert.notEqual(key1, key2)

  const dev = pairing.enrollDevice({deviceId: 'phone-1', label: 'My Phone', platform: 'android'})
  assert.equal(dev.status, 'active')
  const okNotice = pairing.dispatchNotification({
    deviceId: 'phone-1',
    grantGeneration: dev.grantGeneration,
    reason: 'task_ready',
    sensitiveBody: 'SECRET-SALARY-99000',
  })
  assert.equal(okNotice.delivered, true)
  // Lock screen notice never leaks sensitive body text.
  assert.equal(okNotice.lockScreenPayload.includes('SECRET-SALARY-99000'), false)

  // Revoke device: notifications and host routing are denied immediately.
  pairing.revokeDevice('phone-1', 'lost device')
  const blockedNotice = pairing.dispatchNotification({
    deviceId: 'phone-1',
    grantGeneration: dev.grantGeneration,
    reason: 'task_ready',
    sensitiveBody: 'SECRET-SALARY-99000',
  })
  assert.equal(blockedNotice.delivered, false)
  assert.equal(blockedNotice.refusal, 'revoked')
})
