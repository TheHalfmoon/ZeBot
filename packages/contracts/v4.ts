// XBot Master Plan V4 — W03 Extension v1 Contracts.
// Pure functions, constants, and types only (zero top-level I/O, timers, or
// listeners so tools/intake/compose.ts --check passes under --permission).
import {createHash} from 'node:crypto'
import {isId} from './wire.ts'

export const V4_EXTENSION_VERSION = 1 as const

export const V4_BOUNDS = Object.freeze({
  maxAssignmentNodes: 64,
  maxRunningLocalSlots: 4,
  maxQueuedRuns: 256,
  maxScheduleRecords: 1000,
  maxCorrectionProjectionsPerTx: 32,
})

export const V4_METHODS = Object.freeze([
  'profiles.discover',
  'routes.bind',
  'runs.quote',
  'runs.start',
  'runs.amend',
  'rooms.post',
  'rooms.advance',
  'connections.begin',
  'connections.complete',
  'connections.revoke',
  'devices.revoke',
  'browser.assign',
  'browser.takeover',
  'evidence.capture',
  'memory.correct',
  'devices.offer',
  'devices.accept',
  'runs.stop',
  'workspace.stop',
  'runs.observe',
  'runs.reconcile',
  'wallet.preview',
  'wallet.confirm',
  'exports.prepare',
  'workspace.erase',
] as const)

export type V4Method = (typeof V4_METHODS)[number]

export const V4_EVENTS = Object.freeze([
  'Proposed',
  'Reserved',
  'Started',
  'InputRequired',
  'EvidenceAdded',
  'VoteSubmitted',
  'Superseded',
  'Waiting',
  'Revoked',
  'CancelRequested',
  'OutcomeUnknown',
  'Reconciled',
  'Completed',
] as const)

export type V4EventType = (typeof V4_EVENTS)[number]

export const V4_REFUSALS = Object.freeze([
  'unsupported',
  'reauth',
  'model_missing',
  'cost_exhausted',
  'canceled',
  'stale_revision',
  'lost_authority',
  'integrity_hold',
  'ambiguous_provider_outcome',
] as const)

export type V4RefusalReason = (typeof V4_REFUSALS)[number]

export const V4_SUPPORTED_FEATURES = Object.freeze([
  'v4.routes',
  'v4.discovery',
  'v4.council',
  'v4.connections',
  'v4.browser',
  'v4.devices',
  'v4.voice',
  'v4.memory',
  'v4.wallet',
  'v4.build',
  'v4.migration',
] as const)

export type V4Feature = (typeof V4_SUPPORTED_FEATURES)[number]

export type V4ErrorCode =
  | 'DENIED'
  | 'STALE'
  | 'CONFLICT'
  | 'EXPIRED'
  | 'UNSUPPORTED'
  | 'BUSY'
  | 'UNAVAILABLE'
  | 'UNKNOWN'
  | 'INVALID'

export interface V4Failure {
  ok: false
  error: {
    code: V4ErrorCode
    reason: V4RefusalReason | 'invalid_envelope' | 'conflict'
    message: string
    recovery?: string
  }
}

export interface V4MutationEnvelope<TPayload = Record<string, unknown>> {
  extensionVersion?: number
  requestId: string
  workspaceId: string
  expectedEpoch: number
  expectedRevision: number
  idempotencyKey: string
  purpose: string
  expiry: number
  method: V4Method
  payload: TPayload
}

export interface V4StopEnvelope {
  extensionVersion?: number
  requestId: string
  workspaceId: string
  expectedEpoch: number
  method: 'runs.stop' | 'workspace.stop'
  scope: string
  priorGeneration: number
  reason: string
  stopAuthority: string
}

export interface V4AcceptedResult<TData = unknown> {
  ok: true
  sequence: number
  revision: number
  operationId: string
  status: string
  evidenceRefs: string[]
  cost: number
  recoverability: 'recoverable' | 'idempotent' | 'held_unknown' | 'terminal'
  data: TData
}

export interface V4HelloRequest {
  extensionVersion: number
  requiredFeatures?: string[]
  optionalFeatures?: string[]
  requiredFields?: string[]
}

export interface V4HelloResponse {
  ok: true
  extensionVersion: 1
  acceptedFeatures: V4Feature[]
  ignoredOptionalFeatures: string[]
}

