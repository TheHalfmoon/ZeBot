// XBot Master Plan V4 — Authoritative W05 Extension Coordinator.
// Runs under the single W05 workspace owner profile using a WAL-mode SQLite
// companion database guarded by claimOwner() so existing W05 AUTHORITY_COLUMNS
// HMAC triggers remain undisturbed while every V4 mutation shares one revision
// stream, idempotency table, monotonic stop fence, and tombstone floor.
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {claimOwner} from './store.ts'
import {
  validateV4Envelope,
  validateStopEnvelope,
  v4Fail,
  type V4AcceptedResult,
  type V4EventType,
  type V4Failure,
  type V4MutationEnvelope,
  type V4StopEnvelope,
} from '../../packages/contracts/v4.ts'

export interface V4OwnerOptions {
  directory: string
  workspaceId: string
  ownerKey: string
  profile: string
  epoch?: number
  wallClock?: () => number
}

export interface V4OwnerState {
  workspaceId: string
  epoch: number
  revision: number
  stopGeneration: number
  ownerKey: string
}

export interface V4ObservedEvent {
  seq: number
  workspaceId: string
  revision: number
  operationId: string
  eventType: V4EventType
  cause: string
  evidenceRefs: string[]
  costMicros: number
  recoverability: 'recoverable' | 'idempotent' | 'held_unknown' | 'terminal'
  createdAt: number
}

export interface V4StopResult {
  ok: true
  requestId: string
  scope: string
  generation: number
  deduplicated: boolean
  affectedIds: string[]
  confirmedPeers: string[]
  outstandingPeers: string[]
}

