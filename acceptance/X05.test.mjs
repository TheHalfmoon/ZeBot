import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {openV4ConnectionHandoff, parseConnectIntent} from '../apps/connections/handoff.ts'

test('V4-X05 parses EN and AR conversational connect intents with narrowest scopes', () => {
  const en = parseConnectIntent('Connect my LinkedIn account and read profile updates', 'en')
  assert.equal(en.serviceId, 'linkedin')
  assert.equal(en.operationClass, 'read')
  assert.ok(en.scopeIds.includes('profile.read'))

  const ar = parseConnectIntent('اربط حساب Outlook ولخص الرسائل غير المقروءة', 'ar')
  assert.equal(ar.serviceId, 'outlook')
  assert.equal(ar.operationClass, 'read')
  assert.ok(ar.scopeIds.includes('mail.read'))

  const writeIntent = parseConnectIntent('Connect my Gmail and send reply to Sara', 'en')
  assert.equal(writeIntent.serviceId, 'gmail')
  assert.equal(writeIntent.operationClass, 'write')
})

test('V4-J01, V4-J02, V4-J03, V4-J12 handle OAuth return, multi-tenant reverse callbacks, revision guard, and offline revoke', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x05-'))
  let now = 1_700_000_000_000
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x05', ownerKey: 'ok1', profile: 'p-x05', wallClock: () => now})
  try {
    const handoff = openV4ConnectionHandoff(owner, {now: () => now})

    // V4-J01 & V4-J02: Read auto-resumes once; secrets stay out of chat/room events; write pauses for human review.
    const beginRead = handoff.begin({
      requestId: 'req-c1',
      idempotencyKey: 'idem-c1',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      serviceId: 'outlook',
      intentRef: 'intent-read-1',
      scopeIds: ['mail.read'],
      agentId: 'agent-secretary',
      operationClass: 'read',
      taskId: 'task-inbox-1',
      taskRevision: 1,
      transferPreviewDigest: 'preview-sha-1',
      returnSurface: 'chat',
      subjectHint: 'Work Inbox',
    })
    assert.equal(beginRead.ok, true)
    if (!beginRead.ok) return

    const completeRead = handoff.complete({
      requestId: 'req-c2',
      idempotencyKey: 'idem-c2',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      pendingId: beginRead.data.pendingId,
      stateNonce: beginRead.data.stateNonce,
      pkceVerifier: beginRead.data.pkceVerifier,
      currentTaskRevision: 1,
      providerCallback: {
        tenantId: 'tenant-work',
        accountSubject: 'sub-work-1',
        displayLabel: 'Alex',
        grantedScopes: ['mail.read'],
        rawAccessToken: 'SECRET_OAUTH_TOKEN_NEVER_LOG_ME',
      },
    })
    assert.equal(completeRead.ok, true)
    if (!completeRead.ok) return
    assert.equal(completeRead.data.autoResumeAction, 'resume_read_once')
    assert.ok(completeRead.data.vaultSlotRef.startsWith('oskey:'))
    // Verify raw token never appears in returned result or owner event log.
    assert.equal(JSON.stringify(completeRead).includes('SECRET_OAUTH_TOKEN_NEVER_LOG_ME'), false)
    assert.equal(JSON.stringify(owner.observeEvents({afterSequence: 0, pageLimit: 50})).includes('SECRET_OAUTH_TOKEN_NEVER_LOG_ME'), false)

    // V4-J03: Two tenants with identical display name reconnecting in reverse order match exact pending tasks.
    const bWork = handoff.begin({
      requestId: 'req-mt1',
      idempotencyKey: 'idem-mt1',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      serviceId: 'gmail',
      intentRef: 'intent-work',
      scopeIds: ['mail.draft'],
      agentId: 'agent-work',
      operationClass: 'write',
      taskId: 'task-work',
      taskRevision: 5,
      transferPreviewDigest: 'prev-work',
      returnSurface: 'chat',
    })
    const bClient = handoff.begin({
      requestId: 'req-mt2',
      idempotencyKey: 'idem-mt2',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      serviceId: 'gmail',
      intentRef: 'intent-client',
      scopeIds: ['mail.read'],
      agentId: 'agent-client',
      operationClass: 'read',
      taskId: 'task-client',
      taskRevision: 2,
      transferPreviewDigest: 'prev-client',
      returnSurface: 'chat',
    })
    assert.equal(bWork.ok && bClient.ok, true)
    if (!bWork.ok || !bClient.ok) return

    // Complete Client FIRST (reverse order), then Work.
    const cClient = handoff.complete({
      requestId: 'req-mt3',
      idempotencyKey: 'idem-mt3',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      pendingId: bClient.data.pendingId,
      stateNonce: bClient.data.stateNonce,
      pkceVerifier: bClient.data.pkceVerifier,
      currentTaskRevision: 2,
      providerCallback: {
        tenantId: 'tenant-client',
        accountSubject: 'sub-client',
        displayLabel: 'Alex', // identical display name!
        grantedScopes: ['mail.read'],
        rawAccessToken: 'SECRET_CLIENT_TOKEN',
      },
    })
    assert.equal(cClient.ok, true)
    if (cClient.ok) {
      assert.equal(cClient.data.taskId, 'task-client')
      assert.equal(cClient.data.tenantId, 'tenant-client')
      assert.equal(cClient.data.autoResumeAction, 'resume_read_once')
    }

    // Write operation returns to human review card, never auto-sends.
    const cWork = handoff.complete({
      requestId: 'req-mt4',
      idempotencyKey: 'idem-mt4',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      pendingId: bWork.data.pendingId,
      stateNonce: bWork.data.stateNonce,
      pkceVerifier: bWork.data.pkceVerifier,
      currentTaskRevision: 5,
      providerCallback: {
        tenantId: 'tenant-work-2',
        accountSubject: 'sub-work-2',
        displayLabel: 'Alex',
        grantedScopes: ['mail.draft'],
        rawAccessToken: 'SECRET_WORK_TOKEN',
      },
    })
    assert.equal(cWork.ok, true)
    if (cWork.ok) {
      assert.equal(cWork.data.taskId, 'task-work')
      assert.equal(cWork.data.autoResumeAction, 'review_before_write')
    }

    // Negative control: task edited while OAuth was open cannot auto-resume changed task.
    const bEdited = handoff.begin({
      requestId: 'req-ed1',
      idempotencyKey: 'idem-ed1',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      serviceId: 'outlook',
      intentRef: 'intent-ed1',
      scopeIds: ['mail.read'],
      agentId: 'agent-secretary',
      operationClass: 'read',
      taskId: 'task-ed',
      taskRevision: 10,
      transferPreviewDigest: 'prev-ed',
      returnSurface: 'chat',
    })
    assert.equal(bEdited.ok, true)
    if (!bEdited.ok) return
    const cEdited = handoff.complete({
      requestId: 'req-ed2',
      idempotencyKey: 'idem-ed2',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      pendingId: bEdited.data.pendingId,
      stateNonce: bEdited.data.stateNonce,
      pkceVerifier: bEdited.data.pkceVerifier,
      currentTaskRevision: 11, // edited!
      providerCallback: {
        tenantId: 'tenant-work',
        accountSubject: 'sub-work-1',
        displayLabel: 'Alex',
        grantedScopes: ['mail.read'],
        rawAccessToken: 'SECRET_ED_TOKEN',
      },
    })
    assert.equal(cEdited.ok, true)
    if (cEdited.ok) {
      assert.equal(cEdited.data.autoResumeAction, 'reconfirm_changed_task')
    }

    // V4-J12: Revoke while offline fences local use immediately and queues remote acknowledgement.
    const rev = handoff.revoke({
      requestId: 'req-rev1',
      idempotencyKey: 'idem-rev1',
      expectedRevision: owner.state().revision,
      expiry: now + 60_000,
      resourceId: completeRead.data.connectionId,
      generation: completeRead.data.grantGeneration,
      online: false,
    })
    assert.equal(rev.ok, true)
    if (rev.ok) {
      assert.equal(rev.data.localFenced, true)
      assert.equal(rev.data.remoteRevocationStatus, 'queued')
    }
    assert.equal(handoff.canUseConnection(completeRead.data.connectionId, completeRead.data.grantGeneration), false)
  } finally {
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
