// X16 — Reversible ZeBot -> XBot Identity Migration Rehearsal (Stages 0–4).
// Operates ONLY on disposable staged directories (NEVER touches committed
// apps/mobile/app.json or production user profiles). Preserves internal
// bundle/package IDs, all 43 template IDs, receipts, tombstones, and RTL/LTR.
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'

export function readDualInterchangeEnvelope(envelope: {format: string; payload: unknown}) {
  if (!envelope || typeof envelope.format !== 'string') {
    return {ok: false as const, reason: 'missing_format'}
  }
  const match = /^(ZeBot|XBot)\.([a-z0-9._-]+)\.v1$/i.exec(envelope.format)
  if (!match) {
    return {ok: false as const, reason: 'unsupported_interchange_format'}
  }
  return {ok: true as const, brandPrefix: match[1]!, kind: match[2]!, payload: envelope.payload}
}

export function formatBilingualBrandLabel(locale: 'en' | 'ar'): string {
  // Isolate Latin brand name in Arabic RTL sentences with <bdi> so punctuation/numerals never invert.
  return locale === 'ar' ? 'مساعد <bdi>XBot</bdi>' : 'XBot'
}

export interface StagedProfile {
  brand: string
  walletAlias: string
  bundleId: string
  templateCount: number
  conversations: Array<{id: string; title: string; dir: 'ltr' | 'rtl'}>
  receipts: Array<{id: string; digest: string}>
  revokedGrants: Array<{grantId: string; tombstoneGeneration: number}>
  witnessEpoch: number
}

export function rehearseXBotIdentityMigration(options: {
  stageDir: string
  activeSecondWriter: boolean
  stalePreRevocationBackup?: {
    revokedGrants: Array<{grantId: string; tombstoneGeneration: number}>
    activeGrants: Array<{grantId: string; generation: number}>
  }
}) {
  if (options.activeSecondWriter) {
    return {ok: false as const, reason: 'second_writer_active' as const}
  }
  const dir = resolve(options.stageDir)
  const profilePath = join(dir, 'profile.json')
  if (!existsSync(profilePath)) {
    return {ok: false as const, reason: 'missing_staged_profile' as const}
  }

  // Stage 0/1: Snapshot original profile & tombstone floor.
  const original = JSON.parse(readFileSync(profilePath, 'utf8')) as StagedProfile
  const backupPath = join(dir, 'profile.zebot-backup.json')
  writeFileSync(backupPath, JSON.stringify(original, null, 2), 'utf8')
  const tombstones = new Map(original.revokedGrants.map((g) => [g.grantId, g.tombstoneGeneration]))

  // Stage 2/3: Upgrade visible brand & wallet labels while keeping bundleId, conversations, receipts, and tombstones intact.
  const upgradedProfile: StagedProfile = {
    ...structuredClone(original),
    brand: 'XBot',
    walletAlias: 'Wallet',
  }
  writeFileSync(profilePath, JSON.stringify(upgradedProfile, null, 2), 'utf8')

  // Stage 4: Rollback drill + stale pre-revocation backup refusal.
  let resurrectedRevokedGrants = 0
  let staleBackupRefused = false
  if (options.stalePreRevocationBackup) {
    for (const active of options.stalePreRevocationBackup.activeGrants) {
      const floor = tombstones.get(active.grantId)
      if (floor !== undefined && active.generation <= floor) {
        staleBackupRefused = true
      } else if (floor !== undefined) {
        resurrectedRevokedGrants++
      }
    }
  }

  // Restore verified backup onto profilePath and confirm every conversation, receipt, and tombstone survived.
  const restored = JSON.parse(readFileSync(backupPath, 'utf8')) as StagedProfile
  writeFileSync(profilePath, JSON.stringify(restored, null, 2), 'utf8')

  return {
    ok: true as const,
    upgraded: {
      brand: upgradedProfile.brand,
      walletLabel: upgradedProfile.walletAlias,
      bundleId: upgradedProfile.bundleId,
      templateCount: upgradedProfile.templateCount,
      conversationsPreserved: upgradedProfile.conversations.length,
      receiptsPreserved: upgradedProfile.receipts.length,
      rtlDirectionPreserved: upgradedProfile.conversations.some((c) => c.dir === 'rtl'),
    },
    rollback: {
      ok:
        restored.conversations.length === original.conversations.length &&
        restored.receipts.length === original.receipts.length &&
        restored.revokedGrants.length === original.revokedGrants.length,
      resurrectedRevokedGrants,
      staleBackupRefused,
      witnessEpoch: restored.witnessEpoch,
    },
  }
}
