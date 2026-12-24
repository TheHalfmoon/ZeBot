// W05 durable owner and journal.
// One local owner per profile routes every durable mutation through one SQLite
// writer. Inbox, run, event, command receipt, effect and outbox changes commit
// in one BEGIN IMMEDIATE transaction. Sent effects without a receipt become
// held and are never resent automatically.
//
// Copy-first sources: C14 EffectOutbox (consumer.ts), C15 CommandReceiptStore
// (command receipts below), C16 RunReceiptReconciler (reader.ts), C75
// nodeSqliteClient (store.ts). C18 Orcel jobs and C35 LangGraph retry are
// reference only and are not imported. Inherited T3 Code MIT notice:
// apps/owner/notices/T3-Code-LICENSE.txt.
import {createHash, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto'
import {basename, dirname, join, resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync, existsSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync, openSync, fsyncSync, closeSync, statSync} from 'node:fs'
import {compose} from '../../tools/intake/compose.ts'
import {feature_contracts, feature_policy} from './features.generated.ts'
import {
  Store, Witness, SCHEMA_VERSION, claimOwner, sha256, witnessFiles, isInside, restoreFile,
  type WitnessRecord,
} from './store.ts'
import {Reader, eventHash} from './reader.ts'
import {
  CLAIM_MS, EXECUTOR_PERMIT_MS, MAX_OUTSTANDING_ADAPTER_REQUESTS, PRIORITY,
  holdSentWithoutReceipt, releaseExpiredUnsentClaims, outstandingRequests, classifyEvidence,
  type Evidence,
} from './consumer.ts'

export {SCHEMA_VERSION, witnessFiles}
export {Reader} from './reader.ts'

export type ErrorCode = 'DENIED' | 'STALE' | 'CONFLICT' | 'EXPIRED' | 'UNSUPPORTED' | 'BUSY' | 'UNAVAILABLE' | 'UNKNOWN' | 'INVALID'
type Failure = {ok: false; error: {code: ErrorCode; recovery?: string}}
type Row = Record<string, unknown>

const ID = /^[A-Za-z0-9_-]{1,128}$/
export const MAX_READY_RUNS = 256
const READY_STATES = "('accepted', 'planning', 'awaiting decision', 'queued', 'running', 'checking', 'paused')"
const INITIAL_EPOCH = 7

function fail(code: ErrorCode, recovery?: string): Failure {
  return recovery ? {ok: false, error: {code, recovery}} : {ok: false, error: {code}}
}

// The composed contract and policy features are loaded through the generated imports.
const contractFeature = feature_contracts()
const policyFeature = feature_policy()

function validId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value) && contractFeature.isId(value)
}

export const composedFeatures = {
  contracts: typeof contractFeature.decodeMessage === 'function' && contractFeature.ERROR_CODES.includes('UNKNOWN'),
  policy: typeof policyFeature === 'function',
}

function personalDataEnabled(): boolean {
  try {
    const file = new URL('../../tools/intake/toolchains.json', import.meta.url)
    const config = JSON.parse(readFileSync(file, 'utf8')) as {personalData?: {enabled?: boolean}}
    return config.personalData?.enabled === true
  } catch {
    return false
  }
}

export interface OwnerOptions {
  database: string
  witnessDirectory: string
  workspace: string
  ownerKey: string
  profile: string
  wallClock?: () => number
  personalData?: boolean
  migrationFault?: string
  fault?: string
  /** Principals that may be enrolled as compensation approvers. */
  approvers?: string[]
  /**
   * Credential of each configured approver. An approval is accepted only when
   * the request carries the credential of the named approver.
   */
  approverCredentials?: Record<string, string>
}

export interface SubmitRequest {
  /** Private inbox commands record a decision only and cannot run effects. */
  decisionId?: string
  principal: string
  channel: string
  originalId: string
  commandId: string
  content: string
  run: string
}

export interface EffectRequest {
  id?: string
  run: string
  step: string
  rev: number
  businessKey: string
  executor: string
  actionHash: string
  grantRef: string
  budget?: string
  amount?: number
}

export interface GrantRequest {
  id: string
  subject: string
  scopeRef: string
  version: number
  device: string
  expires: number
}

export interface OccurrenceRequest {
  occurrenceId?: string
  schedule: string
  slot: string
  zone: string
  localTime: string
  dueAt: number
  deadline: number
  epoch: number
  ownerKey: string
}

export interface ExecutorReply {
  acknowledged: boolean
  receipt?: {source: string; receiptRef: string; digest: string; disposition: string}
}

export interface ReceiptRequest {
  effect: string
  attempt: number
  source: string
  receiptRef: string
  digest: string
  disposition: string
}

type Executor = (effect: {id: string; attempt: number; businessKey: string; permitUntil: number}) => ExecutorReply | void

const FEATURES: Record<string, string[]> = {'@zebot/contracts': [], '@zebot/policy': []}
const VERIFIED_FEATURES = ['@zebot/contracts', '@zebot/policy']

/** Static factory imports derived from the completed, permitted feature list. */
export function generateFeatures(requested: string[] = VERIFIED_FEATURES): string {
  return compose(FEATURES, requested, VERIFIED_FEATURES)
}

function readableDatabase(path: string): boolean {
  if (!existsSync(path)) return false
  try {
    const probe = new DatabaseSync(path, {readOnly: true})
    try {
      const check = probe.prepare('PRAGMA quick_check').get() as {quick_check?: string} | undefined
      const version = probe.prepare('PRAGMA user_version').get() as {user_version?: number} | undefined
      return check?.quick_check === 'ok' && Number(version?.user_version) >= 1
    } finally {
      probe.close()
    }
  } catch {
    return false
  }
}

function syncFile(path: string): void {
  const fd = openSync(path, 'r+')
  try { fsyncSync(fd) } finally { closeSync(fd) }
}

function removeDatabaseFiles(path: string): void {
  for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, {force: true})
}

/**
 * Recover a restoration interrupted by a crash. While a replacement is in
 * progress, the marker names the saved copy of the previous live database.
 * An unreadable live database is replaced by that copy. Any interrupted
 * restoration leaves the owner requiring reconciliation. Leftover staging
 * and previous files are removed afterwards.
 */
function recoverInterruptedRestore(database: string, interruptedMarker: string): boolean {
  const directory = dirname(database)
  const name = basename(database)
  const marker = `${database}.restore-state.json`
  const entries = existsSync(directory) ? readdirSync(directory) : []
  const leftovers = entries.filter((entry) => entry.startsWith(`${name}.restore-`) || entry.startsWith(`${name}.previous-`))
  if (leftovers.length === 0 && !existsSync(marker)) return false
  let interrupted = existsSync(marker)
  let previousFiles = leftovers.filter((entry) => entry.startsWith(`${name}.previous-`) && entry.endsWith('.sqlite'))
  if (existsSync(marker)) {
    let recorded: {previous?: unknown; phase?: unknown} = {}
    try { recorded = JSON.parse(readFileSync(marker, 'utf8')) } catch { recorded = {} }
    const previousName = typeof recorded.previous === 'string' ? recorded.previous : ''
    if (previousName && basename(previousName) === previousName && previousName.startsWith(`${name}.previous-`)) {
      previousFiles = [previousName]
    }
    if (!readableDatabase(database)) {
      const previous = previousFiles.map((entry) => join(directory, entry)).find((path) => readableDatabase(path))
      if (!previous) throw Error('interrupted restoration left the database unreadable and no readable previous copy exists; operator recovery is required')
      for (const suffix of ['-wal', '-shm']) rmSync(database + suffix, {force: true})
      copyFileSync(previous, `${database}.recovering`)
      syncFile(`${database}.recovering`)
      renameSync(`${database}.recovering`, database)
    }
  } else if (!readableDatabase(database)) {
    const previous = previousFiles.map((entry) => join(directory, entry)).find((path) => readableDatabase(path))
    if (previous) {
      interrupted = true
      for (const suffix of ['-wal', '-shm']) rmSync(database + suffix, {force: true})
      copyFileSync(previous, `${database}.recovering`)
      syncFile(`${database}.recovering`)
      renameSync(`${database}.recovering`, database)
    }
  }
  if (interrupted) {
    // Persist the interruption beside the protected witness before removing the
    // restoration marker, so a crash during cleanup cannot lose the requirement
    // for reconciliation.
    writeFileSync(interruptedMarker, JSON.stringify({reason: 'restoration was interrupted', at: Date.now()}))
    syncFile(interruptedMarker)
  }
  for (const entry of leftovers) {
    if (entry === basename(marker)) continue
    removeDatabaseFiles(join(directory, entry))
  }
  rmSync(marker, {force: true})
  rmSync(`${database}.recovering`, {force: true})
  return interrupted
}

function sameFile(left: string, right: string): boolean {
  try {
    // File identifiers on NTFS can exceed the exact range of JavaScript numbers.
    const a = statSync(left, {bigint: true})
    const b = statSync(right, {bigint: true})
    return a.ino !== 0n && a.ino === b.ino && a.dev === b.dev
  } catch {
    return false
  }
}