const METHOD_SET = new Set<string>(V4_METHODS)
const FEATURE_SET = new Set<string>(V4_SUPPORTED_FEATURES)
const KNOWN_ENVELOPE_KEYS = new Set([
  'extensionVersion',
  'requestId',
  'workspaceId',
  'expectedEpoch',
  'expectedRevision',
  'idempotencyKey',
  'purpose',
  'expiry',
  'method',
  'payload',
])
const KNOWN_STOP_KEYS = new Set([
  'extensionVersion',
  'requestId',
  'workspaceId',
  'expectedEpoch',
  'method',
  'scope',
  'priorGeneration',
  'reason',
  'stopAuthority',
])

export function v4Fail(
  code: V4ErrorCode,
  reason: V4RefusalReason | 'invalid_envelope' | 'conflict',
  message: string,
  recovery?: string,
): V4Failure {
  return recovery
    ? {ok: false, error: {code, reason, message, recovery}}
    : {ok: false, error: {code, reason, message}}
}

export function isStableV4Id(value: unknown): value is string {
  return typeof value === 'string' && isId(value)
}

export function isNonEmptyString(value: unknown, maxLength = 2048): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength && !value.includes('\0')
}

export function isSafeNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function canonicalizeV4(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return '[' + value.map((item) => canonicalizeV4(item)).join(',') + ']'
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonicalizeV4(v)).join(',') + '}'
  }
  throw Error('unsupported canonical value')
}

export function canonicalPayloadDigest(value: unknown): string {
  return createHash('sha256').update(canonicalizeV4(value)).digest('hex')
}

export function negotiateV4Extension(request: V4HelloRequest): V4HelloResponse | V4Failure {
  if (!request || typeof request !== 'object') {
    return v4Fail('INVALID', 'invalid_envelope', 'hello request must be an object')
  }
  if (request.extensionVersion !== V4_EXTENSION_VERSION) {
    return v4Fail(
      'UNSUPPORTED',
      'unsupported',
      `unsupported V4 extension version ${String(request.extensionVersion)}; supported version is ${V4_EXTENSION_VERSION}`,
    )
  }
  const required = request.requiredFeatures ?? []
  if (!Array.isArray(required)) {
    return v4Fail('INVALID', 'invalid_envelope', 'requiredFeatures must be an array')
  }
  const acceptedFeatures: V4Feature[] = []
  for (const feature of required) {
    if (typeof feature !== 'string' || !FEATURE_SET.has(feature)) {
      return v4Fail('UNSUPPORTED', 'unsupported', `unsupported required feature: ${String(feature)}`)
    }
    acceptedFeatures.push(feature as V4Feature)
  }
  if (request.requiredFields !== undefined) {
    if (!Array.isArray(request.requiredFields)) {
      return v4Fail('INVALID', 'invalid_envelope', 'requiredFields must be an array')
    }
    for (const field of request.requiredFields) {
      if (typeof field !== 'string' || !KNOWN_ENVELOPE_KEYS.has(field)) {
        return v4Fail('UNSUPPORTED', 'unsupported', `unknown required envelope field: ${String(field)}`)
      }
    }
  }
  const ignoredOptionalFeatures: string[] = []
  for (const feature of request.optionalFeatures ?? []) {
    if (typeof feature === 'string' && FEATURE_SET.has(feature)) {
      if (!acceptedFeatures.includes(feature as V4Feature)) acceptedFeatures.push(feature as V4Feature)
    } else {
      ignoredOptionalFeatures.push(String(feature))
    }
  }
  return {
    ok: true,
    extensionVersion: V4_EXTENSION_VERSION,
    acceptedFeatures,
    ignoredOptionalFeatures,
  }
}

