import test from 'node:test'
import assert from 'node:assert/strict'
import {createXBrowserWorkspace} from '../apps/shell/browser.ts'

test('V4-X07 & V4-NB02 enforce revocable tab leases, human takeover isolation, auth suspension, and no auto-submit', () => {
  let now = 1_700_000_000_000
  const browser = createXBrowserWorkspace({workspaceId: 'ws-x07', now: () => now})
  const partA = browser.openPartition({kind: 'agent', scopeId: 'agent-a'})
  const partB = browser.openPartition({kind: 'agent', scopeId: 'agent-b'})
  const tabA = browser.openTab({partitionId: partA.partitionId, url: 'https://docs.example/form', title: 'Form'})
  const tabB = browser.openTab({partitionId: partB.partitionId, url: 'https://news.example/read', title: 'Read'})

  const leaseA = browser.assignTabLease({tabId: tabA.tabId, agentId: 'agent-a', operationClass: 'draft_form', ttlMs: 30_000})
  const leaseB = browser.assignTabLease({tabId: tabB.tabId, agentId: 'agent-b', operationClass: 'read_only', ttlMs: 30_000})
  assert.equal(leaseA.status, 'active')
  assert.equal(leaseB.status, 'active')

  // Auth challenge suspends observation completely (no CAPTCHA/password inspection).
  browser.enterAuthChallengeMode(tabA.tabId)
  assert.equal(browser.isObservationAllowed(tabA.tabId), false)
  browser.exitAuthChallengeMode(tabA.tabId)
  assert.equal(browser.isObservationAllowed(tabA.tabId), true)

  // Non-secret form draft succeeds with autoSubmit=false; secret password/code field is rejected.
  const okDraft = browser.draftNonSecretForm({tabId: tabA.tabId, leaseId: leaseA.leaseId, fields: {company: 'Acme'}})
  assert.equal(okDraft.ok, true)
  assert.equal(okDraft.autoSubmit, false)
  const badSecret = browser.draftNonSecretForm({tabId: tabA.tabId, leaseId: leaseA.leaseId, fields: {password: 'hunter2'}})
  assert.equal(badSecret.ok, false)

  // Human pointer/keyboard input on Tab A immediately revokes leaseA while parallel isolated Tab B keeps running!
  const takeover = browser.applyHumanTakeover({tabId: tabA.tabId, source: 'pointer_input'})
  assert.equal(takeover.revokedLeaseId, leaseA.leaseId)
  assert.equal(browser.isLeaseActive(leaseA.leaseId), false)
  assert.equal(browser.isLeaseActive(leaseB.leaseId), true)

  // Stale leaseA cannot act after takeover; resuming requires fresh observation + new lease generation.
  const staleAct = browser.draftNonSecretForm({tabId: tabA.tabId, leaseId: leaseA.leaseId, fields: {company: 'Late'}})
  assert.equal(staleAct.ok, false)

  const resumed = browser.resumeAfterTakeover({tabId: tabA.tabId, agentId: 'agent-a', freshObservationDigest: 'obs-sha-2', operationClass: 'draft_form', ttlMs: 30_000})
  assert.equal(resumed.ok, true)
  if (resumed.ok) {
    assert.ok(resumed.lease.generation > leaseA.generation)
    // Cross-origin navigation revokes the new lease immediately.
    browser.navigateTab(tabA.tabId, 'https://other.example/redirect')
    assert.equal(browser.isLeaseActive(resumed.lease.leaseId), false)
  }
})
