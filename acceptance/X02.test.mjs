import test from 'node:test'
import assert from 'node:assert/strict'
import {createProfileDiscoveryService} from '../packages/providers/probe.ts'

test('V4-X02 partitions discovery cache by (endpoint, accountGrantId, endpointVersion) and enforces capability proofs', async () => {
  let now = 1_700_000_000_000
  const svc = createProfileDiscoveryService({now: () => now})

  // Two accounts on the exact same vendor endpoint have distinct entitlements.
  const discA = await svc.discover({
    connectionId: 'conn-openai-a',
    accountGrantId: 'grant-a',
    endpoint: 'https://api.openai.com/v1/responses',
    endpointVersion: '2026-10',
    locality: 'remote-vendor',
    probeFixture: [
      {
        providerModelId: 'gpt-5-mini',
        modelRevision: 'rev-a',
        contextLimit: 128_000,
        pricingStatus: 'reviewed-rate',
        verifiedCapabilities: ['text'], // Note: tools NOT proved!
      },
    ],
  })
  const discB = await svc.discover({
    connectionId: 'conn-openai-b',
    accountGrantId: 'grant-b',
    endpoint: 'https://api.openai.com/v1/responses',
    endpointVersion: '2026-10',
    locality: 'remote-vendor',
    probeFixture: [
      {
        providerModelId: 'gpt-5-mini',
        modelRevision: 'rev-b',
        contextLimit: 256_000,
        pricingStatus: 'reviewed-rate',
        verifiedCapabilities: ['text', 'tools', 'structured'],
      },
    ],
  })

  assert.equal(discA.descriptors.length, 1)
  assert.equal(discB.descriptors.length, 1)
  assert.notEqual(discA.cacheKey, discB.cacheKey)
  assert.equal(discA.descriptors[0].capabilities.text, 'supported')
  assert.equal(discA.descriptors[0].capabilities.tools, 'unknown')
  assert.ok(discA.descriptors[0].unknowns.includes('tools'))

  // Negative control: text-only probe cannot satisfy a required 'tools' capability.
  const checkToolsA = svc.checkRequiredCapabilities(discA.descriptors[0], ['text', 'tools'])
  assert.equal(checkToolsA.ok, false)
  assert.deepEqual(checkToolsA.missingOrUnknown, ['tools'])

  const checkToolsB = svc.checkRequiredCapabilities(discB.descriptors[0], ['text', 'tools'])
  assert.equal(checkToolsB.ok, true)
})

test('V4-X02 distinguishes Ollama 11434 vs 11435, installed digests, and flags removed local models without cloud fallback', async () => {
  let now = 1_700_000_000_000
  const svc = createProfileDiscoveryService({now: () => now})

  const d11434 = await svc.discover({
    connectionId: 'ollama-default',
    accountGrantId: 'local-11434',
    endpoint: 'http://127.0.0.1:11434/api/chat',
    endpointVersion: '0.6.0',
    locality: 'loopback-default-11434',
    probeFixture: [
      {
        providerModelId: 'qwen2.5:7b',
        installedDigest: 'sha256:1111aaaa',
        contextLimit: 32_768,
        pricingStatus: 'zero-local',
        verifiedCapabilities: ['text', 'structured'],
      },
    ],
  })
  const d11435 = await svc.discover({
    connectionId: 'ollama-isolated',
    accountGrantId: 'local-11435',
    endpoint: 'http://127.0.0.1:11435/api/chat',
    endpointVersion: '0.6.0',
    locality: 'loopback-isolated-11435',
    probeFixture: [
      {
        providerModelId: 'qwen2.5:7b',
        installedDigest: 'sha256:2222bbbb',
        contextLimit: 32_768,
        pricingStatus: 'zero-local',
        verifiedCapabilities: ['text', 'structured'],
      },
    ],
  })
  assert.notEqual(d11434.descriptors[0].installedDigest, d11435.descriptors[0].installedDigest)
  assert.equal(d11434.descriptors[0].locality, 'loopback-default-11434')
  assert.equal(d11435.descriptors[0].locality, 'loopback-isolated-11435')

  // Model removed on next refresh: affected bound agent is flagged model_missing with zero silent cloud fallback.
  now += 10_000
  const refreshed = await svc.discover({
    connectionId: 'ollama-isolated',
    accountGrantId: 'local-11435',
    endpoint: 'http://127.0.0.1:11435/api/chat',
    endpointVersion: '0.6.0',
    locality: 'loopback-isolated-11435',
    forceRefresh: true,
    probeFixture: [],
  })
  const impacted = svc.evaluateBoundAgents(
    [{agentId: 'agent-local-analyst', accountGrantId: 'local-11435', modelId: 'qwen2.5:7b', installedDigest: 'sha256:2222bbbb'}],
    refreshed,
  )
  assert.equal(impacted.length, 1)
  assert.equal(impacted[0].status, 'model_missing')
  assert.equal(impacted[0].autoFallbackAllowed, false)
})
