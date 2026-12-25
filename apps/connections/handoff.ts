// X05 — Instinct-Inspired Conversational Account Authorization Handoff.
// COPY-FIRST: Adapts Nod N02/E07/E08 abort-first retirement & trusted adapter
// boundaries. Secrets/tokens never enter chat history, room events, or logs.
import {createHash, randomBytes, randomUUID} from 'node:crypto'
import type {V4OwnerExtension} from '../owner/v4.ts'
import {isStableV4Id, v4Fail, type V4Failure} from '../../packages/contracts/v4.ts'

export type ConnectOperationClass = 'read' | 'write'
export type ConnectCapabilityTier = 'official-oauth' | 'official-sdk' | 'guided-export-assist' | 'unsupported'

export interface ParsedConnectIntent {
  serviceId: string
  capabilityTier: ConnectCapabilityTier
  operationClass: ConnectOperationClass
  scopeIds: string[]
  summary: {en: string; ar: string}
}

export function parseConnectIntent(utterance: string, _locale: 'en' | 'ar' = 'en'): ParsedConnectIntent {
  const text = utterance.trim()
  const lower = text.toLowerCase()
  const isWrite = /\b(send|post|publish|reply|delete|transfer)\b|أرسل|انشر|رد|احذف/i.test(text)
  const operationClass: ConnectOperationClass = isWrite ? 'write' : 'read'

  if (/linkedin|لينكدإن|لينكد ان/i.test(text)) {
    return {
      serviceId: 'linkedin',
      capabilityTier: 'official-oauth',
      operationClass,
      scopeIds: isWrite ? ['profile.read', 'posts.draft'] : ['profile.read'],
      summary: {
        en: 'Connect LinkedIn via official OAuth with minimum requested scopes.',
        ar: 'اربط حساب لينكدإن عبر مصادقة OAuth الرسمية بأضيق صلاحيات مطلوبة.',
      },
    }
  }
  if (/outlook|microsoft|أوتلوك/i.test(text)) {
    return {
      serviceId: 'outlook',
      capabilityTier: 'official-oauth',
      operationClass,
      scopeIds: isWrite ? ['mail.draft'] : ['mail.read'],
      summary: {
        en: 'Connect Outlook via official Microsoft OAuth with minimum requested scopes.',
        ar: 'اربط حساب Outlook عبر مصادقة مايكروسوفت الرسمية بأضيق صلاحيات مطلوبة.',
      },
    }
  }
  if (/gmail|google mail|جيميل/i.test(text)) {
    return {
      serviceId: 'gmail',
      capabilityTier: 'official-oauth',
      operationClass,
      scopeIds: isWrite ? ['mail.draft'] : ['mail.read'],
      summary: {
        en: 'Connect Gmail via official Google OAuth with minimum requested scopes.',
        ar: 'اربط حساب Gmail عبر مصادقة جوجل الرسمية بأضيق صلاحيات مطلوبة.',
      },
    }
  }
  if (/calendar|تقويم/i.test(text)) {
    return {
      serviceId: 'calendar',
      capabilityTier: 'official-oauth',
      operationClass,
      scopeIds: isWrite ? ['calendar.write'] : ['calendar.read'],
      summary: {
        en: 'Connect Calendar via official OAuth.',
        ar: 'اربط التقويم عبر مصادقة رسمية.',
      },
    }
  }
  return {
    serviceId: lower.includes('export') ? 'guided-service' : 'unknown',
    capabilityTier: lower.includes('export') ? 'guided-export-assist' : 'unsupported',
    operationClass,
    scopeIds: ['read.export'],
    summary: {
      en: 'Guided user-mediated assistance only; no unofficial scraping or credential capture.',
      ar: 'مساعدة موجّهة بإشراف المستخدم فقط دون تجاوز المصادقة الرسمية.',
    },
  }
}

export interface BeginConnectionInput {
  requestId: string
  idempotencyKey: string
  expectedRevision: number
  expiry: number
  serviceId: string
  intentRef: string
  scopeIds: string[]
  agentId: string
  operationClass: ConnectOperationClass
  taskId: string
  taskRevision: number
  transferPreviewDigest: string
  returnSurface: string
  subjectHint?: string
}

