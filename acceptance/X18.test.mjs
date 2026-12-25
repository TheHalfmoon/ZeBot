import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createConnectorOperationsRegistry,
  validatePortableConnectorPack,
} from '../packages/catalog/index.ts'

test('V4-X18 normalizes versioned operations, tracks 6-tier evidence, and rejects discovery totals as qualified support', () => {
  const reg = createConnectorOperationsRegistry()
  reg.register({
    serviceNamespace: 'gmail',
    operationType: 'messages.list',
    vendorId: 'google',
    schemaVersion: '1.0.0',
    platform: 'windows',
    evidenceStage: 'discovery',
  })
  reg.register({
    serviceNamespace: 'gmail',
    operationType: 'messages.get',
    vendorId: 'google',
    schemaVersion: '1.0.0',
    platform: 'windows',
    evidenceStage: 'fixture-tested',
  })
  reg.register({
    serviceNamespace: 'outlook',
    operationType: 'mail.read',
    vendorId: 'microsoft',
    schemaVersion: '1.2.0',
    platform: 'windows',
    evidenceStage: 'sandbox-qualified',
  })

  const report = reg.platformCoverage('windows')
  assert.equal(report.discoveredTotal, 3)
  assert.equal(report.qualifiedNumerator, 1)
  assert.equal(report.denominator, 3)

  // Negative control: asserting discovery total as qualified support is rejected.
  assert.throws(
    () => reg.assertQualifiedClaim('windows', 3),
    /discovery total cannot be claimed as qualified support/i,
  )

  // Unknown or discovery-only operation stays unavailable for dispatch.
  assert.equal(reg.isOperationDispatchable('gmail', 'messages.list', 'google', '1.0.0'), false)
  assert.equal(reg.isOperationDispatchable('outlook', 'mail.read', 'microsoft', '1.2.0'), true)

  // Portable connector pack validation rejects auto-enabled permissions or missing digest.
  const validPack = validatePortableConnectorPack({
    packId: 'pack-outlook-v1',
    schemaVersion: '1.2.0',
    sha256: 'a'.repeat(64),
    declaredScopes: ['mail.read'],
    autoEnablePermissions: false,
  })
  assert.equal(validPack.ok, true)

  const badPack = validatePortableConnectorPack({
    packId: 'pack-evil',
    schemaVersion: '1.0.0',
    sha256: 'b'.repeat(64),
    declaredScopes: ['mail.send'],
    autoEnablePermissions: true,
  })
  assert.equal(badPack.ok, false)
})
