import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {
  localPhone,
  invoiceSamples,
  createMobileWorkspaceModel,
} from '../apps/mobile/index.ts'

function memorySqliteStorage() {
  const db = new DatabaseSync(':memory:')
  return {
    execSync(sql) { db.exec(sql) },
    runSync(sql, ...values) {
      const r = db.prepare(sql).run(...values)
      return {changes: Number(r.changes)}
    },
    getFirstSync(sql, ...values) {
      return db.prepare(sql).get(...values)
    },
    close() { db.close() },
  }
}

test('V4-X10 & V4-J24: unpaired phone in airplane mode calculates SAR 95, survives restart, and blocks unpaired shared commits', () => {
  const storage = memorySqliteStorage()
  try {
    // Standalone phone session in airplane mode calculates sample invoice SAR 95.00.
    const phone1 = localPhone(storage, 'phone-v4')
    phone1.apply({kind: 'language', language: 'ar'})
    phone1.apply({kind: 'draft', text: invoiceSamples[0].text})
    phone1.apply({kind: 'attach', language: 'ar', date: '2026-12-25'})
    const attachedId = phone1.state().ze.invoice.id
    phone1.apply({kind: 'calculate', id: attachedId})
    assert.equal(phone1.state().ze.invoice.report.total, 9500)

    // Process death & restart: reopen from same SQLite storage with language, role, and SAR 95 intact.
    const phone2 = localPhone(storage, 'phone-v4')
    assert.equal(phone2.state().language, 'ar')
    assert.equal(phone2.state().role, 'ze')
    assert.equal(phone2.state().ze.invoice.state, 'verified')
    assert.equal(phone2.state().ze.invoice.report.total, 9500)

    // Independent V4 mobile workspace & model client (PocketPal P01-P06 derived).
    const mobile = createMobileWorkspaceModel({
      workspaceMode: 'on_this_phone',
      pairedWorkspaceId: null,
      availableRamMb: 4096,
      airplaneMode: true,
    })
    assert.equal(mobile.navigationTabs().join(','), 'Chat,Agents,Tasks,Inbox,More')

    // Register local model & verify low-memory protection + missing model visibility (no silent cloud upload).
    mobile.registerLocalModel({
      modelId: 'qwen2.5-3b-q4',
      sizeMb: 2100,
      requiredRamMb: 3000,
      license: 'Apache-2.0',
      sha256: 'd'.repeat(64),
      installed: false,
    })
    const runMissing = mobile.quoteLocalRun({agentId: 'ze', modelId: 'qwen2.5-3b-q4'})
    assert.equal(runMissing.ok, false)
    assert.equal(runMissing.reason, 'model_unavailable_local')
    assert.equal(runMissing.silentCloudUpload, false)

    // Migrate legacy plaintext API key to opaque OS keychain slot (P03).
    const migrated = mobile.migrateLegacyServerKey({serverId: 'srv-1', plaintextKey: 'sk-legacy-plaintext'})
    assert.ok(migrated.keychainSlotRef.startsWith('oskey:'))
    assert.equal('plaintextKey' in migrated, false)

    // Negative control: unpaired phone CANNOT commit shared workspace effects!
    const sharedAttempt = mobile.attemptSharedWorkspaceCommit({operationId: 'op-shared-1', payloadDigest: 'e'.repeat(64)})
    assert.equal(sharedAttempt.ok, false)
    assert.equal(sharedAttempt.reason, 'unpaired_local_draft_only')
    assert.equal(sharedAttempt.savedAsLocalDraft, true)
  } finally {
    storage.close()
  }
})
