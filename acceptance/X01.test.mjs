import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {openV4RouteRegistry} from '../packages/providers/routes.ts'

test('V4-X01 binds identical model IDs across two accounts on one provider and persists across restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x01-'))
  let now = 1_700_000_000_000
  let owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x01', ownerKey: 'ok1', profile: 'p-x01', wallClock: () => now})
  try {
    const reg = openV4RouteRegistry(owner)
    const personalGrant = reg.registerAccountGrant({
      accountGrantId: 'grant-personal-a',
      provider: 'openai',
      accountLabel: 'Personal A',
      endpoint: 'https://api.openai.com/v1/responses',
      region: 'us-east',
      locality: 'remote-vendor',
      credentialVaultRef: 'oskey:openai-personal-a',
      ceilingMicros: 500_000,
    })
    const workGrant = reg.registerAccountGrant({
      accountGrantId: 'grant-work-a',
      provider: 'openai',
      accountLabel: 'Work A',
      endpoint: 'https://api.openai.com/v1/responses',
      region: 'eu-west',
      locality: 'remote-vendor',
      credentialVaultRef: 'oskey:openai-work-a',
      ceilingMicros: 1_000_000,
    })

    // Bind same modelId 'gpt-5-mini' for two different agents / accounts.
    const b1 = reg.bindRoute({
      requestId: 'req-b1',
      idempotencyKey: 'idem-b1',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      agentId: 'agent-personal',
      expectedAgentVersion: 1,
      routeSetVersion: 1,
      stage: 'primary',
      profileId: 'prof-personal-m',
      accountGrantId: personalGrant.accountGrantId,
      modelId: 'gpt-5-mini',
      modelRevision: '2026-09-01',
      ceiling: 100_000,
    })
    assert.equal(b1.ok, true)

    const b2 = reg.bindRoute({
      requestId: 'req-b2',
      idempotencyKey: 'idem-b2',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      agentId: 'agent-work',
      expectedAgentVersion: 1,
      routeSetVersion: 1,
      stage: 'primary',
      profileId: 'prof-work-m',
      accountGrantId: workGrant.accountGrantId,
      modelId: 'gpt-5-mini',
      modelRevision: '2026-09-01',
      ceiling: 200_000,
    })
    assert.equal(b2.ok, true)

    // Bind secondary stage + verify one-run override does NOT overwrite persisted stage default.
    const b3 = reg.bindRoute({
      requestId: 'req-b3',
      idempotencyKey: 'idem-b3',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      agentId: 'agent-work',
      expectedAgentVersion: 1,
      routeSetVersion: 2,
      stage: 'verify',
      profileId: 'prof-work-v',
      accountGrantId: workGrant.accountGrantId,
      modelId: 'gpt-5-mini',
      modelRevision: '2026-09-01',
      ceiling: 50_000,
    })
    assert.equal(b3.ok, true)

    const oneRun = reg.resolveForRun({
      agentId: 'agent-work',
      stage: 'primary',
      composerOverride: {
        accountGrantId: personalGrant.accountGrantId,
        modelId: 'gpt-5-mini',
        historyTransferConsentDigest: 'consent-sha-1',
      },
    })
    assert.equal(oneRun.ok, true)
    if (oneRun.ok) {
      assert.equal(oneRun.accountGrantId, 'grant-personal-a')
      assert.equal(oneRun.ephemeralOverride, true)
    }

    // Persisted default remains Work A after restart.
    owner.close()
    owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x01', ownerKey: 'ok1', profile: 'p-x01', wallClock: () => now})
    const reg2 = openV4RouteRegistry(owner)
    const afterRestart = reg2.resolveForRun({agentId: 'agent-work', stage: 'primary'})
    assert.equal(afterRestart.ok, true)
    if (afterRestart.ok) {
      assert.equal(afterRestart.accountGrantId, 'grant-work-a')
      assert.equal(afterRestart.modelId, 'gpt-5-mini')
    }

    // Negative control 1: cross-account/region boundary without history-transfer consent is denied.
    const noConsent = reg2.resolveForRun({
      agentId: 'agent-work',
      stage: 'primary',
      composerOverride: {accountGrantId: 'grant-personal-a', modelId: 'gpt-5-mini'},
    })
    assert.equal(noConsent.ok, false)
    if (!noConsent.ok) assert.equal(noConsent.error.code, 'DENIED')

    // Negative control 2: rotating/revoking Work A grant immediately denies stale tab dispatch (no silent fallback).
    reg2.rotateOrRevokeGrant('grant-work-a', 'rotated')
    const staleDispatch = reg2.resolveForRun({
      agentId: 'agent-work',
      stage: 'primary',
      expectedGrantGeneration: workGrant.generation,
    })
    assert.equal(staleDispatch.ok, false)
    if (!staleDispatch.ok) {
      assert.equal(staleDispatch.error.code, 'DENIED')
      assert.equal(staleDispatch.error.reason, 'reauth')
    }
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
