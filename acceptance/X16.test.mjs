import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {
  rehearseXBotIdentityMigration,
  readDualInterchangeEnvelope,
  formatBilingualBrandLabel,
} from '../tools/installer/xbot-migration.ts'

test('V4-X16 rehearses reversible ZeBot->XBot migration in disposable dir, blocks second writer, and prevents stale backup resurrection on rollback', () => {
  const stageDir = mkdtempSync(join(tmpdir(), 'xbot-x16-'))
  try {
    // Seed disposable ZeBot profile with conversations, receipts, tombstoned revoked grant, and RTL Arabic label.
    const profile = {
      brand: 'ZeBot',
      walletAlias: 'ZeCard',
      bundleId: 'local.zebot.mobile',
      templateCount: 43,
      conversations: [
        {id: 'conv-1', title: 'تقرير الفاتورة', dir: 'rtl'},
        {id: 'conv-2', title: 'Invoice Review', dir: 'ltr'},
      ],
      receipts: [{id: 'rcpt-1', digest: 'd'.repeat(64)}],
      revokedGrants: [{grantId: 'grant-old-1', tombstoneGeneration: 5}],
      witnessEpoch: 7,
    }
    writeFileSync(join(stageDir, 'profile.json'), JSON.stringify(profile, null, 2), 'utf8')

    // Negative control 1: active second writer lock refuses migration cleanly without mutation.
    const blocked = rehearseXBotIdentityMigration({stageDir, activeSecondWriter: true})
    assert.equal(blocked.ok, false)
    assert.equal(blocked.reason, 'second_writer_active')

    // Dual-format interchange reader accepts both ZeBot.<kind>.v1 and XBot.<kind>.v1.
    assert.equal(readDualInterchangeEnvelope({format: 'ZeBot.export.v1', payload: {a: 1}}).ok, true)
    assert.equal(readDualInterchangeEnvelope({format: 'XBot.export.v1', payload: {a: 1}}).ok, true)
    assert.equal(readDualInterchangeEnvelope({format: 'Other.export.v1', payload: {a: 1}}).ok, false)

    // Arabic RTL uses <bdi>XBot</bdi> isolation.
    assert.equal(formatBilingualBrandLabel('en'), 'XBot')
    assert.equal(formatBilingualBrandLabel('ar').includes('<bdi>XBot</bdi>'), true)

    // Stage 0-3 upgrade + Stage 4 rollback drill:
    const drill = rehearseXBotIdentityMigration({
      stageDir,
      activeSecondWriter: false,
      stalePreRevocationBackup: {
        revokedGrants: [],
        activeGrants: [{grantId: 'grant-old-1', generation: 1}],
      },
    })
    assert.equal(drill.ok, true)
    if (!drill.ok) return
    assert.equal(drill.upgraded.brand, 'XBot')
    assert.equal(drill.upgraded.walletLabel, 'Wallet')
    assert.equal(drill.upgraded.bundleId, 'local.zebot.mobile') // internal ID stays stable!
    assert.equal(drill.upgraded.templateCount, 43)
    assert.equal(drill.upgraded.conversationsPreserved, 2)
    assert.equal(drill.upgraded.receiptsPreserved, 1)
    assert.equal(drill.rollback.ok, true)
    assert.equal(drill.rollback.resurrectedRevokedGrants, 0)
    assert.equal(drill.rollback.staleBackupRefused, true)
  } finally {
    rmSync(stageDir, {recursive: true, force: true})
  }
})