type Row = Record<string, unknown>

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS v4_state (
  workspaceId TEXT PRIMARY KEY,
  epoch INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  stopGeneration INTEGER NOT NULL,
  ownerKey TEXT NOT NULL,
  updatedAt INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS v4_idempotency (
  workspaceId TEXT NOT NULL,
  idempotencyKey TEXT NOT NULL,
  method TEXT NOT NULL,
  requestDigest TEXT NOT NULL,
  outcomeJson TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  createdAt INTEGER NOT NULL,
  PRIMARY KEY (workspaceId, idempotencyKey)
) STRICT;

CREATE TABLE IF NOT EXISTS v4_stop_requests (
  workspaceId TEXT NOT NULL,
  requestId TEXT NOT NULL,
  scope TEXT NOT NULL,
  generation INTEGER NOT NULL,
  affectedJson TEXT NOT NULL,
  confirmedJson TEXT NOT NULL,
  outstandingJson TEXT NOT NULL,
  reason TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  PRIMARY KEY (workspaceId, requestId)
) STRICT;

CREATE TABLE IF NOT EXISTS v4_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  workspaceId TEXT NOT NULL,
  revision INTEGER NOT NULL,
  operationId TEXT NOT NULL,
  eventType TEXT NOT NULL,
  cause TEXT NOT NULL,
  evidenceRefsJson TEXT NOT NULL,
  costMicros INTEGER NOT NULL,
  recoverability TEXT NOT NULL,
  createdAt INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS v4_route_bindings (
  bindingId TEXT PRIMARY KEY,
  workspaceId TEXT NOT NULL,
  agentId TEXT NOT NULL,
  agentVersion INTEGER NOT NULL,
  routeSetVersion INTEGER NOT NULL,
  stage TEXT NOT NULL,
  profileId TEXT NOT NULL,
  accountGrantId TEXT NOT NULL,
  grantGeneration INTEGER NOT NULL,
  modelId TEXT NOT NULL,
  modelRevision TEXT NOT NULL,
  ceilingMicros INTEGER NOT NULL,
  active INTEGER NOT NULL,
  createdAt INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS v4_room_projections (
  workspaceId TEXT NOT NULL,
  roomId TEXT NOT NULL,
  seq INTEGER NOT NULL,
  postId TEXT NOT NULL,
  revision INTEGER NOT NULL,
  senderId TEXT NOT NULL,
  recipientsJson TEXT NOT NULL,
  visibility TEXT NOT NULL,
  turnId TEXT NOT NULL,
  bodyHash TEXT NOT NULL,
  bodyJson TEXT NOT NULL,
  migratedFrom TEXT,
  createdAt INTEGER NOT NULL,
  PRIMARY KEY (workspaceId, roomId, seq)
) STRICT;

CREATE TABLE IF NOT EXISTS v4_migration_cursors (
  workspaceId TEXT NOT NULL,
  migrationId TEXT NOT NULL,
  sourceGeneration INTEGER NOT NULL,
  lastSeq INTEGER NOT NULL,
  schemaVersion INTEGER NOT NULL,
  epoch INTEGER NOT NULL,
  rollingDigest TEXT NOT NULL,
  state TEXT NOT NULL,
  activatedAt INTEGER,
  PRIMARY KEY (workspaceId, migrationId)
) STRICT;

CREATE TABLE IF NOT EXISTS v4_tombstones (
  workspaceId TEXT NOT NULL,
  objectId TEXT NOT NULL,
  generation INTEGER NOT NULL,
  scope TEXT NOT NULL,
  reason TEXT NOT NULL,
  createdAt INTEGER NOT NULL,
  PRIMARY KEY (workspaceId, objectId)
) STRICT;

CREATE TABLE IF NOT EXISTS v4_pending_connections (
  pendingId TEXT PRIMARY KEY,
  workspaceId TEXT NOT NULL,
  serviceId TEXT NOT NULL,
  stateNonce TEXT NOT NULL,
  pkceDigest TEXT NOT NULL,
  subjectHint TEXT,
  agentId TEXT NOT NULL,
  operationClass TEXT NOT NULL,
  taskId TEXT NOT NULL,
  taskRevision INTEGER NOT NULL,
  transferPreviewDigest TEXT NOT NULL,
  returnSurface TEXT NOT NULL,
  scopesJson TEXT NOT NULL,
  expiresAt INTEGER NOT NULL,
  status TEXT NOT NULL,
  resultJson TEXT,
  createdAt INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS v4_device_offers (
  offerId TEXT PRIMARY KEY,
  workspaceId TEXT NOT NULL,
  taskId TEXT NOT NULL,
  operationId TEXT NOT NULL,
  targetInstallationId TEXT NOT NULL,
  leaseRef TEXT NOT NULL,
  epoch INTEGER NOT NULL,
  grantGeneration INTEGER NOT NULL,
  capabilityVersion INTEGER NOT NULL,
  deadline INTEGER NOT NULL,
  proofDigest TEXT NOT NULL,
  status TEXT NOT NULL,
  acceptRequestId TEXT,
  receiptJson TEXT,
  createdAt INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS v4_wallet_previews (
  previewId TEXT PRIMARY KEY,
  workspaceId TEXT NOT NULL,
  previewDigest TEXT NOT NULL,
  basketJson TEXT NOT NULL,
  instrumentRef TEXT NOT NULL,
  merchantRef TEXT NOT NULL,
  currency TEXT NOT NULL,
  minorUnits INTEGER NOT NULL,
  taskRevision INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL,
  status TEXT NOT NULL,
  confirmRequestId TEXT,
  receiptJson TEXT,
  createdAt INTEGER NOT NULL
) STRICT;
`

export class V4OwnerExtension {
  readonly db: DatabaseSync
  readonly workspaceId: string
  readonly ownerKey: string
  readonly databasePath: string
  #releaseLock: () => void
  #clock: () => number
  #closed = false

  constructor(options: V4OwnerOptions) {
    const dir = resolve(options.directory)
    mkdirSync(dir, {recursive: true})
    this.#releaseLock = claimOwner(dir, options.profile, 'v4-owner')
    this.workspaceId = options.workspaceId
    this.ownerKey = options.ownerKey
    this.#clock = options.wallClock ?? (() => Date.now())
    this.databasePath = join(dir, 'xbot-v4.sqlite')
    this.db = new DatabaseSync(this.databasePath, {allowExtension: false})
    try {
      this.db.exec('PRAGMA busy_timeout=250; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;')
      this.db.exec(SCHEMA_SQL)
      const initialEpoch = options.epoch ?? 7
      const existing = this.db.prepare('SELECT workspaceId, epoch, revision, stopGeneration, ownerKey FROM v4_state WHERE workspaceId=?').get(this.workspaceId) as Row | undefined
      if (!existing) {
        this.db.prepare('INSERT INTO v4_state(workspaceId, epoch, revision, stopGeneration, ownerKey, updatedAt) VALUES (?, ?, 0, 0, ?, ?)')
          .run(this.workspaceId, initialEpoch, this.ownerKey, this.#clock())
      } else if (options.epoch !== undefined && Number(options.epoch) > Number(existing.epoch)) {
        this.db.prepare('UPDATE v4_state SET epoch=?, ownerKey=?, updatedAt=? WHERE workspaceId=?')
          .run(options.epoch, this.ownerKey, this.#clock(), this.workspaceId)
      }
    } catch (error) {
      this.close()
      throw error
    }
  }

  close(): void {
    if (this.#closed) return
    this.#closed = true
    try {
      if (this.db.isOpen) this.db.close()
    } finally {
      this.#releaseLock()
    }
  }

  state(): V4OwnerState {
    const row = this.db.prepare('SELECT workspaceId, epoch, revision, stopGeneration, ownerKey FROM v4_state WHERE workspaceId=?').get(this.workspaceId) as Row | undefined
    if (!row) throw Error('missing v4 owner state')
    return {
      workspaceId: String(row.workspaceId),
      epoch: Number(row.epoch),
      revision: Number(row.revision),
      stopGeneration: Number(row.stopGeneration),
      ownerKey: String(row.ownerKey),
    }
  }

  advanceEpoch(nextEpoch: number, nextOwnerKey = this.ownerKey): V4OwnerState {
    const current = this.state()
    if (!Number.isSafeInteger(nextEpoch) || nextEpoch <= current.epoch) {
      throw Error('epoch must strictly increase')
    }
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('UPDATE v4_state SET epoch=?, ownerKey=?, updatedAt=? WHERE workspaceId=?')
        .run(nextEpoch, nextOwnerKey, this.#clock(), this.workspaceId)
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
    return this.state()
  }

  executeMutation<TPayload, TData>(
    rawEnvelope: V4MutationEnvelope<TPayload>,
    handler: (ctx: {
      db: DatabaseSync
      envelope: V4MutationEnvelope<TPayload>
      state: V4OwnerState
      nextRevision: number
      now: number
    }) =>
      | {
          ok: true
          operationId: string
          status: string
          eventType: V4EventType
          evidenceRefs?: string[]
          cost?: number
          recoverability?: 'recoverable' | 'idempotent' | 'held_unknown' | 'terminal'
          data: TData
        }
      | V4Failure,
  ): V4AcceptedResult<TData> | V4Failure {
    const now = this.#clock()
    const parsed = validateV4Envelope(rawEnvelope, now)
    if (!parsed.ok) return parsed
    const {envelope, digest} = parsed
    if (envelope.workspaceId !== this.workspaceId) {
      return v4Fail('DENIED', 'lost_authority', 'workspaceId does not match owner')
    }

    this.db.exec('BEGIN IMMEDIATE')
    try {
      const prior = this.db
        .prepare('SELECT requestDigest, outcomeJson FROM v4_idempotency WHERE workspaceId=? AND idempotencyKey=?')
        .get(this.workspaceId, envelope.idempotencyKey) as Row | undefined
      if (prior) {
        this.db.exec('ROLLBACK')
        if (String(prior.requestDigest) !== digest) {
          return v4Fail('CONFLICT', 'conflict', 'idempotencyKey reused with different canonical payload')
        }
        return JSON.parse(String(prior.outcomeJson)) as V4AcceptedResult<TData>
      }

      const current = this.state()
      if (envelope.expectedEpoch !== current.epoch) {
        this.db.exec('ROLLBACK')
        return v4Fail('STALE', 'lost_authority', `expected epoch ${envelope.expectedEpoch} does not match owner epoch ${current.epoch}`)
      }
      if (envelope.expectedRevision !== current.revision) {
        this.db.exec('ROLLBACK')
        return v4Fail('STALE', 'stale_revision', `expected revision ${envelope.expectedRevision} does not match current revision ${current.revision}`)
      }

      const nextRevision = current.revision + 1
      const handled = handler({
        db: this.db,
        envelope: envelope as V4MutationEnvelope<TPayload>,
        state: current,
        nextRevision,
        now,
      })
      if (!handled.ok) {
        this.db.exec('ROLLBACK')
        return handled
      }

      const evidenceRefs = handled.evidenceRefs ?? []
      const cost = handled.cost ?? 0
      const recoverability = handled.recoverability ?? 'recoverable'

      this.db.prepare('UPDATE v4_state SET revision=?, updatedAt=? WHERE workspaceId=?')
        .run(nextRevision, now, this.workspaceId)

      const inserted = this.db
        .prepare(
          'INSERT INTO v4_events(workspaceId, revision, operationId, eventType, cause, evidenceRefsJson, costMicros, recoverability, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          this.workspaceId,
          nextRevision,
          handled.operationId,
          handled.eventType,
          envelope.method,
          JSON.stringify(evidenceRefs),
          cost,
          recoverability,
          now,
        )
      const seq = Number(inserted.lastInsertRowid)
      const result: V4AcceptedResult<TData> = {
        ok: true,
        sequence: seq,
        revision: nextRevision,
        operationId: handled.operationId,
        status: handled.status,
        evidenceRefs,
        cost,
        recoverability,
        data: handled.data,
      }
      this.db
        .prepare(
          'INSERT INTO v4_idempotency(workspaceId, idempotencyKey, method, requestDigest, outcomeJson, sequence, revision, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(this.workspaceId, envelope.idempotencyKey, envelope.method, digest, JSON.stringify(result), seq, nextRevision, now)

      this.db.exec('COMMIT')
      return result
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  /**
   * Monotonic emergency stop per API-CONTRACTS.md:
   * Deduplicate by requestId BEFORE reading priorGeneration.
   * Never downgrade a newer fence. Reject stale epoch against new owner.
   */
  emergencyStop(
    rawEnvelope: V4StopEnvelope,
    targets: {affectedIds: string[]; confirmedPeers: string[]; outstandingPeers: string[]},
  ): V4StopResult | V4Failure {
    const parsed = validateStopEnvelope(rawEnvelope)
    if (!parsed.ok) return parsed
    const {envelope} = parsed
    if (envelope.workspaceId !== this.workspaceId) {
      return v4Fail('DENIED', 'lost_authority', 'workspaceId does not match owner')
    }
    const now = this.#clock()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      // Deduplicate by stop requestId BEFORE evaluating priorGeneration.
      const existing = this.db
        .prepare('SELECT scope, generation, affectedJson, confirmedJson, outstandingJson FROM v4_stop_requests WHERE workspaceId=? AND requestId=?')
        .get(this.workspaceId, envelope.requestId) as Row | undefined
      if (existing) {
        this.db.exec('ROLLBACK')
        return {
          ok: true,
          requestId: envelope.requestId,
          scope: String(existing.scope),
          generation: Number(existing.generation),
          deduplicated: true,
          affectedIds: JSON.parse(String(existing.affectedJson)) as string[],
          confirmedPeers: JSON.parse(String(existing.confirmedJson)) as string[],
          outstandingPeers: JSON.parse(String(existing.outstandingJson)) as string[],
        }
      }

      const current = this.state()
      if (envelope.expectedEpoch !== current.epoch) {
        this.db.exec('ROLLBACK')
        return v4Fail('STALE', 'lost_authority', `stale stop epoch ${envelope.expectedEpoch}; current owner epoch is ${current.epoch}`)
      }

      // Strictly monotonic: never downgrade a newer stopGeneration.
      const nextGeneration = Math.max(current.stopGeneration, envelope.priorGeneration) + 1
      const nextRevision = current.revision + 1
      this.db
        .prepare('UPDATE v4_state SET stopGeneration=?, revision=?, updatedAt=? WHERE workspaceId=?')
        .run(nextGeneration, nextRevision, now, this.workspaceId)

      this.db
        .prepare(
          'INSERT INTO v4_stop_requests(workspaceId, requestId, scope, generation, affectedJson, confirmedJson, outstandingJson, reason, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          this.workspaceId,
          envelope.requestId,
          envelope.scope,
          nextGeneration,
          JSON.stringify(targets.affectedIds),
          JSON.stringify(targets.confirmedPeers),
          JSON.stringify(targets.outstandingPeers),
          envelope.reason,
          now,
        )

      this.db
        .prepare(
          'INSERT INTO v4_events(workspaceId, revision, operationId, eventType, cause, evidenceRefsJson, costMicros, recoverability, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
        )
        .run(
          this.workspaceId,
          nextRevision,
          envelope.requestId,
          'CancelRequested',
          envelope.method,
          JSON.stringify(targets.affectedIds),
          'idempotent',
          now,
        )

      this.db.exec('COMMIT')
      return {
        ok: true,
        requestId: envelope.requestId,
        scope: envelope.scope,
        generation: nextGeneration,
        deduplicated: false,
        affectedIds: [...targets.affectedIds],
        confirmedPeers: [...targets.confirmedPeers],
        outstandingPeers: [...targets.outstandingPeers],
      }
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  observeEvents(options: {afterSequence: number; pageLimit: number}): {
    events: V4ObservedEvent[]
    latestSequence: number
    revision: number
    stopGeneration: number
    gapDetected: boolean
  } {
    const current = this.state()
    const rows = this.db
      .prepare(
        'SELECT seq, workspaceId, revision, operationId, eventType, cause, evidenceRefsJson, costMicros, recoverability, createdAt FROM v4_events WHERE workspaceId=? AND seq>? ORDER BY seq ASC LIMIT ?',
      )
      .all(this.workspaceId, options.afterSequence, options.pageLimit) as Row[]
    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS latest FROM v4_events WHERE workspaceId=?')
      .get(this.workspaceId) as Row
    const latestSequence = Number(maxRow.latest)
    const events: V4ObservedEvent[] = rows.map((row) => ({
      seq: Number(row.seq),
      workspaceId: String(row.workspaceId),
      revision: Number(row.revision),
      operationId: String(row.operationId),
      eventType: String(row.eventType) as V4EventType,
      cause: String(row.cause),
      evidenceRefs: JSON.parse(String(row.evidenceRefsJson)) as string[],
      costMicros: Number(row.costMicros),
      recoverability: String(row.recoverability) as V4ObservedEvent['recoverability'],
      createdAt: Number(row.createdAt),
    }))
    let gapDetected = options.afterSequence > latestSequence
    for (let i = 1; i < events.length; i++) {
      if (events[i]!.seq !== events[i - 1]!.seq + 1) gapDetected = true
    }
    return {
      events,
      latestSequence,
      revision: current.revision,
      stopGeneration: current.stopGeneration,
      gapDetected,
    }
  }

  recordTombstone(objectId: string, generation: number, scope: string, reason: string): void {
    const now = this.#clock()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db
        .prepare(
          'INSERT INTO v4_tombstones(workspaceId, objectId, generation, scope, reason, createdAt) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(workspaceId, objectId) DO UPDATE SET generation=MAX(v4_tombstones.generation, excluded.generation), reason=excluded.reason, createdAt=excluded.createdAt',
        )
        .run(this.workspaceId, objectId, generation, scope, reason, now)
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  tombstoneFloor(objectId: string): number | null {
    const row = this.db
      .prepare('SELECT generation FROM v4_tombstones WHERE workspaceId=? AND objectId=?')
      .get(this.workspaceId, objectId) as Row | undefined
    return row ? Number(row.generation) : null
  }
}

export function openV4OwnerExtension(options: V4OwnerOptions): V4OwnerExtension {
  return new V4OwnerExtension(options)
}