export interface CompleteConnectionInput {
  requestId: string
  idempotencyKey: string
  expectedRevision: number
  expiry: number
  pendingId: string
  stateNonce: string
  pkceVerifier: string
  currentTaskRevision: number
  providerCallback: {
    tenantId: string
    accountSubject: string
    displayLabel: string
    grantedScopes: string[]
    rawAccessToken: string
  }
}

export interface RevokeConnectionInput {
  requestId: string
  idempotencyKey: string
  expectedRevision: number
  expiry: number
  resourceId: string
  generation: number
  online: boolean
}

export function openV4ConnectionHandoff(owner: V4OwnerExtension, options?: {now?: () => number}) {
  const clock = options?.now ?? (() => Date.now())
  // Trusted in-process OS-vault simulation holding opaque key references only.
  const vault = new Map<string, string>()

  owner.db.exec(`
    CREATE TABLE IF NOT EXISTS v4_active_connections (
      connectionId TEXT PRIMARY KEY,
      workspaceId TEXT NOT NULL,
      serviceId TEXT NOT NULL,
      tenantId TEXT NOT NULL,
      accountSubject TEXT NOT NULL,
      displayLabel TEXT NOT NULL,
      vaultSlotRef TEXT NOT NULL,
      scopesJson TEXT NOT NULL,
      grantGeneration INTEGER NOT NULL,
      status TEXT NOT NULL,
      remoteRevocationStatus TEXT NOT NULL,
      updatedAt INTEGER NOT NULL
    ) STRICT;
  `)

  function sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex')
  }

  // Strictly ephemeral in-memory map of pendingId -> raw PKCE verifier.
  // Never written to SQLite (v4_pending_connections or v4_idempotency).
  const ephemeralVerifiers = new Map<string, string>()

  function begin(input: BeginConnectionInput) {
    const state = owner.state()
    const ephemeralPkceVerifier = randomBytes(24).toString('base64url')
    const pkceDigest = sha256(ephemeralPkceVerifier)
    const result = owner.executeMutation(
      {
        requestId: input.requestId,
        workspaceId: owner.workspaceId,
        expectedEpoch: state.epoch,
        expectedRevision: input.expectedRevision,
        idempotencyKey: input.idempotencyKey,
        purpose: `begin connection ${input.serviceId}`,
        expiry: input.expiry,
        method: 'connections.begin',
        payload: {
          serviceId: input.serviceId,
          intentRef: input.intentRef,
          scopeIds: input.scopeIds,
        },
      },
      ({db, now}) => {
        if (!isStableV4Id(input.agentId) || !isStableV4Id(input.taskId)) {
          return v4Fail('INVALID', 'invalid_envelope', 'agentId and taskId must be stable IDs')
        }
        const pendingId = `pend-${randomUUID().slice(0, 12)}`
        const stateNonce = randomBytes(16).toString('hex')
        ephemeralVerifiers.set(pendingId, ephemeralPkceVerifier)

        db.prepare(
          `INSERT INTO v4_pending_connections(
            pendingId, workspaceId, serviceId, stateNonce, pkceDigest, subjectHint,
            agentId, operationClass, taskId, taskRevision, transferPreviewDigest,
            returnSurface, scopesJson, expiresAt, status, resultJson, createdAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?)`,
        ).run(
          pendingId,
          owner.workspaceId,
          input.serviceId,
          stateNonce,
          pkceDigest,
          input.subjectHint ?? null,
          input.agentId,
          input.operationClass,
          input.taskId,
          input.taskRevision,
          input.transferPreviewDigest,
          input.returnSurface,
          JSON.stringify(input.scopeIds),
          input.expiry,
          now,
        )

        return {
          ok: true,
          operationId: pendingId,
          status: 'handoff_pending',
          eventType: 'InputRequired',
          evidenceRefs: [pendingId],
          data: {
            pendingId,
            stateNonce,
            pkceDigest,
            serviceId: input.serviceId,
            requestedScopes: [...input.scopeIds],
            officialHandoffUrl: `https://auth.${input.serviceId}.example/oauth2/authorize?state=${stateNonce}&code_challenge=${pkceDigest.slice(0, 16)}`,
          },
        }
      },
    )
    if (result.ok && result.data && typeof result.data === 'object') {
      const data = result.data as Record<string, unknown>
      return {
        ...result,
        data: {
          ...data,
          pkceVerifier: ephemeralVerifiers.get(String(data.pendingId ?? '')) ?? '',
        },
      }
    }
    return result
  }

  function complete(input: CompleteConnectionInput) {
    const state = owner.state()
    return owner.executeMutation(
      {
        requestId: input.requestId,
        workspaceId: owner.workspaceId,
        expectedEpoch: state.epoch,
        expectedRevision: input.expectedRevision,
        idempotencyKey: input.idempotencyKey,
        purpose: 'complete connection handoff',
        expiry: input.expiry,
        method: 'connections.complete',
        payload: {
          pendingId: input.pendingId,
        },
      },
      ({db, now}) => {
        const row = db
          .prepare('SELECT * FROM v4_pending_connections WHERE workspaceId=? AND pendingId=?')
          .get(owner.workspaceId, input.pendingId) as Record<string, unknown> | undefined
        if (!row) return v4Fail('DENIED', 'lost_authority', 'unknown pending connection intent')
        if (String(row.status) !== 'pending') {
          return v4Fail('CONFLICT', 'conflict', 'pending connection intent already consumed or expired')
        }
        if (now >= Number(row.expiresAt)) {
          return v4Fail('EXPIRED', 'canceled', 'pending connection intent expired')
        }
        if (String(row.stateNonce) !== input.stateNonce || String(row.pkceDigest) !== sha256(input.pkceVerifier)) {
          return v4Fail('DENIED', 'integrity_hold', 'OAuth stateNonce or PKCE verification failed')
        }
        if (!input.providerCallback.rawAccessToken || !input.providerCallback.tenantId || !input.providerCallback.accountSubject) {
          return v4Fail('DENIED', 'reauth', 'incomplete provider callback')
        }

        const connectionId = `conn-${sha256(`${String(row.serviceId)}:${input.providerCallback.tenantId}:${input.providerCallback.accountSubject}`).slice(0, 16)}`
        const vaultSlotRef = `oskey:xbot-conn-${connectionId}`
        // Store secret ONLY in trusted OS vault slot — never in SQLite, events, or chat!
        vault.set(vaultSlotRef, input.providerCallback.rawAccessToken)

        const prior = db
          .prepare('SELECT grantGeneration FROM v4_active_connections WHERE workspaceId=? AND connectionId=?')
          .get(owner.workspaceId, connectionId) as Record<string, unknown> | undefined
        const grantGeneration = prior ? Number(prior.grantGeneration) + 1 : 1

        db.prepare(
          `INSERT INTO v4_active_connections(
            connectionId, workspaceId, serviceId, tenantId, accountSubject, displayLabel,
            vaultSlotRef, scopesJson, grantGeneration, status, remoteRevocationStatus, updatedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'none', ?)
          ON CONFLICT(connectionId) DO UPDATE SET
            displayLabel=excluded.displayLabel, vaultSlotRef=excluded.vaultSlotRef,
            scopesJson=excluded.scopesJson, grantGeneration=excluded.grantGeneration,
            status='active', remoteRevocationStatus='none', updatedAt=excluded.updatedAt`,
        ).run(
          connectionId,
          owner.workspaceId,
          String(row.serviceId),
          input.providerCallback.tenantId,
          input.providerCallback.accountSubject,
          input.providerCallback.displayLabel,
          vaultSlotRef,
          JSON.stringify(input.providerCallback.grantedScopes),
          grantGeneration,
          now,
        )

        const originalTaskRev = Number(row.taskRevision)
        const opClass = String(row.operationClass) as ConnectOperationClass
        let autoResumeAction: 'resume_read_once' | 'review_before_write' | 'reconfirm_changed_task'
        if (input.currentTaskRevision !== originalTaskRev) {
          autoResumeAction = 'reconfirm_changed_task'
        } else if (opClass === 'read') {
          autoResumeAction = 'resume_read_once'
        } else {
          autoResumeAction = 'review_before_write'
        }

        const sanitizedSummary = {
          connectionId,
          serviceId: String(row.serviceId),
          tenantId: input.providerCallback.tenantId,
          accountSubject: input.providerCallback.accountSubject,
          displayLabel: input.providerCallback.displayLabel,
          vaultSlotRef,
          grantGeneration,
          taskId: String(row.taskId),
          taskRevision: originalTaskRev,
          returnSurface: String(row.returnSurface),
          autoResumeAction,
        }

        db.prepare('UPDATE v4_pending_connections SET status=?, resultJson=? WHERE pendingId=?')
          .run('completed', JSON.stringify(sanitizedSummary), input.pendingId)

        return {
          ok: true,
          operationId: connectionId,
          status: 'connected',
          eventType: 'Completed',
          evidenceRefs: [connectionId, input.pendingId],
          data: sanitizedSummary,
        }
      },
    )
  }

  function revoke(input: RevokeConnectionInput) {
    const state = owner.state()
    return owner.executeMutation(
      {
        requestId: input.requestId,
        workspaceId: owner.workspaceId,
        expectedEpoch: state.epoch,
        expectedRevision: input.expectedRevision,
        idempotencyKey: input.idempotencyKey,
        purpose: `revoke connection ${input.resourceId}`,
        expiry: input.expiry,
        method: 'connections.revoke',
        payload: {
          resourceId: input.resourceId,
          generation: input.generation,
          removalChoice: 'revoke_and_fence',
        },
      },
      ({db, now}) => {
        const row = db
          .prepare('SELECT * FROM v4_active_connections WHERE workspaceId=? AND connectionId=?')
          .get(owner.workspaceId, input.resourceId) as Record<string, unknown> | undefined
        if (!row) return v4Fail('UNAVAILABLE', 'lost_authority', 'unknown connectionId')
        const nextGen = Math.max(Number(row.grantGeneration), input.generation) + 1
        const remoteStatus: 'confirmed' | 'queued' = input.online ? 'confirmed' : 'queued'
        vault.delete(String(row.vaultSlotRef))
        db.prepare(
          'UPDATE v4_active_connections SET status=?, grantGeneration=?, remoteRevocationStatus=?, updatedAt=? WHERE connectionId=?',
        ).run('revoked', nextGen, remoteStatus, now, input.resourceId)
        db.prepare(
          'INSERT INTO v4_tombstones(workspaceId, objectId, generation, scope, reason, createdAt) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(workspaceId, objectId) DO UPDATE SET generation=MAX(v4_tombstones.generation, excluded.generation), createdAt=excluded.createdAt',
        ).run(owner.workspaceId, `conn:${input.resourceId}`, nextGen, 'connection', 'user_revoked', now)

        return {
          ok: true,
          operationId: `rev-${input.resourceId}-${nextGen}`,
          status: 'revoked',
          eventType: 'Revoked',
          evidenceRefs: [input.resourceId],
          data: {
            connectionId: input.resourceId,
            localFenced: true,
            newGeneration: nextGen,
            remoteRevocationStatus: remoteStatus,
          },
        }
      },
    )
  }

  function canUseConnection(connectionId: string, expectedGeneration: number): boolean {
    const row = owner.db
      .prepare('SELECT status, grantGeneration, vaultSlotRef FROM v4_active_connections WHERE workspaceId=? AND connectionId=?')
      .get(owner.workspaceId, connectionId) as Record<string, unknown> | undefined
    if (!row) return false
    if (String(row.status) !== 'active') return false
    if (Number(row.grantGeneration) !== expectedGeneration) return false
    return vault.has(String(row.vaultSlotRef))
  }

  return {begin, complete, revoke, canUseConnection, now: clock}
}