export function validateV4Envelope(
  input: unknown,
  nowMs?: number,
): {ok: true; envelope: V4MutationEnvelope; digest: string} | V4Failure {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return v4Fail('INVALID', 'invalid_envelope', 'envelope must be an object')
  }
  const raw = input as Record<string, unknown>
  for (const key of Object.keys(raw)) {
    if (!KNOWN_ENVELOPE_KEYS.has(key)) {
      return v4Fail('UNSUPPORTED', 'unsupported', `unknown required field in envelope: ${key}`)
    }
  }
  if (raw.extensionVersion !== undefined && raw.extensionVersion !== V4_EXTENSION_VERSION) {
    return v4Fail('UNSUPPORTED', 'unsupported', `unsupported extensionVersion ${String(raw.extensionVersion)}`)
  }
  if (!isStableV4Id(raw.requestId)) return v4Fail('INVALID', 'invalid_envelope', 'requestId must be a stable ASCII ID')
  if (!isStableV4Id(raw.workspaceId)) return v4Fail('INVALID', 'invalid_envelope', 'workspaceId must be a stable ASCII ID')
  if (!isSafeNonNegativeInt(raw.expectedEpoch)) return v4Fail('INVALID', 'invalid_envelope', 'expectedEpoch must be a non-negative integer')
  if (!isSafeNonNegativeInt(raw.expectedRevision)) return v4Fail('INVALID', 'invalid_envelope', 'expectedRevision must be a non-negative integer')
  if (!isStableV4Id(raw.idempotencyKey)) return v4Fail('INVALID', 'invalid_envelope', 'idempotencyKey must be a stable ASCII ID')
  if (!isNonEmptyString(raw.purpose, 256)) return v4Fail('INVALID', 'invalid_envelope', 'purpose must be a non-empty string')
  if (!isSafeNonNegativeInt(raw.expiry) || raw.expiry <= 0) return v4Fail('INVALID', 'invalid_envelope', 'expiry must be a positive epoch timestamp')
  if (typeof raw.method !== 'string' || !METHOD_SET.has(raw.method)) {
    return v4Fail('UNSUPPORTED', 'unsupported', `unsupported method: ${String(raw.method)}`)
  }
  if (!raw.payload || typeof raw.payload !== 'object' || Array.isArray(raw.payload)) {
    return v4Fail('INVALID', 'invalid_envelope', 'payload must be an object')
  }
  if (nowMs !== undefined && nowMs >= raw.expiry) {
    return v4Fail('EXPIRED', 'canceled', 'mutation envelope has expired before admission')
  }
  const payloadCheck = validateV4MethodPayload(raw.method as V4Method, raw.payload as Record<string, unknown>)
  if (!payloadCheck.ok) return payloadCheck

  const envelope: V4MutationEnvelope = {
    extensionVersion: V4_EXTENSION_VERSION,
    requestId: raw.requestId,
    workspaceId: raw.workspaceId,
    expectedEpoch: raw.expectedEpoch,
    expectedRevision: raw.expectedRevision,
    idempotencyKey: raw.idempotencyKey,
    purpose: raw.purpose,
    expiry: raw.expiry,
    method: raw.method as V4Method,
    payload: raw.payload as Record<string, unknown>,
  }
  const digest = canonicalPayloadDigest({
    workspaceId: envelope.workspaceId,
    method: envelope.method,
    purpose: envelope.purpose,
    payload: envelope.payload,
  })
  return {ok: true, envelope, digest}
}

export function validateStopEnvelope(input: unknown): {ok: true; envelope: V4StopEnvelope} | V4Failure {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return v4Fail('INVALID', 'invalid_envelope', 'stop envelope must be an object')
  }
  const raw = input as Record<string, unknown>
  for (const key of Object.keys(raw)) {
    if (!KNOWN_STOP_KEYS.has(key)) {
      return v4Fail('UNSUPPORTED', 'unsupported', `unknown field in stop envelope: ${key}`)
    }
  }
  if (raw.extensionVersion !== undefined && raw.extensionVersion !== V4_EXTENSION_VERSION) {
    return v4Fail('UNSUPPORTED', 'unsupported', 'unsupported extensionVersion')
  }
  if (!isStableV4Id(raw.requestId)) return v4Fail('INVALID', 'invalid_envelope', 'requestId must be a stable ID')
  if (!isStableV4Id(raw.workspaceId)) return v4Fail('INVALID', 'invalid_envelope', 'workspaceId must be a stable ID')
  if (!isSafeNonNegativeInt(raw.expectedEpoch)) return v4Fail('INVALID', 'invalid_envelope', 'expectedEpoch must be a non-negative integer')
  if (raw.method !== 'runs.stop' && raw.method !== 'workspace.stop') {
    return v4Fail('UNSUPPORTED', 'unsupported', 'stop envelope requires runs.stop or workspace.stop')
  }
  if (!isNonEmptyString(raw.scope, 128)) return v4Fail('INVALID', 'invalid_envelope', 'scope required')
  if (!isSafeNonNegativeInt(raw.priorGeneration)) return v4Fail('INVALID', 'invalid_envelope', 'priorGeneration must be a non-negative integer')
  if (!isNonEmptyString(raw.reason, 256)) return v4Fail('INVALID', 'invalid_envelope', 'reason required')
  if (!isNonEmptyString(raw.stopAuthority, 256)) return v4Fail('DENIED', 'lost_authority', 'stopAuthority required')
  return {
    ok: true,
    envelope: {
      extensionVersion: V4_EXTENSION_VERSION,
      requestId: raw.requestId,
      workspaceId: raw.workspaceId,
      expectedEpoch: raw.expectedEpoch,
      method: raw.method,
      scope: raw.scope,
      priorGeneration: raw.priorGeneration,
      reason: raw.reason,
      stopAuthority: raw.stopAuthority,
    },
  }
}