export function openOwner(options: OwnerOptions) {
  if (options.personalData === true || personalDataEnabled()) {
    throw Error('personal data requires a qualified encrypted driver and WAL/restore proof; only synthetic data is enabled')
  }
  for (const [name, value] of Object.entries({workspace: options.workspace, ownerKey: options.ownerKey, profile: options.profile})) {
    if (!validId(value)) throw Error(`invalid ${name}`)
  }
  const database = resolve(options.database)
  const witnessDirectory = resolve(options.witnessDirectory)
  if (isInside(witnessDirectory, dirname(database))) throw Error('the continuity witness must be outside the database directory')
  const releaseDatabase = claimOwner(dirname(database), options.profile)
  let releaseWitness: () => void
  try {
    releaseWitness = claimOwner(witnessDirectory, options.profile, 'witness-owner')
  } catch (error) {
    releaseDatabase()
    throw error
  }
  const release = () => {
    releaseWitness()
    releaseDatabase()
  }
  const witness = new Witness(witnessDirectory)
  // A key left behind without its witness record is not a fresh installation.
  const witnessInitiallyAbsent = !witness.exists()
  witness.initializeKey()
  const accumulatorKey = () => witness.keyBytes() ?? randomBytes(32)
  let store: Store
  let interruptedRestore = false
  try {
    interruptedRestore = recoverInterruptedRestore(database, join(witnessDirectory, `restore-interrupted-${options.profile.replace(/[^A-Za-z0-9_-]/g, '_')}.json`))
    store = new Store({database, migrationFault: options.migrationFault, accumulatorKey: accumulatorKey()})
  } catch (error) {
    release()
    throw error
  }
  const wall = options.wallClock ?? (() => Date.now())
  let closed = false
  let continuityState: 'established' | 'reconciliation-required' = 'established'
  let continuityReason = ''
  let witnessTime = 0
  let admissionStopped = false
  let sharedPolicyGate: Record<string, unknown> | undefined

  const workspaceRow = () => store.get('SELECT * FROM workspace WHERE id = ?', options.workspace) as Row

  const existing = store.get('SELECT * FROM workspace WHERE id = ?', options.workspace)
  const anyWorkspace = store.count('workspace')
  if (!existing && anyWorkspace > 0) {
    store.close()
    release()
    throw Error('database belongs to a different workspace')
  }
  const fresh = !existing
  if (fresh) {
    store.transaction(() => {
      store.run(`INSERT INTO workspace(id, ownerKey, epoch, seq, fence, schemaVersion, keyVersion, stopGeneration,
        profile, highWaterTime, authoritySeq, admission, storageMode) VALUES (?, ?, ?, 0, 0, ?, 1, 0, ?, ?, 0, 1, 'synthetic')`,
      options.workspace, options.ownerKey, INITIAL_EPOCH, SCHEMA_VERSION, options.profile, Math.max(0, wall()))
    })
  }
  if (existing && (existing.profile !== options.profile || existing.ownerKey !== options.ownerKey)) {
    store.close()
    release()
    throw Error('database is bound to a different owner or profile')
  }

  function quarantine(reason: string) {
    continuityState = 'reconciliation-required'
    continuityReason = reason
  }

  function witnessSnapshot(phase: 'final' | 'pending', previous?: {digest: string; seq: number}): WitnessRecord {
    const row = workspaceRow()
    const holds = store.all("SELECT id FROM effect WHERE state IN ('sent', 'received', 'held') ORDER BY id").map((item) => String(item.id))
    const consumed = Number(store.get('SELECT coalesce(max(attempt), 0) AS n FROM effect')?.n ?? 0)
    const deletion = Number(store.get('SELECT coalesce(max(seq), 0) AS n FROM tombstone')?.n ?? 0)
    const record: WitnessRecord = {
      version: 1,
      workspace: options.workspace,
      profile: options.profile,
      phase,
      authoritySeq: Number(row.authoritySeq),
      dbSeq: Number(row.seq),
      digest: store.authorityDigest(),
      highestEpoch: Number(row.epoch),
      fence: Number(row.fence),
      highestTime: Number(row.highWaterTime),
      consumedWatermark: consumed,
      pendingHolds: holds,
      deletionFloor: deletion,
      database: database.toLowerCase(),
    }
    if (phase === 'pending' && previous) {
      record.previousDigest = previous.digest
      record.previousSeq = previous.seq
    }
    return record
  }

  function checkContinuity(): void {
    const row = workspaceRow()
    const read = witness.read()
    if (!read.ok) {
      if (fresh && witnessInitiallyAbsent) {
        witness.initializeKey()
        witness.write(witnessSnapshot('final'))
        return
      }
      quarantine(read.reason)
      return
    }
    const record = read.record
    witnessTime = Math.max(witnessTime, record.highestTime)
    if (record.workspace !== options.workspace || record.profile !== options.profile) {
      quarantine('witness belongs to another workspace or profile')
      return
    }
    if (record.database !== database.toLowerCase()) {
      quarantine('witness is bound to a different database file')
      return
    }
    if (!store.accumulatorMatches()) {
      quarantine('stored authority accumulator does not match the database contents')
      return
    }
    const reader = new Reader(database)
    try {
      if (!reader.verifyJournal().ok) {
        quarantine('event journal hash chain is broken')
        return
      }
    } finally {
      reader.close()
    }
    const digest = store.authorityDigest()
    if (record.highestEpoch > Number(row.epoch) || record.fence > Number(row.fence)) {
      quarantine('database is older than the protected fence')
      return
    }
    if (record.highestTime > Number(row.highWaterTime)) {
      quarantine('database time high-water mark is older than the protected witness')
      return
    }
    if (record.phase === 'pending') {
      if (record.previousDigest === digest && record.previousSeq === Number(row.authoritySeq)) {
        // The pending transition never reached the database commit.
        // The pending record carries the intended committed digest and sequence,
        // so restore the previous digest and sequence that the database still holds.
        const restored: WitnessRecord = {
          ...record,
          phase: 'final',
          digest: record.previousDigest,
          authoritySeq: record.previousSeq,
          dbSeq: Number(row.seq),
          highestTime: Math.max(record.highestTime, Number(row.highWaterTime)),
        }
        delete restored.previousDigest
        delete restored.previousSeq
        witness.write(restored)
        return
      }
      if (record.digest === digest && record.authoritySeq === Number(row.authoritySeq)) {
        witness.write({...record, phase: 'final'})
        return
      }
      quarantine('pending protected transition does not match the database')
      return
    }
    if (record.authoritySeq > Number(row.authoritySeq)) {
      quarantine('database was restored from an older snapshot')
      return
    }
    if (record.authoritySeq !== Number(row.authoritySeq) || record.digest !== digest) {
      quarantine('protected authority state does not match the database')
      return
    }
  }

  checkContinuity()

  function observeTime(): number {
    const now = Math.max(0, Math.floor(wall()))
    const row = workspaceRow()
    const high = Math.max(Number(row.highWaterTime), witnessTime)
    if (continuityState === 'established' && now > high) {
      store.run('UPDATE workspace SET highWaterTime = ? WHERE id = ?', now, options.workspace)
      if (witness.read().ok) {
        const current = witness.read()
        if (current.ok && current.record.phase === 'final') witness.write({...current.record, highestTime: now})
      }
      witnessTime = now
      return now
    }
    return Math.max(now, high)
  }

  /** Durable mutation with the protected transition written before the commit. */
  /** Compare the protected witness with the database immediately before a mutation or consume. */
  function continuityStillHolds(): boolean {
    if (continuityState !== 'established') return false
    const current = witness.read()
    const row = workspaceRow()
    if (!current.ok || current.record.phase !== 'final'
      || current.record.database !== database.toLowerCase()
      || current.record.authoritySeq !== Number(row.authoritySeq)
      || current.record.digest !== store.authorityDigest()
      || current.record.highestTime > Number(row.highWaterTime)
      || current.record.highestEpoch > Number(row.epoch)
      || current.record.fence > Number(row.fence)) {
      quarantine(current.ok ? 'protected witness changed since this owner last wrote it' : current.reason)
      return false
    }
    return true
  }

  function mutate<T>(body: () => T, fault?: string): T {
    if (continuityState === 'established') continuityStillHolds()
    if (continuityState !== 'established') return store.transaction(body, fault === 'before-commit' || fault === 'after-commit' ? fault : undefined)
    const before = witnessSnapshot('final')
    const pending = witnessSnapshot('pending', {digest: before.digest, seq: before.authoritySeq})
    witness.write(pending)
    let result: T
    try {
      result = store.transaction(() => {
        const value = body()
        store.run('UPDATE workspace SET authoritySeq = authoritySeq + 1 WHERE id = ?', options.workspace)
        // Record the intended committed state in the pending witness before the
        // commit, so recovery can distinguish that state from any other content.
        witness.write({...pending, digest: store.authorityDigest(), authoritySeq: Number(workspaceRow().authoritySeq), dbSeq: Number(workspaceRow().seq)})
        if (fault === 'before-commit') process.exit(86)
        return value
      })
    } catch (error) {
      witness.write(before)
      throw error
    }
    if (fault === 'after-database-commit') process.exit(86)
    witness.write(witnessSnapshot('final'))
    if (fault === 'after-commit') process.exit(86)
    return result
  }

  function appendEvent(kind: string, run: string | null, cause: string | null, payloadRef: string | null, rev = 0): number {
    const last = store.get('SELECT seq, hash FROM event ORDER BY seq DESC LIMIT 1')
    const seq = last ? Number(last.seq) + 1 : 1
    const prevHash = last ? String(last.hash) : '0'.repeat(64)
    const id = randomUUID()
    const at = observeTime()
    const hash = eventHash({seq, id, run, rev, kind, cause, at, payloadRef, prevHash})
    store.run('INSERT INTO event(seq, id, run, rev, kind, cause, at, payloadRef, hash, prevHash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      seq, id, run, rev, kind, cause, at, payloadRef, hash, prevHash)
    store.run('UPDATE workspace SET seq = ? WHERE id = ?', seq, options.workspace)
    return seq
  }

  /** Cancel unsent work and release the budget it reserved, which is proven unused. */
  function cancelUnsent(id: string): void {
    store.run("UPDATE effect SET state = 'cancelled' WHERE id = ? AND state = 'reserved'", id)
    store.run('DELETE FROM outbox WHERE effect = ?', id)
    releaseReservation(id)
  }

  function releaseReservation(id: string): void {
    for (const reservation of store.all("SELECT budget, amount FROM reservation WHERE effect = ? AND status = 'held'", id)) {
      store.run('UPDATE budget SET held = held - ? WHERE id = ?', Number(reservation.amount), String(reservation.budget))
      store.run("UPDATE reservation SET status = 'released' WHERE effect = ? AND budget = ?", id, String(reservation.budget))
    }
  }

  function spendReservation(id: string): void {
    for (const reservation of store.all("SELECT budget, amount FROM reservation WHERE effect = ? AND status = 'held'", id)) {
      store.run('UPDATE budget SET held = held - ?, spent = spent + ? WHERE id = ?', Number(reservation.amount), Number(reservation.amount), String(reservation.budget))
      store.run("UPDATE reservation SET status = 'spent' WHERE effect = ? AND budget = ?", id, String(reservation.budget))
    }
  }

  function sessionRevoked(principal: string): boolean {
    const row = store.get('SELECT revokedAt FROM member WHERE subject = ?', principal)
    return Boolean(row && row.revokedAt !== null)
  }

  function grantUsable(id: string): boolean {
    if (continuityState !== 'established') return false
    const grant = store.get('SELECT * FROM grantRow WHERE id = ?', id)
    if (!grant || grant.revokedAt !== null) return false
    return observeTime() < Number(grant.expires)
  }

  function markMissedOccurrences(): string[] {
    const now = observeTime()
    const due = store.all("SELECT schedule, slot FROM occurrence WHERE state = 'armed' AND deadline <= ?", now)
    if (due.length) {
      mutate(() => {
        for (const item of due) {
          store.run("UPDATE occurrence SET state = 'missed' WHERE schedule = ? AND slot = ? AND state = 'armed'", String(item.schedule), String(item.slot))
          appendEvent('Missed', null, String(item.schedule), sha256(String(item.slot)))
        }
      })
    }
    return due.map((item) => `${String(item.schedule)}/${String(item.slot)}`)
  }

  function recoverInternal(): {unknown: string[]; missed: string[]} {
    const pendingSent = store.all("SELECT id FROM effect WHERE state = 'sent'").length
    const expiredClaims = Number(store.get("SELECT count(*) AS n FROM outbox WHERE claimUntil IS NOT NULL AND claimUntil <= ? AND effect IN (SELECT id FROM effect WHERE state = 'reserved')", observeTime())?.n ?? 0)
    const unknown = pendingSent === 0 && expiredClaims === 0 ? [] : mutate(() => {
      const held = holdSentWithoutReceipt(store)
      for (const id of held) appendEvent('Held', String(store.get('SELECT run FROM effect WHERE id = ?', id)?.run ?? '') || null, id, null)
      releaseExpiredUnsentClaims(store, observeTime())
      return held
    })
    const missed = markMissedOccurrences().length ? store.all("SELECT schedule, slot FROM occurrence WHERE state = 'missed'").map((item) => `${String(item.schedule)}/${String(item.slot)}`) : []
    const stillUnknown = store.all("SELECT id FROM effect WHERE state IN ('held', 'received') ORDER BY id").map((item) => String(item.id))
    return {unknown: [...new Set([...unknown, ...stillUnknown])], missed}
  }

  recoverInternal()
  if (continuityState === 'established') checkContinuity()
  // Record an interrupted restoration beside the protected witness so that
  // later restarts also require reconciliation.
  const interruptedMarker = join(witnessDirectory, `restore-interrupted-${options.profile.replace(/[^A-Za-z0-9_-]/g, '_')}.json`)
  if (interruptedRestore) {
    writeFileSync(interruptedMarker, JSON.stringify({reason: 'restoration was interrupted', at: Date.now()}))
    syncFile(interruptedMarker)
  }
  if (existsSync(interruptedMarker)) quarantine('restoration was interrupted; forward reconciliation required')
  let storeUnavailable = false

  const api = {
    close() {
      if (closed) return
      closed = true
      // Release the witness and both profile locks even if closing the store fails.
      try { store.close() } catch { /* the store was already closed or failed to open */ }
      try { witness.close() } catch { /* the witness was already closed */ }
      release()
    },

    schemaVersion() {
      return Number(store.get('PRAGMA user_version')?.user_version)
    },

    storage() {
      return {mode: 'synthetic' as const, personalData: false, encrypted: false, journalMode: 'wal', synchronous: 'full'}
    },

    continuity() {
      if (storeUnavailable) {
        return {
          state: 'reconciliation-required' as const,
          reason: 'restoration failed and the database could not be reopened',
          dispatchAllowed: false,
          reconciliationRequired: true,
          protectedBy: 'synthetic witness outside the database directory; W46 rollback-resistant witness pending',
        }
      }
      return {
        state: continuityState,
        reason: continuityReason,
        dispatchAllowed: continuityState === 'established',
        reconciliationRequired: continuityState !== 'established',
        protectedBy: 'synthetic witness outside the database directory; W46 rollback-resistant witness pending',
      }
    },

    counts() {
      return {
        inbox: store.count('inbox'),
        runs: store.count('run'),
        events: store.count('event'),
        commands: store.count('command'),
        effects: store.count('effect'),
        outbox: store.count('outbox'),
        receipts: store.count('receipt'),
      }
    },

    addGrant(grant: GrantRequest) {
      if (!validId(grant.id) || !Number.isSafeInteger(grant.expires)) return fail('INVALID')
      return mutate(() => {
        store.run(`INSERT INTO grantRow(id, subject, scopeRef, version, device, expires, revokedAt) VALUES (?, ?, ?, ?, ?, ?, NULL)
          ON CONFLICT(id) DO NOTHING`, grant.id, grant.subject, grant.scopeRef, grant.version, grant.device, grant.expires)
        return {ok: true as const}
      })
    },

    grant(id: string) {
      const row = store.get('SELECT * FROM grantRow WHERE id = ?', id)
      if (!row) return undefined
      return {id: String(row.id), expires: Number(row.expires), revoked: row.revokedAt !== null, revokedAt: row.revokedAt}
    },

    memoryAllowed(workspace:string, subject:string, grantId:string) {
      if (workspace!==options.workspace || !validId(subject) || !validId(grantId) ||
          storeUnavailable || !continuityStillHolds() || !grantUsable(grantId) || sessionRevoked(subject)) return false
      const grant=store.get('SELECT subject,scopeRef FROM grantRow WHERE id=?',grantId)
      return grant?.subject===subject && grant.scopeRef==='memory'
    },

    grantUsable,

    addBudget(budget: {id: string; cap: number; currency?: string}) {
      if (!validId(budget.id) || !Number.isSafeInteger(budget.cap) || budget.cap < 0) return fail('INVALID')
      return mutate(() => {
        store.run(`INSERT INTO budget(id, scope, period, currency, cap, held, spent) VALUES (?, 'workspace', 'all', ?, ?, 0, 0)
          ON CONFLICT(id) DO NOTHING`, budget.id, budget.currency ?? 'unit', budget.cap)
        return {ok: true as const}
      })
    },

    submit(request: SubmitRequest): ({ok: true; run: string; duplicate: boolean; seq: number} | Failure) {
      if (!request || ![request.principal, request.channel, request.originalId, request.commandId, request.run].every(validId)
        || typeof request.content !== 'string') return fail('INVALID')
      if (Buffer.byteLength(request.content) > 1024 * 1024) return fail('INVALID')
      const decision = request.decisionId !== undefined
      if (decision) {
        const key = 'decision-' + sha256(JSON.stringify([options.workspace, request.principal, request.decisionId]))
        if (!validId(request.decisionId) || request.channel !== 'private-inbox' || request.originalId !== key ||
            request.commandId !== key || request.run !== key || !/^[0-9a-f]{64}$/.test(request.content)) return fail('INVALID')
      }
      const digest = sha256(JSON.stringify([request.principal, request.channel, request.originalId, request.run, request.content]))
      return mutate(() => {
        if (Number(workspaceRow().admission) === 0 || admissionStopped) return fail('UNAVAILABLE', 'admission stopped')
        if (sessionRevoked(request.principal)) return fail('DENIED')
        const prior = store.get('SELECT digest, run FROM inbox WHERE principal = ? AND channel = ? AND originalId = ?',
          request.principal, request.channel, request.originalId)
        if (prior) {
          if (prior.digest !== digest) return fail('CONFLICT')
          const seq = Number(store.get('SELECT seq FROM command WHERE principal = ? AND id = ?', request.principal, request.commandId)?.seq ?? workspaceRow().seq)
          return {ok: true as const, run: String(prior.run), duplicate: true, seq}
        }
        const command = store.get('SELECT digest, replyRef FROM command WHERE principal = ? AND id = ?', request.principal, request.commandId)
        if (command) {
          if (command.digest !== digest) return fail('CONFLICT')
          return {ok: true as const, run: String(command.replyRef), duplicate: true, seq: Number(workspaceRow().seq)}
        }
        // A validated inbox receipt is terminal on insertion. It cannot queue
        // work, even when the report being approved occupies the final slot.
        if (!decision) {
          const ready = Number(store.get(`SELECT count(*) AS n FROM run WHERE state IN ${READY_STATES}`)?.n ?? 0)
          if (ready >= MAX_READY_RUNS) return fail('BUSY')
        }
        if (store.get('SELECT id FROM run WHERE id = ?', request.run)) return fail('CONFLICT')
        const row = workspaceRow()
        store.run(`INSERT INTO run(id, thread, bot, botVersion, principal, parent, rev, epoch, stopGen, state, deadline)
          VALUES (?, NULL, NULL, NULL, ?, NULL, 0, ?, ?, ?, NULL)`, request.run, request.principal,
          Number(row.epoch), Number(row.stopGeneration), decision ? 'completed' : 'accepted')
        // C15 insert-if-absent: the first committed reply is kept for every retry.
        store.run('INSERT INTO inbox(principal, channel, originalId, digest, run) VALUES (?, ?, ?, ?, ?)',
          request.principal, request.channel, request.originalId, digest, request.run)
        const seq = appendEvent('Accepted', request.run, request.commandId, digest)
        store.run('INSERT INTO command(id, principal, digest, replyRef, seq) VALUES (?, ?, ?, ?, ?) ON CONFLICT(principal, id) DO NOTHING',
          request.commandId, request.principal, digest, request.run, seq)
        if (decision) appendEvent('DecisionRecorded', request.run, request.commandId, digest)
        return {ok: true as const, run: request.run, duplicate: false, seq}
      }, options.fault)
    },

    finalizeLocalReport(id: string, content: string, digest: string) {
      if (options.workspace !== 'report-workspace' || options.profile !== 'profile-synthetic' ||
          !validId(id) || !/^[a-z0-9_-]{1,48}$/.test(id) || typeof content !== 'string' ||
          !/^[a-f0-9]{64}$/.test(digest)) return fail('INVALID')
      const run = 'run-' + id, effect = 'effect-' + id, ref = 'report-' + id
      const command = sha256(JSON.stringify(['report-operator', 'report-cli', id, run, content]))
      return mutate(() => {
        if (continuityState !== 'established' || storeUnavailable || sessionRevoked('report-operator')) return fail('DENIED')
        const row = store.get(`SELECT r.state FROM run r JOIN command c ON c.replyRef=r.id AND c.principal=r.principal
          JOIN effect e ON e.run=r.id JOIN verification v ON v.effect=e.id JOIN receipt a ON a.effect=e.id
          WHERE r.id=? AND r.principal='report-operator' AND c.id=? AND c.digest=?
          AND e.id=? AND e.businessKey=? AND e.executor='report-writer' AND e.step='write' AND e.kind='action'
          AND e.state='settled' AND e.actionHash=? AND e.attempt=1
          AND v.reader='independent-reader' AND v.state='verified' AND v.expectedHash=e.actionHash
          AND v.observedHash=e.actionHash AND v.evidenceRef=a.receiptRef
          AND a.digest=e.actionHash AND a.source=e.executor AND a.disposition='received' AND a.attempt=1
          AND a.receiptRef IN (?,?) AND (SELECT count(*) FROM receipt WHERE effect=e.id)=1
          AND NOT EXISTS (SELECT 1 FROM effect WHERE run=r.id AND id<>e.id)
          AND NOT EXISTS (SELECT 1 FROM outbox WHERE effect=e.id)`,
          run, id, command, effect, ref, digest, ref, ref+'-recovered')
        if (row?.state === 'completed') return {ok: true as const}
        if (row?.state !== 'accepted') return fail('DENIED')
        store.run("UPDATE run SET state='completed' WHERE id=?", run)
        appendEvent('ReportCompleted', run, effect, digest)
        return {ok: true as const}
      })
    },

    lookupCommand(principal: string, id: string) {
      const reader = new Reader(database)
      try {
        return reader.command(principal, id)
      } finally {
        reader.close()
      }
    },

    events() {
      const reader = new Reader(database)
      try {
        return reader.events().map((row) => ({...row, seq: Number(row.seq)}))
      } finally {
        reader.close()
      }
    },

    verifyJournal() {
      const reader = new Reader(database)
      try {
        return reader.verifyJournal()
      } finally {
        reader.close()
      }
    },

    run(id: string) {
      const row = store.get('SELECT * FROM run WHERE id = ?', id)
      return row ? {id: String(row.id), state: String(row.state), rev: Number(row.rev), stopGen: Number(row.stopGen)} : undefined
    },

    reserveEffect(request: EffectRequest): ({ok: true; id: string; duplicate: boolean} | Failure) {
      if (!request || ![request.run, request.step, request.businessKey, request.executor, request.grantRef].every(validId)
        || !Number.isSafeInteger(request.rev) || request.rev < 0 || !/^[0-9a-f]{64}$/.test(request.actionHash)) return fail('INVALID')
      const id = request.id ?? 'effect-' + createHash('sha256').update(JSON.stringify([options.workspace, request.run, request.step, request.rev])).digest('hex').slice(0, 32)
      if (!validId(id)) return fail('INVALID')
      const amount = request.amount ?? 0
      if (!Number.isSafeInteger(amount) || amount < 0) return fail('INVALID')
      return mutate(() => {
        const existingEffect = store.get('SELECT id, actionHash FROM effect WHERE id = ? OR (run = ? AND step = ? AND rev = ?)', id, request.run, request.step, request.rev)
        if (existingEffect) {
          return existingEffect.actionHash === request.actionHash && existingEffect.id === id
            ? {ok: true as const, id, duplicate: true}
            : fail('CONFLICT')
        }
        const run = store.get('SELECT * FROM run WHERE id = ?', request.run)
        if (!run) return fail('INVALID')
        if (run.state === 'cancelled' || run.state === 'completed') return fail('DENIED')
        if (sessionRevoked(String(run.principal))) return fail('DENIED')
        if (!grantUsable(request.grantRef)) {
          const grant = store.get('SELECT revokedAt FROM grantRow WHERE id = ?', request.grantRef)
          return fail(grant && grant.revokedAt === null && continuityState === 'established' ? 'EXPIRED' : 'DENIED')
        }
        if (store.get("SELECT id FROM effect WHERE businessKey = ? AND kind = 'action' AND state IN ('reserved', 'sent', 'received', 'held', 'settled')", request.businessKey)) {
          return fail('CONFLICT')
        }
        const queued = Number(store.get('SELECT count(*) AS n FROM outbox')?.n ?? 0)
        if (queued >= MAX_READY_RUNS) return fail('BUSY')
        if (request.budget) {
          const budget = store.get('SELECT * FROM budget WHERE id = ?', request.budget)
          if (!budget) return fail('INVALID')
          if (Number(budget.held) + Number(budget.spent) + amount > Number(budget.cap)) return fail('DENIED')
        }
        const row = workspaceRow()
        store.run(`INSERT INTO effect(id, run, step, rev, businessKey, executor, generation, actionHash, grantRef, state, attempt, kind)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', 0, 'action')`,
        id, request.run, request.step, request.rev, request.businessKey, request.executor, Number(row.epoch), request.actionHash, request.grantRef)
        if (request.budget) {
          store.run("INSERT INTO reservation(effect, budget, amount, status) VALUES (?, ?, ?, 'held')", id, request.budget, amount)
          store.run('UPDATE budget SET held = held + ? WHERE id = ?', amount, request.budget)
        }
        store.run('INSERT INTO outbox(effect, due, claimUntil, attempt, priority, stopGen) VALUES (?, ?, NULL, 0, ?, ?)',
          id, observeTime(), PRIORITY.interactive, Number(run.stopGen))
        appendEvent('Reserved', request.run, id, request.actionHash, request.rev)
        return {ok: true as const, id, duplicate: false}
      })
    },

    effect(id: string) {
      const row = store.get('SELECT * FROM effect WHERE id = ?', id)
      if (!row) return undefined
      return {
        id: String(row.id), run: String(row.run), state: String(row.state), attempt: Number(row.attempt),
        businessKey: String(row.businessKey), kind: String(row.kind), generation: Number(row.generation),
        outcome: row.state === 'held' || row.state === 'sent' || row.state === 'received' ? 'unknown' : String(row.state),
      }
    },

    dispatch(id: string, executor: Executor): {sent: boolean; outcome: string; error?: {code: ErrorCode}} {
      const current = store.get('SELECT * FROM effect WHERE id = ?', id)
      if (!current) return {sent: false, outcome: 'missing', error: {code: 'INVALID'}}
      if (current.state === 'sent' || current.state === 'held') return {sent: false, outcome: 'unknown', error: {code: 'UNKNOWN'}}
      if (current.state === 'received') return {sent: false, outcome: 'received', error: {code: 'UNKNOWN'}}
      if (current.state !== 'reserved') return {sent: false, outcome: String(current.state), error: {code: 'DENIED'}}
      if (continuityState !== 'established') return {sent: false, outcome: 'reconciliation-required', error: {code: 'UNAVAILABLE'}}
      if (Number(workspaceRow().admission) === 0 || admissionStopped) return {sent: false, outcome: 'admission-stopped', error: {code: 'UNAVAILABLE'}}
      if (outstandingRequests(store) >= MAX_OUTSTANDING_ADAPTER_REQUESTS) return {sent: false, outcome: 'busy', error: {code: 'BUSY'}}
      if (current.kind === 'compensation') {
        // A compensation uses its own checks: approval, original grant and permit bound.
        if (!compensationApprovalValid(current)) {
          mutate(() => cancelUnsent(id))
          return {sent: false, outcome: 'denied', error: {code: 'DENIED'}}
        }
        const result = dispatchCompensation(id, executor)
        const sent = result.outcome !== 'denied' && result.outcome !== 'reconciliation-required' && result.outcome !== 'cancelled'
        return {sent, outcome: result.outcome, ...(sent ? {} : {error: {code: result.outcome === 'reconciliation-required' ? 'UNAVAILABLE' : 'DENIED'}})}
      }

      // Journal the pending witness transition before consume, then durably mark sent.
      const consumed = mutate(() => {
        // Continuity lost during this call refuses the dispatch and leaves the
        // reserved effect and its reservation unchanged.
        if (continuityState !== 'established') return {ok: false as const, outcome: 'reconciliation-required'}
        const effect = store.get('SELECT * FROM effect WHERE id = ?', id) as Row
        if (effect.state !== 'reserved') return {ok: false as const, outcome: String(effect.state)}
        const run = store.get('SELECT * FROM run WHERE id = ?', String(effect.run)) as Row
        const row = workspaceRow()
        const outbox = store.get('SELECT * FROM outbox WHERE effect = ?', id)
        if (run.state === 'cancelled' || run.state === 'completed' || !outbox || Number(outbox.stopGen) !== Number(run.stopGen)) {
          cancelUnsent(id)
          return {ok: false as const, outcome: 'cancelled'}
        }
        if (Number(effect.generation) !== Number(row.epoch)) return {ok: false as const, outcome: 'stale'}
        if (effect.grantRef !== null && !grantUsable(String(effect.grantRef))) {
          cancelUnsent(id)
          return {ok: false as const, outcome: 'denied'}
        }
        if (sessionRevoked(String(run.principal))) {
          cancelUnsent(id)
          return {ok: false as const, outcome: 'denied'}
        }
        const now = observeTime()
        const attempt = Number(effect.attempt) + 1
        store.run("UPDATE effect SET state = 'sent', attempt = ? WHERE id = ? AND state = 'reserved'", attempt, id)
        store.run('UPDATE outbox SET claimUntil = ?, attempt = ? WHERE effect = ?', now + CLAIM_MS, attempt, id)
        appendEvent('Dispatched', String(effect.run), id, String(effect.actionHash), Number(effect.rev))
        const grant = effect.grantRef === null ? undefined : store.get('SELECT expires FROM grantRow WHERE id = ?', String(effect.grantRef))
        return {ok: true as const, attempt, businessKey: String(effect.businessKey), now, grantExpires: grant ? Number(grant.expires) : Number.POSITIVE_INFINITY}
      })
      if (!consumed.ok) return {sent: false, outcome: consumed.outcome, error: {code: consumed.outcome === 'reconciliation-required' ? 'UNAVAILABLE' : 'DENIED'}}

      const permitUntil = Math.min(consumed.now + EXECUTOR_PERMIT_MS, consumed.grantExpires)
      let reply: ExecutorReply | void = undefined
      let threw = false
      try {
        // No SQL transaction spans the executor call.
        reply = executor({id, attempt: consumed.attempt, businessKey: consumed.businessKey, permitUntil})
      } catch {
        threw = true
      }
      if (options.fault === 'after-dispatch') process.exit(86)

      if (!threw && reply && reply.acknowledged && reply.receipt) {
        const receipt = reply.receipt
        const recorded = api.recordReceipt({effect: id, attempt: consumed.attempt, ...receipt})
        if (recorded.ok && receipt.disposition === 'received') {
          // The adapter returned its receipt. The effect waits for independent
          // verification and is no longer an outstanding adapter request.
          mutate(() => {
            store.run("UPDATE effect SET state = 'received' WHERE id = ? AND state = 'sent'", id)
          })
          return {sent: true, outcome: 'received'}
        }
      }
      // Lost acknowledgement: the outcome is unknown and the effect is held.
      mutate(() => {
        store.run("UPDATE effect SET state = 'held' WHERE id = ? AND state = 'sent'", id)
        appendEvent('Held', String(current.run), id, null)
      })
      return {sent: true, outcome: 'unknown'}
    },

    recordReceipt(receipt: ReceiptRequest): ({ok: true; duplicate: boolean} | Failure) {
      if (!receipt || !validId(receipt.effect) || !validId(receipt.source) || !validId(receipt.receiptRef)
        || !Number.isSafeInteger(receipt.attempt) || receipt.attempt < 1 || typeof receipt.digest !== 'string'
        || !/^[0-9a-f]{64}$/.test(receipt.digest) || typeof receipt.disposition !== 'string'
        || !['received', 'rejected'].includes(receipt.disposition)) return fail('INVALID')
      return mutate(() => {
        const effect = store.get('SELECT * FROM effect WHERE id = ?', receipt.effect)
        if (!effect) return fail('INVALID')
        // A receipt must refer to an attempt that was actually dispatched by the
        // executor named on the effect.
        if (Number(effect.attempt) < 1 || receipt.attempt > Number(effect.attempt)) return fail('INVALID')
        if (!['sent', 'held', 'received', 'settled', 'cancelled'].includes(String(effect.state))) return fail('INVALID')
        if (receipt.source !== effect.executor) return fail('DENIED')
        const prior = store.get('SELECT * FROM receipt WHERE effect = ? AND attempt = ? AND source = ?', receipt.effect, receipt.attempt, receipt.source)
        if (prior) {
          const same = prior.receiptRef === receipt.receiptRef && prior.digest === receipt.digest && prior.disposition === receipt.disposition
          return same ? {ok: true as const, duplicate: true} : fail('CONFLICT')
        }
        // C15 insert-if-absent semantics for a durable receipt.
        store.run(`INSERT INTO receipt(effect, attempt, source, receiptRef, digest, disposition) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(effect, attempt, source) DO NOTHING`,
        receipt.effect, receipt.attempt, receipt.source, receipt.receiptRef, receipt.digest, receipt.disposition)
        appendEvent('ReceiptObserved', String(effect.run), receipt.effect, receipt.digest)
        return {ok: true as const, duplicate: false}
      })
    },

    lookupReceipt(effect: string) {
      const reader = new Reader(database)
      try {
        const receipts = reader.receipts(effect)
        return {found: receipts.length > 0, receipts}
      } finally {
        reader.close()
      }
    },

    /**
     * Independent lookup by business key through a reader callback. Only
     * evidence that the result is present settles the effect. Absence keeps
     * the hold unless it is authoritative and final, and even then a new
     * attempt needs a separate approval. Unknown keeps the hold.
     */
    reconcile(id: string, lookup: (effect: {id: string; businessKey: string; attempt: number}) => Evidence) {
      const effect = store.get('SELECT * FROM effect WHERE id = ?', id)
      if (!effect) return {outcome: 'missing'}
      if (effect.state === 'settled') return {outcome: 'verified'}
      if (effect.state !== 'held' && effect.state !== 'sent' && effect.state !== 'received' && !(effect.state === 'cancelled' && Number(effect.attempt) > 0)) {
        return {outcome: String(effect.state)}
      }
      const reader = new Reader(database)
      let stored: ReturnType<Reader['receipts']>
      try {
        stored = reader.receipts(id)
      } finally {
        reader.close()
      }
      let evidence: Evidence
      try {
        evidence = lookup({id, businessKey: String(effect.businessKey), attempt: Number(effect.attempt)})
      } catch {
        evidence = {result: 'unknown'}
      }
      let classification = classifyEvidence(evidence)
      // The observed postcondition must equal the expected action hash.
      const mismatch = classification === 'verified' && evidence.result === 'present' && evidence.digest !== effect.actionHash
      if (mismatch) classification = 'unknown'
      return mutate(() => {
        if (mismatch && evidence.result === 'present') {
          store.run(`INSERT INTO verification(effect, reader, expectedHash, observedHash, state, evidenceRef) VALUES (?, 'independent-reader', ?, ?, 'mismatch', NULL)
            ON CONFLICT(effect, reader) DO UPDATE SET observedHash = excluded.observedHash, state = 'mismatch'`,
          id, String(effect.actionHash), evidence.digest)
        }
        if (classification === 'verified' && evidence.result === 'present') {
          store.run(`INSERT INTO verification(effect, reader, expectedHash, observedHash, state, evidenceRef) VALUES (?, 'independent-reader', ?, ?, 'verified', ?)
            ON CONFLICT(effect, reader) DO UPDATE SET observedHash = excluded.observedHash, state = 'verified', evidenceRef = excluded.evidenceRef`,
          id, String(effect.actionHash), evidence.digest, stored[0]?.receiptRef ?? null)
          store.run("UPDATE effect SET state = 'settled' WHERE id = ?", id)
          store.run('DELETE FROM outbox WHERE effect = ?', id)
          spendReservation(id)
          appendEvent('Verified', String(effect.run), id, evidence.digest)
          return {outcome: 'verified' as const}
        }
        store.run(`INSERT INTO verification(effect, reader, expectedHash, observedHash, state, evidenceRef) VALUES (?, 'independent-reader', ?, NULL, ?, NULL)
          ON CONFLICT(effect, reader) DO UPDATE SET state = excluded.state`,
        id, String(effect.actionHash), classification === 'absent' ? 'proven absent' : 'unresolved')
        if (effect.state === 'sent') store.run("UPDATE effect SET state = 'held' WHERE id = ?", id)
        return {outcome: classification === 'absent' ? ('absent' as const) : ('unknown' as const)}
      })
    },

    recover() {
      return recoverInternal()
    },

    stop(runId: string, reason: string) {
      if (!validId(runId)) return fail('INVALID')
      return mutate(() => {
        const run = store.get('SELECT * FROM run WHERE id = ?', runId)
        if (!run) return fail('INVALID')
        if (run.state === 'completed') return fail('DENIED')
        store.run('UPDATE workspace SET stopGeneration = stopGeneration + 1 WHERE id = ?', options.workspace)
        const generation = Number(workspaceRow().stopGeneration)
        if (run.state !== 'cancelled') store.run("UPDATE run SET state = 'cancelled', stopGen = ? WHERE id = ?", Number(run.stopGen) + 1, runId)
        // Stop removes unsent work. Sent work stays uncertain.
        const unsent = store.all("SELECT id FROM effect WHERE run = ? AND state = 'reserved'", runId)
        for (const item of unsent) cancelUnsent(String(item.id))
        const uncertain = store.all("SELECT id FROM effect WHERE run = ? AND state IN ('sent', 'received', 'held')", runId).map((item) => String(item.id))
        appendEvent('Stopped', runId, sha256(String(reason)).slice(0, 32), null)
        return {ok: true as const, stopGeneration: generation, uncertain}
      })
    },

    revokeGrant(id: string) {
      if (!validId(id)) return fail('INVALID')
      return mutate(() => {
        const grant = store.get('SELECT * FROM grantRow WHERE id = ?', id)
        if (!grant) return fail('INVALID')
        if (grant.revokedAt === null) {
          store.run('UPDATE grantRow SET revokedAt = ? WHERE id = ?', observeTime(), id)
          const pending = store.all("SELECT id FROM effect WHERE grantRef = ? AND state = 'reserved'", id)
          for (const item of pending) cancelUnsent(String(item.id))
          appendEvent('Tombstoned', null, id, null)
        }
        return {ok: true as const}
      })
    },

    revokeSession(principal: string) {
      if (!validId(principal)) return fail('INVALID')
      return mutate(() => {
        store.run(`INSERT INTO member(subject, role, keyRef, authEpoch, revokedAt) VALUES (?, 'principal', '', ?, ?)
          ON CONFLICT(subject) DO UPDATE SET revokedAt = coalesce(member.revokedAt, excluded.revokedAt), authEpoch = member.authEpoch + 1`,
        principal, Number(workspaceRow().epoch), observeTime())
        appendEvent('Tombstoned', null, principal, null)
        return {ok: true as const}
      })
    },

    privateViewAllowed(workspace:string,principal:string) {
      return workspace===options.workspace && validId(principal) && !storeUnavailable &&
        continuityStillHolds() && !sessionRevoked(principal)
    },
    sessionRevoked,

    armOccurrence(request: OccurrenceRequest) {
      if (!request || !validId(request.schedule) || typeof request.slot !== 'string' || !request.slot
        || !Number.isSafeInteger(request.dueAt) || !Number.isSafeInteger(request.deadline) || !validId(request.ownerKey)) return fail('INVALID')
      if (request.ownerKey !== options.ownerKey || request.epoch !== Number(workspaceRow().epoch)) return fail('STALE')
      return mutate(() => {
        const prior = store.get('SELECT state FROM occurrence WHERE schedule = ? AND slot = ?', request.schedule, request.slot)
        if (prior) return {ok: true as const, duplicate: true, state: String(prior.state)}
        store.run(`INSERT INTO schedule(id, ownerKey, zone, wallRule, start, "end", missedPolicy, next, grantRef, epoch, state)
          VALUES (?, ?, ?, ?, ?, ?, 'skip', NULL, NULL, ?, 'active') ON CONFLICT(id) DO NOTHING`,
        request.schedule, request.ownerKey, request.zone, request.localTime, request.dueAt, request.deadline, request.epoch)
        store.run(`INSERT INTO occurrence(schedule, slot, run, state, dueAt, deadline, epoch, ownerKey, zone, localTime)
          VALUES (?, ?, NULL, 'armed', ?, ?, ?, ?, ?, ?)`,
        request.schedule, request.slot, request.dueAt, request.deadline, request.epoch, request.ownerKey, request.zone, request.localTime)
        return {ok: true as const, duplicate: false, state: 'armed'}
      })
    },

    occurrence(schedule: string, slot: string) {
      const row = store.get('SELECT * FROM occurrence WHERE schedule = ? AND slot = ?', schedule, slot)
      return row ? {schedule, slot, state: String(row.state), run: row.run, epoch: Number(row.epoch)} : undefined
    },

    runOccurrence(schedule: string, slot: string, authority: {epoch: number; ownerKey: string}) {
      return mutate(() => {
        const row = store.get('SELECT * FROM occurrence WHERE schedule = ? AND slot = ?', schedule, slot)
        if (!row) return {...fail('INVALID'), executed: false, state: 'missing'}
        const workspace = workspaceRow()
        if (!authority || authority.epoch !== Number(row.epoch) || authority.epoch !== Number(workspace.epoch)
          || authority.ownerKey !== row.ownerKey || authority.ownerKey !== workspace.ownerKey || row.ownerKey !== workspace.ownerKey) {
          return {...fail('STALE'), executed: false, state: String(row.state)}
        }
        if (row.state === 'recorded') return {ok: true as const, executed: false, duplicate: true, state: 'recorded'}
        if (row.state === 'missed') return {ok: false as const, executed: false, state: 'missed', error: {code: 'EXPIRED' as ErrorCode}}
        if (continuityState !== 'established') return {...fail('UNAVAILABLE', 'reconciliation required'), executed: false, state: String(row.state)}
        const now = observeTime()
        if (now >= Number(row.deadline)) {
          store.run("UPDATE occurrence SET state = 'missed' WHERE schedule = ? AND slot = ?", schedule, slot)
          appendEvent('Missed', null, schedule, sha256(slot))
          return {ok: false as const, executed: false, state: 'missed', error: {code: 'EXPIRED' as ErrorCode}}
        }
        if (now < Number(row.dueAt)) return {...fail('STALE'), executed: false, state: 'armed'}
        const runId = 'occurrence-' + sha256(JSON.stringify([schedule, slot])).slice(0, 32)
        store.run("UPDATE occurrence SET state = 'recorded', run = ? WHERE schedule = ? AND slot = ? AND state = 'armed'", runId, schedule, slot)
        appendEvent('Accepted', null, schedule, sha256(slot))
        return {ok: true as const, executed: true, duplicate: false, state: 'recorded', run: runId}
      })
    },

    /**
     * Record a separate approval for compensating one confirmed action. The
     * approver must be an active member other than the principal that requested
     * the original action, and the profile must permit compensation.
     */
    approveCompensation(request: {id: string; effect: string; approver: string; credential?: string; profile?: string}) {
      if (!request || ![request.id, request.effect, request.approver].every(validId)) return fail('INVALID')
      if (request.profile === 'denied' || options.profile === 'denied') return fail('DENIED')
      // The approver identity must be proven with the approver's configured credential.
      const expected = options.approverCredentials?.[request.approver]
      if (!(options.approvers ?? []).includes(request.approver) || typeof expected !== 'string' || expected.length === 0
        || typeof request.credential !== 'string') return fail('DENIED')
      const given = createHash('sha256').update(request.credential).digest()
      const wanted = createHash('sha256').update(expected).digest()
      if (!timingSafeEqual(given, wanted)) return fail('DENIED')
      return mutate(() => {
        const effect = store.get('SELECT * FROM effect WHERE id = ?', request.effect)
        if (!effect || effect.state !== 'settled' || effect.kind !== 'action') return fail('DENIED')
        const run = store.get("SELECT principal FROM run WHERE id = ? AND state <> 'completed'", String(effect.run))
        if (!run || request.approver === run.principal) return fail('DENIED')
        const member = store.get('SELECT role, revokedAt FROM member WHERE subject = ?', request.approver)
        if (!member || member.revokedAt !== null || member.role !== 'approver') return fail('DENIED')
        if (store.get('SELECT id FROM compensationApproval WHERE id = ?', request.id)) return fail('CONFLICT')
        const now = observeTime()
        store.run(`INSERT INTO compensationApproval(id, effect, approver, requester, profile, expires, usedBy, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`, request.id, request.effect, request.approver, String(run.principal), options.profile, now + 10 * 60_000, now)
        appendEvent('DecisionRecorded', String(effect.run), request.id, String(effect.actionHash))
        return {ok: true as const}
      })
    },

    enrollApprover(subject: string) {
      if (!validId(subject)) return fail('INVALID')
      // Only approvers named in the owner configuration can be enrolled.
      if (!(options.approvers ?? []).includes(subject)) return fail('DENIED')
      return mutate(() => {
        store.run(`INSERT INTO member(subject, role, keyRef, authEpoch, revokedAt) VALUES (?, 'approver', '', ?, NULL)
          ON CONFLICT(subject) DO NOTHING`, subject, Number(workspaceRow().epoch))
        return {ok: true as const}
      })
    },

    compensate(effectId: string, request: {approval: string | null; compensationId: string; profile?: string}, executor: Executor) {
      if (!request || !validId(request.compensationId) || !validId(effectId)) return {...fail('INVALID'), executed: false}
      const original = store.get('SELECT * FROM effect WHERE id = ?', effectId)
      if (!original) return {...fail('INVALID'), executed: false}
      if (request.profile === 'denied' || options.profile === 'denied') return {...fail('DENIED'), executed: false}
      // A compensation cancelled before it was ever sent does not prevent a new
      // compensation under a new approval.
      const prior = store.get("SELECT * FROM effect WHERE compensates = ? AND kind = 'compensation' AND NOT (state = 'cancelled' AND attempt = 0) ORDER BY rowid DESC", effectId)
      if (prior) {
        if (prior.state === 'reserved') {
          // A reserved compensation left by a crash or by lost continuity resumes
          // only through the compensation checks.
          if (String(prior.id) !== request.compensationId || prior.approval !== request.approval) {
            return {ok: true as const, executed: false, duplicate: true, compensation: String(prior.id), outcome: 'reserved'}
          }
          if (continuityState !== 'established') return {...fail('UNAVAILABLE', 'reconciliation required'), executed: false, duplicate: true, compensation: String(prior.id)}
          if (!compensationApprovalValid(prior)) {
            mutate(() => cancelUnsent(String(prior.id)))
            return {...fail('DENIED'), executed: false, duplicate: true, compensation: String(prior.id)}
          }
          const resumed = dispatchCompensation(String(prior.id), executor)
          if (resumed.outcome === 'reconciliation-required') return {...fail('UNAVAILABLE', 'reconciliation required'), executed: false, duplicate: true, compensation: String(prior.id), outcome: resumed.outcome}
          const executed = resumed.outcome !== 'denied'
          return {ok: executed, executed, duplicate: true, compensation: String(prior.id), outcome: resumed.outcome}
        }
        return {ok: true as const, executed: false, duplicate: true, compensation: String(prior.id), outcome: prior.state === 'held' || prior.state === 'sent' || prior.state === 'received' ? 'unknown' : String(prior.state)}
      }
      if (continuityState !== 'established' || !continuityStillHolds()) return {...fail('UNAVAILABLE', 'reconciliation required'), executed: false}
      if (typeof request.approval !== 'string' || !validId(request.approval)) return {...fail('DENIED'), executed: false}
      if (original.state !== 'settled' || original.kind !== 'action') return {...fail('DENIED'), executed: false}
      const verified = store.get("SELECT state FROM verification WHERE effect = ? AND state = 'verified'", effectId)
      if (!verified) return {...fail('DENIED'), executed: false}
      if (continuityState !== 'established') return {...fail('UNAVAILABLE', 'reconciliation required'), executed: false}
      const approval = store.get('SELECT * FROM compensationApproval WHERE id = ? AND effect = ?', request.approval, effectId)
      if (!approval || approval.usedBy !== null || Number(approval.expires) <= observeTime()
        || approval.approver === approval.requester || sessionRevoked(String(approval.approver))
        || approval.profile !== options.profile) return {...fail('DENIED'), executed: false}
      const originalRun = store.get('SELECT * FROM run WHERE id = ?', String(original.run))
      if (!originalRun || originalRun.state === 'completed' || sessionRevoked(String(originalRun.principal))) return {...fail('DENIED'), executed: false}
      if (original.grantRef !== null && !grantUsable(String(original.grantRef))) return {...fail('DENIED'), executed: false}
      if (Number(workspaceRow().admission) === 0 || admissionStopped) return {...fail('UNAVAILABLE', 'admission stopped'), executed: false}
      if (outstandingRequests(store) >= MAX_OUTSTANDING_ADAPTER_REQUESTS) return {...fail('BUSY'), executed: false}
      if (store.get('SELECT id FROM effect WHERE id = ?', request.compensationId)
        || store.get('SELECT id FROM decision WHERE id = ?', 'decision-' + request.compensationId)
        || store.get('SELECT id FROM effect WHERE run = ? AND step = ? AND rev = ?', String(original.run), 'compensate-' + request.compensationId, Number(original.rev))) {
        return {...fail('CONFLICT', 'compensation ID is already used'), executed: false}
      }
      const decisionId = 'decision-' + request.compensationId
      const reserved = mutate(() => {
        const row = workspaceRow()
        store.run(`INSERT INTO decision(id, run, step, rev, actionHash, epoch, expires, state, approver)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
        decisionId, String(original.run), 'compensate-' + request.compensationId, Number(original.rev), String(original.actionHash),
        Number(row.epoch), Number(approval.expires), String(approval.approver))
        store.run('UPDATE compensationApproval SET usedBy = ? WHERE id = ? AND usedBy IS NULL', request.compensationId, request.approval)
        store.run(`INSERT INTO effect(id, run, step, rev, businessKey, executor, generation, actionHash, grantRef, state, attempt, kind, compensates, approval)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'reserved', 0, 'compensation', ?, ?)`,
        request.compensationId, String(original.run), 'compensate-' + request.compensationId, Number(original.rev),
        'compensate-' + String(original.businessKey), String(original.executor), Number(row.epoch), String(original.actionHash), effectId, request.approval)
        store.run('INSERT INTO outbox(effect, due, claimUntil, attempt, priority, stopGen) VALUES (?, ?, NULL, 0, ?, ?)',
          request.compensationId, observeTime(), PRIORITY.decision, Number(originalRun.stopGen))
        appendEvent('DecisionRecorded', String(original.run), decisionId, String(original.actionHash))
        return true
      })
      if (!reserved) return {...fail('CONFLICT'), executed: false}
      const result = dispatchCompensation(request.compensationId, executor)
      if (result.outcome === 'reconciliation-required') {
        return {...fail('UNAVAILABLE', 'reconciliation required'), executed: false, duplicate: false, compensation: request.compensationId, outcome: result.outcome}
      }
      return {ok: result.outcome !== 'denied', executed: result.outcome !== 'denied', duplicate: false, compensation: request.compensationId, outcome: result.outcome}
    },

    /** Stop admission before a rollback, as the W05 rollback procedure requires. */
    stopAdmission() {
      admissionStopped = true
      return mutate(() => {
        store.run('UPDATE workspace SET admission = 0 WHERE id = ?', options.workspace)
        return {ok: true as const}
      })
    },

    uncertainKeys() {
      return store.all("SELECT id, businessKey, state FROM effect WHERE state IN ('sent', 'received', 'held') ORDER BY id")
        .map((row) => ({id: String(row.id), businessKey: String(row.businessKey), state: String(row.state)}))
    },

    backup(destination: string) {
      store.backup(destination)
      return {ok: true as const, destination: resolve(destination)}
    },

    /**
     * Restore a compatible snapshot while admission is stopped. Uncertain keys
     * are retained in the witness, and the restored database stays quarantined
     * until forward reconciliation.
     */
    restoreSnapshot(snapshot: string) {
      if (Number(workspaceRow().admission) !== 0 && !admissionStopped) return fail('DENIED', 'stop admission before restoring')
      const canonical = (path: string) => {
        const resolved = resolve(path)
        try { return realpathSync.native(resolved).toLowerCase() } catch { return resolved.toLowerCase() }
      }
      const source = canonical(snapshot)
      if ([database, `${database}-wal`, `${database}-shm`].some((path) => canonical(path) === source || sameFile(path, snapshot))
        || basename(snapshot).startsWith(`${basename(database)}.restore-`)
        || basename(snapshot).startsWith(`${basename(database)}.previous-`)) {
        throw Error('snapshot is the live database or a restoration working file')
      }
      const retained = api.uncertainKeys()
      // Upgrade and validate a copy of the snapshot before it replaces the live
      // database, so a snapshot that cannot be upgraded leaves the live database intact.
      const staged = `${database}.restore-${randomUUID()}.sqlite`
      const previous = `${database}.previous-${randomUUID()}.sqlite`
      try {
        restoreFile(snapshot, staged, options.workspace)
        const candidate = new Store({database: staged, accumulatorKey: accumulatorKey()})
        try {
          candidate.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
        } finally {
          candidate.close()
        }
      } catch (error) {
        for (const suffix of ['', '-wal', '-shm']) rmSync(staged + suffix, {force: true})
        throw error
      }
      // Keep the live database until the restored database has reopened.
      store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      store.close()
      try {
        copyFileSync(database, previous)
      } catch (error) {
        removeDatabaseFiles(staged)
        removeDatabaseFiles(previous)
        try {
          store = new Store({database, accumulatorKey: accumulatorKey()})
        } catch (reopenError) {
          storeUnavailable = true
          quarantine('restoration failed and the database could not be reopened')
          throw reopenError
        }
        throw error
      }
      const marker = `${database}.restore-state.json`
      try {
        writeFileSync(marker, JSON.stringify({previous: basename(previous), staged: basename(staged), phase: 'replacing'}))
        syncFile(marker)
        restoreFile(staged, database, options.workspace)
        store = new Store({database, accumulatorKey: accumulatorKey()})
        // A backup omits the accumulator, so rebuild it from the restored contents.
        if (store.count('authorityAccumulator') === 0) store.rebuildAccumulator()
      } catch (error) {
        try { store.close() } catch { /* store was not reopened */ }
        try {
          for (const suffix of ['-wal', '-shm']) rmSync(database + suffix, {force: true})
          copyFileSync(previous, database)
          store = new Store({database, accumulatorKey: accumulatorKey()})
        } catch (recoveryError) {
          // The previous copy and the marker stay in place so the next start can recover.
          storeUnavailable = true
          quarantine('restoration failed and the database could not be reopened')
          removeDatabaseFiles(staged)
          throw recoveryError
        }
        rmSync(marker, {force: true})
        removeDatabaseFiles(staged)
        removeDatabaseFiles(previous)
        throw error
      }
      quarantine('snapshot restored; forward reconciliation required')
      rmSync(marker, {force: true})
      removeDatabaseFiles(staged)
      removeDatabaseFiles(previous)
      return {ok: true as const, retainedUncertainKeys: retained, continuity: 'reconciliation-required'}
    },
  }

  /** The recorded approval of a compensation must still be valid, used by this compensation, and by an active approver. */
  function compensationApprovalValid(effect: Row): boolean {
    if (effect.approval === null || effect.approval === undefined) return false
    const approval = store.get('SELECT * FROM compensationApproval WHERE id = ? AND effect = ?', String(effect.approval), String(effect.compensates))
    if (!approval || approval.usedBy !== effect.id || Number(approval.expires) <= observeTime()
      || approval.approver === approval.requester || sessionRevoked(String(approval.approver))
      || approval.profile !== options.profile) return false
    const decision = store.get('SELECT expires, state FROM decision WHERE id = ?', 'decision-' + String(effect.id))
    if (!decision || decision.state !== 'approved' || Number(decision.expires) <= observeTime()) return false
    return (options.approvers ?? []).includes(String(approval.approver))
  }

  function dispatchCompensation(id: string, executor: Executor) {
    const effect = store.get('SELECT * FROM effect WHERE id = ?', id) as Row
    if (continuityState !== 'established' || !continuityStillHolds()) return {outcome: 'reconciliation-required'}
    const attempt = mutate(() => {
      if (continuityState !== 'established') return -1
      const current = store.get('SELECT * FROM effect WHERE id = ?', id) as Row
      const run = store.get('SELECT * FROM run WHERE id = ?', String(current.run)) as Row
      const original = store.get('SELECT * FROM effect WHERE id = ?', String(current.compensates)) as Row
      const outbox = store.get('SELECT * FROM outbox WHERE effect = ?', id)
      const blocked = current.state !== 'reserved' || current.kind !== 'compensation' || !compensationApprovalValid(current)
        || !original || original.state !== 'settled'
        || run.state === 'cancelled' || run.state === 'completed' || !outbox
        || Number(outbox.stopGen) !== Number(run.stopGen) || sessionRevoked(String(run.principal))
        || (original.grantRef !== null && !grantUsable(String(original.grantRef)))
        || Number(workspaceRow().admission) === 0 || admissionStopped || continuityState !== 'established'
      if (blocked) {
        cancelUnsent(id)
        return 0
      }
      const next = Number(effect.attempt) + 1
      store.run("UPDATE effect SET state = 'sent', attempt = ? WHERE id = ? AND state = 'reserved'", next, id)
      appendEvent('Dispatched', String(effect.run), id, String(effect.actionHash))
      return next
    })
    if (attempt === -1) return {outcome: 'reconciliation-required'}
    if (attempt === 0) return {outcome: 'denied'}
    let reply: ExecutorReply | void = undefined
    try {
      const original = store.get('SELECT grantRef FROM effect WHERE id = ?', String(effect.compensates))
      const grant = original && original.grantRef !== null ? store.get('SELECT expires FROM grantRow WHERE id = ?', String(original.grantRef)) : undefined
      const now = observeTime()
      reply = executor({id, attempt, businessKey: String(effect.businessKey), permitUntil: Math.min(now + EXECUTOR_PERMIT_MS, grant ? Number(grant.expires) : Number.POSITIVE_INFINITY)})
    } catch {
      reply = undefined
    }
    if (options.fault === 'after-dispatch') process.exit(86)
    if (reply && reply.acknowledged && reply.receipt) {
      const recorded = api.recordReceipt({effect: id, attempt, ...reply.receipt})
      if (recorded.ok && reply.receipt.disposition === 'received') {
        mutate(() => {
          store.run("UPDATE effect SET state = 'received' WHERE id = ? AND state = 'sent'", id)
        })
        return {outcome: 'received'}
      }
    }
    // Compensation has its own verification. An acknowledgement alone does not
    // settle it, and it is never repeated automatically.
    mutate(() => {
      store.run("UPDATE effect SET state = 'held' WHERE id = ? AND state = 'sent'", id)
      appendEvent('Held', String(effect.run), id, null)
    })
    return {outcome: 'unknown'}
  }

  void existsSync
  return Object.assign(api, {
    /**
     * W04 policy gate created through the composed policy factory. Its
     * checkpoint is stored in the owner database and restored on every start,
     * so a restart without a separately supplied checkpoint keeps the highest
     * observed time, revocations and recorded occurrences. While continuity
     * requires reconciliation, every policy request is denied.
     */
    createPolicyGate(policyOptions: Parameters<typeof policyFeature>[0]) {
      // One policy gate per owner. Independent gates would each write the same
      // checkpoint row, and a stale gate could overwrite another gate's revocation.
      if (sharedPolicyGate) return sharedPolicyGate as unknown as ReturnType<typeof policyFeature>
      const saved = store.get("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'")
      const checkpoint = saved ? String(saved.checkpoint) : policyOptions.checkpoint
      const gate = policyFeature({
        ...policyOptions,
        clock: {wall: new Date(observeTime()).toISOString(), monotonicMs: policyOptions.clock?.monotonicMs ?? policyOptions.fixture.clock.monotonicMs},
        ...(checkpoint === undefined ? {} : {checkpoint}),
      })
      const persist = () => {
        const current = gate.checkpoint()
        const previous = store.get("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'")
        if (previous && previous.checkpoint === current) return
        mutate(() => {
          store.run(`INSERT INTO policyCheckpoint(id, checkpoint, savedAt) VALUES ('w04', ?, ?)
            ON CONFLICT(id) DO UPDATE SET checkpoint = excluded.checkpoint, savedAt = excluded.savedAt`, current, observeTime())
        })
      }
      persist()
      const denied = () => ({ok: false, error: {code: 'UNAVAILABLE', recovery: 'reconciliation required'}})
      const requestMethods = new Set(['retrieve', 'dispatch', 'sendMessage', 'delegate', 'keyReference', 'arm', 'runOccurrence'])
      const wrap = (target: Record<string, unknown>, clientOnly: boolean): Record<string, unknown> => {
        const wrapped: Record<string, unknown> = {}
        for (const property of Object.keys(target)) {
          const value = target[property]
          if (property === 'client' && !clientOnly && value && typeof value === 'object') {
            wrapped[property] = Object.freeze(wrap(value as Record<string, unknown>, true))
          } else if (typeof value === 'function') {
            wrapped[property] = (...args: unknown[]) => {
              if (requestMethods.has(property) && (continuityState !== 'established' || !continuityStillHolds())) return denied()
              const result = (value as (...input: unknown[]) => unknown).apply(target, args)
              persist()
              return result
            }
          } else {
            wrapped[property] = value
          }
        }
        return wrapped
      }
      sharedPolicyGate = wrap(gate as unknown as Record<string, unknown>, false)
      return sharedPolicyGate as unknown as typeof gate
    },
  })
}

export type Owner = ReturnType<typeof openOwner>