export function validateV4MethodPayload(method: V4Method, payload: Record<string, unknown>): {ok: true} | V4Failure {
  switch (method) {
    case 'profiles.discover':
      if (!isStableV4Id(payload.connectionId)) return v4Fail('INVALID', 'invalid_envelope', 'connectionId required')
      if (!isNonEmptyString(payload.endpointVersion, 128)) return v4Fail('INVALID', 'invalid_envelope', 'endpointVersion required')
      if (payload.requiredCapabilities !== undefined && !Array.isArray(payload.requiredCapabilities)) {
        return v4Fail('INVALID', 'invalid_envelope', 'requiredCapabilities must be an array')
      }
      return {ok: true}

    case 'routes.bind':
      if (!isStableV4Id(payload.agentId)) return v4Fail('INVALID', 'invalid_envelope', 'agentId must be a stable ID')
      if (!isSafeNonNegativeInt(payload.expectedAgentVersion)) return v4Fail('INVALID', 'invalid_envelope', 'expectedAgentVersion required')
      if (!isSafeNonNegativeInt(payload.routeSetVersion)) return v4Fail('INVALID', 'invalid_envelope', 'routeSetVersion required')
      if (!isStableV4Id(payload.stage)) return v4Fail('INVALID', 'invalid_envelope', 'stage must be a stable ID')
      if (!isStableV4Id(payload.profileId)) return v4Fail('INVALID', 'invalid_envelope', 'profileId must be a stable ID')
      if (!isStableV4Id(payload.accountGrantId)) return v4Fail('INVALID', 'invalid_envelope', 'accountGrantId must be a stable ID')
      if (!isNonEmptyString(payload.modelId, 256)) return v4Fail('INVALID', 'invalid_envelope', 'modelId required')
      if (!isSafeNonNegativeInt(payload.ceiling)) return v4Fail('INVALID', 'invalid_envelope', 'ceiling must be integer micro-units')
      return {ok: true}

    case 'runs.quote':
      if (!isStableV4Id(payload.taskRef)) return v4Fail('INVALID', 'invalid_envelope', 'taskRef must be a stable ID')
      if (!isNonEmptyString(payload.mode, 64)) return v4Fail('INVALID', 'invalid_envelope', 'mode required')
      if (!Array.isArray(payload.recipients) || payload.recipients.length === 0) {
        return v4Fail('INVALID', 'invalid_envelope', 'recipients must be a non-empty array')
      }
      if (!payload.recipients.every((id) => isStableV4Id(id))) {
        return v4Fail('INVALID', 'invalid_envelope', 'all recipients must be stable ASCII IDs')
      }
      if (payload.nodes !== undefined && Array.isArray(payload.nodes) && payload.nodes.length > V4_BOUNDS.maxAssignmentNodes) {
        return v4Fail('DENIED', 'unsupported', `assignment exceeds max ${V4_BOUNDS.maxAssignmentNodes} nodes`)
      }
      return {ok: true}

    case 'runs.start':
      if (!isNonEmptyString(payload.quoteHash, 128)) return v4Fail('INVALID', 'invalid_envelope', 'quoteHash required')
      if (!isStableV4Id(payload.reviewRef)) return v4Fail('INVALID', 'invalid_envelope', 'reviewRef must be a stable ID')
      return {ok: true}

    case 'runs.amend':
      if (!isSafeNonNegativeInt(payload.parentRevision)) return v4Fail('INVALID', 'invalid_envelope', 'parentRevision required')
      if (!Array.isArray(payload.patch)) return v4Fail('INVALID', 'invalid_envelope', 'patch array required')
      if (payload.keep !== undefined && !Array.isArray(payload.keep)) return v4Fail('INVALID', 'invalid_envelope', 'keep must be an array')
      return {ok: true}

    case 'rooms.post':
    case 'rooms.advance':
      if (!isStableV4Id(payload.roomId)) return v4Fail('INVALID', 'invalid_envelope', 'roomId must be a stable ID')
      if (!isSafeNonNegativeInt(payload.membershipVersion)) return v4Fail('INVALID', 'invalid_envelope', 'membershipVersion required')
      if (!Array.isArray(payload.intendedRecipientIds) || !payload.intendedRecipientIds.every((id) => isStableV4Id(id))) {
        return v4Fail('INVALID', 'invalid_envelope', 'intendedRecipientIds must contain stable IDs only')
      }
      if (!isStableV4Id(payload.turnId)) return v4Fail('INVALID', 'invalid_envelope', 'turnId must be a stable ID')
      return {ok: true}

    case 'connections.begin':
      if (!isStableV4Id(payload.serviceId)) return v4Fail('INVALID', 'invalid_envelope', 'serviceId must be a stable ID')
      if (!isStableV4Id(payload.intentRef)) return v4Fail('INVALID', 'invalid_envelope', 'intentRef must be a stable ID')
      if (!Array.isArray(payload.scopeIds) || payload.scopeIds.length === 0) {
        return v4Fail('INVALID', 'invalid_envelope', 'scopeIds required')
      }
      return {ok: true}

    case 'connections.complete':
      if (!isStableV4Id(payload.pendingId)) return v4Fail('INVALID', 'invalid_envelope', 'pendingId must be a stable ID')
      return {ok: true}

    case 'connections.revoke':
    case 'devices.revoke':
      if (!isStableV4Id(payload.resourceId)) return v4Fail('INVALID', 'invalid_envelope', 'resourceId must be a stable ID')
      if (!isSafeNonNegativeInt(payload.generation)) return v4Fail('INVALID', 'invalid_envelope', 'generation required')
      return {ok: true}

    case 'browser.assign':
    case 'browser.takeover':
      if (!isNonEmptyString(payload.partitionRef, 128)) return v4Fail('INVALID', 'invalid_envelope', 'partitionRef required')
      if (!isStableV4Id(payload.tabId)) return v4Fail('INVALID', 'invalid_envelope', 'tabId must be a stable ID')
      if (!isSafeNonNegativeInt(payload.navigationVersion)) return v4Fail('INVALID', 'invalid_envelope', 'navigationVersion required')
      if (!isNonEmptyString(payload.operationClass, 64)) return v4Fail('INVALID', 'invalid_envelope', 'operationClass required')
      return {ok: true}

    case 'evidence.capture':
      if (!isStableV4Id(payload.artifactRef)) return v4Fail('INVALID', 'invalid_envelope', 'artifactRef must be a stable ID')
      if (!isNonEmptyString(payload.sourceVersion, 128)) return v4Fail('INVALID', 'invalid_envelope', 'sourceVersion required')
      if (!isNonEmptyString(payload.audience, 64)) return v4Fail('INVALID', 'invalid_envelope', 'audience required')
      return {ok: true}

    case 'memory.correct':
      if (!isStableV4Id(payload.factId)) return v4Fail('INVALID', 'invalid_envelope', 'factId must be a stable ID')
      if (!isSafeNonNegativeInt(payload.priorVersion)) return v4Fail('INVALID', 'invalid_envelope', 'priorVersion required')
      if (!isNonEmptyString(payload.replacementRef, 256)) return v4Fail('INVALID', 'invalid_envelope', 'replacementRef required')
      return {ok: true}

    case 'devices.offer':
    case 'devices.accept':
      if (!isStableV4Id(payload.taskId)) return v4Fail('INVALID', 'invalid_envelope', 'taskId must be a stable ID')
      if (!isStableV4Id(payload.operationId)) return v4Fail('INVALID', 'invalid_envelope', 'operationId must be a stable ID')
      if (!isStableV4Id(payload.targetId)) return v4Fail('INVALID', 'invalid_envelope', 'targetId must be a stable ID')
      if (!isStableV4Id(payload.leaseRef)) return v4Fail('INVALID', 'invalid_envelope', 'leaseRef must be a stable ID')
      if (!isSafeNonNegativeInt(payload.epoch)) return v4Fail('INVALID', 'invalid_envelope', 'epoch required')
      return {ok: true}

    case 'runs.stop':
    case 'workspace.stop':
      if (!isNonEmptyString(payload.scope, 128)) return v4Fail('INVALID', 'invalid_envelope', 'scope required')
      if (!isSafeNonNegativeInt(payload.priorGeneration)) return v4Fail('INVALID', 'invalid_envelope', 'priorGeneration required')
      if (!isNonEmptyString(payload.reason, 256)) return v4Fail('INVALID', 'invalid_envelope', 'reason required')
      return {ok: true}

    case 'runs.observe':
      if (!isSafeNonNegativeInt(payload.afterSequence)) return v4Fail('INVALID', 'invalid_envelope', 'afterSequence required')
      if (!isSafeNonNegativeInt(payload.pageLimit) || payload.pageLimit === 0 || payload.pageLimit > 1000) {
        return v4Fail('INVALID', 'invalid_envelope', 'pageLimit must be 1..1000')
      }
      return {ok: true}

    case 'runs.reconcile':
      if (!isStableV4Id(payload.operationId)) return v4Fail('INVALID', 'invalid_envelope', 'operationId must be a stable ID')
      if (!isNonEmptyString(payload.externalReceiptRef, 256)) return v4Fail('INVALID', 'invalid_envelope', 'externalReceiptRef required')
      return {ok: true}

    case 'wallet.preview':
      if (!isStableV4Id(payload.basketRef)) return v4Fail('INVALID', 'invalid_envelope', 'basketRef must be a stable ID')
      if (!isStableV4Id(payload.sandboxInstrumentRef)) return v4Fail('INVALID', 'invalid_envelope', 'sandboxInstrumentRef must be a stable ID')
      if (!isStableV4Id(payload.merchantRef)) return v4Fail('INVALID', 'invalid_envelope', 'merchantRef must be a stable ID')
      if (!isNonEmptyString(payload.currency, 8)) return v4Fail('INVALID', 'invalid_envelope', 'currency required')
      if (!isSafeNonNegativeInt(payload.minorUnits) || payload.minorUnits <= 0) {
        return v4Fail('INVALID', 'invalid_envelope', 'minorUnits must be a positive integer')
      }
      if (!isSafeNonNegativeInt(payload.taskRevision)) return v4Fail('INVALID', 'invalid_envelope', 'taskRevision required')
      return {ok: true}

    case 'wallet.confirm':
      if (!isStableV4Id(payload.approvalRef)) return v4Fail('INVALID', 'invalid_envelope', 'approvalRef must be a stable ID')
      if (!isNonEmptyString(payload.previewDigest, 128)) return v4Fail('INVALID', 'invalid_envelope', 'previewDigest required')
      return {ok: true}

    case 'exports.prepare':
      if (!isNonEmptyString(payload.selectedScope, 128)) return v4Fail('INVALID', 'invalid_envelope', 'selectedScope required')
      if (!isNonEmptyString(payload.format, 64)) return v4Fail('INVALID', 'invalid_envelope', 'format required')
      return {ok: true}

    case 'workspace.erase':
      if (!isNonEmptyString(payload.backupChoice, 64)) return v4Fail('INVALID', 'invalid_envelope', 'backupChoice required')
      if (!isStableV4Id(payload.freshReviewRef)) return v4Fail('INVALID', 'invalid_envelope', 'freshReviewRef must be a stable ID')
      if (!isSafeNonNegativeInt(payload.workspaceVersion)) return v4Fail('INVALID', 'invalid_envelope', 'workspaceVersion required')
      return {ok: true}
  }
}

export class IdempotencyTable<TOutcome = unknown> {
  #entries = new Map<string, {digest: string; outcome: TOutcome}>()

  lookup(key: string, digest: string): {status: 'miss'} | {status: 'hit'; outcome: TOutcome} | {status: 'conflict'} {
    const existing = this.#entries.get(key)
    if (!existing) return {status: 'miss'}
    if (existing.digest !== digest) return {status: 'conflict'}
    return {status: 'hit', outcome: existing.outcome}
  }

  store(key: string, digest: string, outcome: TOutcome): void {
    const existing = this.#entries.get(key)
    if (existing && existing.digest !== digest) {
      throw Error('idempotency key conflict on store')
    }
    this.#entries.set(key, {digest, outcome})
  }
}
