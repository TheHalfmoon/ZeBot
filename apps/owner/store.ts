// W05 durable store.
// Adapted from Zain C75 packages/shared/src/nodeSqliteClient.ts (pinned blob
// a5f58e66773f162473b212e3e4f5f313fcbb95bb): the node:sqlite connection, WAL,
// synchronous FULL and BEGIN IMMEDIATE write transactions are kept. The Effect
// layer, reader workers and checkpoint worker are replaced by synchronous calls
// on the single owner connection. The single-writer lock follows the SQLite
// BEGIN IMMEDIATE lock in labs/owner-spike/guard.ts. Inherited T3 Code MIT
// notice: apps/owner/notices/T3-Code-LICENSE.txt.
//
// Node built-in SQLite is limited to disposable synthetic trials. Personal data
// stays disabled until a qualified encrypted driver and WAL/restore proof exist.
import {DatabaseSync} from 'node:sqlite'
import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, openSync, fsyncSync, closeSync, copyFileSync, rmSync, readdirSync, statSync} from 'node:fs'
import {dirname, join, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

export const SCHEMA_VERSION = 2
export const BUSY_TIMEOUT_MS = 250

type Row = Record<string, unknown>

const MODULUS = 1n << 64n

/** Columns of each authority table covered by the continuity witness. */
export const AUTHORITY_COLUMNS: Record<string, string[]> = {
  // The observed time high-water mark changes without an authority change and is
  // compared separately through the witness highestTime.
  workspace: ['id', 'ownerKey', 'epoch', 'seq', 'fence', 'schemaVersion', 'keyVersion', 'stopGeneration', 'profile', 'authoritySeq', 'admission', 'storageMode'],
  member: ['subject', 'role', 'keyRef', 'authEpoch', 'revokedAt'],
  grantRow: ['id', 'subject', 'scopeRef', 'version', 'device', 'expires', 'revokedAt'],
  run: ['id', 'thread', 'bot', 'botVersion', 'principal', 'parent', 'rev', 'epoch', 'stopGen', 'state', 'deadline'],
  effect: ['id', 'run', 'step', 'rev', 'businessKey', 'executor', 'generation', 'actionHash', 'grantRef', 'state', 'attempt', 'kind', 'compensates', 'approval'],
  outbox: ['effect', 'due', 'claimUntil', 'attempt', 'priority', 'stopGen'],
  receipt: ['effect', 'attempt', 'source', 'receiptRef', 'digest', 'disposition'],
  occurrence: ['schedule', 'slot', 'run', 'state', 'dueAt', 'deadline', 'epoch', 'ownerKey', 'zone', 'localTime'],
  schedule: ['id', 'ownerKey', 'zone', 'wallRule', 'start', 'end', 'missedPolicy', 'next', 'grantRef', 'epoch', 'state'],
  reservation: ['effect', 'budget', 'amount', 'status'],
  budget: ['id', 'scope', 'period', 'currency', 'cap', 'held', 'spent'],
  tombstone: ['object', 'version', 'seq', 'reason'],
  command: ['id', 'principal', 'digest', 'replyRef', 'seq'],
  inbox: ['principal', 'channel', 'originalId', 'digest', 'run'],
  verification: ['effect', 'reader', 'expectedHash', 'observedHash', 'state', 'evidenceRef'],
  consumedKey: ['businessKey', 'effect', 'consumedAt'],
  decision: ['id', 'run', 'step', 'rev', 'actionHash', 'epoch', 'expires', 'state', 'approver'],
  compensationApproval: ['id', 'effect', 'approver', 'requester', 'profile', 'expires', 'usedBy', 'createdAt'],
  policyCheckpoint: ['id', 'checkpoint', 'savedAt'],
  event: ['seq', 'id', 'run', 'rev', 'kind', 'cause', 'at', 'payloadRef', 'hash', 'prevHash'],
}

function rowLimbs(name: string, json: string, key: Buffer): bigint[] {
  const values = JSON.parse(json) as unknown[]
  // Keyed row hashes prevent engineered collisions by someone who can write the
  // database but does not hold the witness key.
  const digest = createHmac('sha256', key).update(name + '\0' + canonical(values)).digest()
  return [0, 1, 2, 3].map((index) => digest.readBigUInt64BE(index * 8))
}

export function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return '{' + entries.map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}'
  }
  return JSON.stringify(value) ?? 'null'
}

function writeDurable(path: string, content: string | Buffer): void {
  const temporary = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  const fd = openSync(temporary, 'wx', 0o600)
  try {
    writeFileSync(fd, content)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(temporary, path)
}

/**
 * Single local owner lock. The OS releases it when the holding process exits.
 * The same lock is taken in the database directory and in the witness
 * directory, so a second owner that opens a copy of the database with the
 * shared witness is refused while the first owner runs.
 */
// Held lock connections stay referenced here until they are released, so garbage
// collection cannot close a lock while its process is still running.
const heldLocks = new Set<DatabaseSync>()

export function claimOwner(directory: string, profile: string, label = 'owner'): () => void {
  const safe = profile.replace(/[^A-Za-z0-9_-]/g, '_')
  mkdirSync(directory, {recursive: true})
  const lock = new DatabaseSync(join(directory, `${label}-${safe}.lock`), {allowExtension: false})
  try {
    lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE')
  } catch {
    lock.close()
    throw Error('another owner already holds this profile')
  }
  heldLocks.add(lock)
  return () => {
    try { lock.exec('ROLLBACK') } catch { /* already released */ }
    lock.close()
    heldLocks.delete(lock)
  }
}

export function migrationSql(version: number): string {
  const file = fileURLToPath(new URL(`./migrations/${String(version).padStart(3, '0')}.sql`, import.meta.url))
  return readFileSync(file, 'utf8')
}

export interface StoreOptions {
  database: string
  migrationFault?: string
  accumulatorKey: Buffer
}

export class Store {
  readonly db: DatabaseSync
  readonly path: string
  private readonly accumulatorKey: Buffer

  constructor(options: StoreOptions) {
    this.accumulatorKey = options.accumulatorKey
    this.path = resolve(options.database)
    mkdirSync(dirname(this.path), {recursive: true})
    if (this.path.startsWith('\\\\') || this.path.startsWith('//')) throw Error('network filesystems are not supported')
    if (existsSync(this.path) && statSync(this.path).size > 0) {
      const header = readFileSync(this.path).subarray(0, 16).toString('latin1')
      if (header !== 'SQLite format 3\u0000') throw Error('database is not a readable synthetic SQLite store')
    }
    this.db = new DatabaseSync(this.path, {allowExtension: false})
    try {
      this.db.exec(`PRAGMA busy_timeout=${BUSY_TIMEOUT_MS}; PRAGMA foreign_keys=ON;`)
      const version = Number((this.db.prepare('PRAGMA user_version').get() as Row).user_version)
      if (version > SCHEMA_VERSION) throw Error(`incompatible database version ${version}; supported version is ${SCHEMA_VERSION}`)
      if (version < SCHEMA_VERSION) this.migrate(version, options.migrationFault)
      this.installAccumulator()
      const mode = this.db.prepare('PRAGMA journal_mode=WAL').get() as Row
      if (String(mode.journal_mode).toLowerCase() !== 'wal') throw Error('WAL journal mode is unavailable')
      this.db.exec('PRAGMA synchronous=FULL;')
      const check = this.db.prepare('PRAGMA quick_check').get() as Row
      if (check.quick_check !== 'ok') throw Error('database integrity check failed')
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  private migrate(from: number, fault?: string): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      if (from < 1) {
        const existing = (this.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get() as Row).n
        if (Number(existing) > 0) throw Error('incompatible database version 0 with existing tables')
        const sql = migrationSql(1)
        this.db.exec(sql)
        this.db.prepare('INSERT INTO migrationLog(version, name, appliedAt, digest) VALUES (?, ?, ?, ?)')
          .run(1, '001.sql', Date.now(), sha256(sql))
      }
      if (from < 2) {
        const sql = migrationSql(2)
        this.db.exec(sql)
        this.db.prepare('INSERT INTO migrationLog(version, name, appliedAt, digest) VALUES (?, ?, ?, ?)')
          .run(2, '002.sql', Date.now(), sha256(sql))
      }
      if (fault === 'before-commit') throw Error('interrupted migration before commit')
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
      this.db.exec('COMMIT')
    } catch (error) {
      try { this.db.exec('ROLLBACK') } catch { /* transaction already closed */ }
      const message = error instanceof Error ? error.message : String(error)
      throw Error(message.startsWith('incompatible') ? message : `migration failed and was rolled back: ${message}`)
    }
  }

  transaction<T>(body: () => T, fault?: string): T {
    this.db.exec('BEGIN IMMEDIATE')
    let result: T
    try {
      result = body()
      if (fault === 'before-commit') process.exit(86)
    } catch (error) {
      try { this.db.exec('ROLLBACK') } catch { /* transaction already closed */ }
      throw error
    }
    this.db.exec('COMMIT')
    if (fault === 'after-commit') process.exit(86)
    return result
  }

  all(sql: string, ...params: (string | number | null)[]): Row[] {
    return this.db.prepare(sql).all(...params) as Row[]
  }

  get(sql: string, ...params: (string | number | null)[]): Row | undefined {
    return this.db.prepare(sql).get(...params) as Row | undefined
  }

  run(sql: string, ...params: (string | number | null)[]): void {
    this.db.prepare(sql).run(...params)
  }

  count(table: string): number {
    if (!/^[A-Za-z]+$/.test(table)) throw Error('invalid table')
    return Number((this.get(`SELECT count(*) AS n FROM "${table}"`) as Row).n)
  }

  /**
   * Install the incremental authority accumulator. Each authority table has
   * triggers that add the SHA-256 of an inserted row and subtract the SHA-256
   * of a deleted or replaced row, modulo 2^256 for each of four 64-bit limbs.
   * The digest of the accumulators changes whenever any covered row changes.
   */
  installAccumulator(): void {
    // The function updates the accumulator, so it must not be treated as deterministic.
    this.db.function('zebot_acc', {deterministic: false}, (name, operation, json) => {
      const limbs = rowLimbs(String(name), String(json), this.accumulatorKey)
      const sign = operation === 'add' ? 1n : -1n
      const current = this.db.prepare('SELECT acc0, acc1, acc2, acc3, rows FROM authorityAccumulator WHERE name = ?').get(String(name)) as Row | undefined
      const next = [0, 1, 2, 3].map((index) => {
        const base = current ? BigInt('0x' + String(current[`acc${index}`])) : 0n
        return ((base + sign * limbs[index]! + MODULUS) % MODULUS).toString(16).padStart(16, '0')
      })
      const rows = (current ? Number(current.rows) : 0) + Number(sign)
      this.db.prepare(`INSERT INTO authorityAccumulator(name, acc0, acc1, acc2, acc3, rows) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(name) DO UPDATE SET acc0 = excluded.acc0, acc1 = excluded.acc1, acc2 = excluded.acc2, acc3 = excluded.acc3, rows = excluded.rows`)
        .run(String(name), next[0]!, next[1]!, next[2]!, next[3]!, rows)
      return 1
    })
    for (const [name, columns] of Object.entries(AUTHORITY_COLUMNS)) {
      const json = (prefix: string) => `json_array(${columns.map((column) => `${prefix}."${column}"`).join(', ')})`
      this.db.exec(`
        CREATE TRIGGER IF NOT EXISTS "acc_${name}_insert" AFTER INSERT ON "${name}"
        BEGIN SELECT zebot_acc('${name}', 'add', ${json('NEW')}); END;
        CREATE TRIGGER IF NOT EXISTS "acc_${name}_delete" AFTER DELETE ON "${name}"
        BEGIN SELECT zebot_acc('${name}', 'remove', ${json('OLD')}); END;
        CREATE TRIGGER IF NOT EXISTS "acc_${name}_update" AFTER UPDATE ON "${name}"
        BEGIN
          SELECT zebot_acc('${name}', 'remove', ${json('OLD')});
          SELECT zebot_acc('${name}', 'add', ${json('NEW')});
        END;`)
    }
    const initialized = this.count('authorityAccumulator')
    if (initialized === 0 && Object.keys(AUTHORITY_COLUMNS).some((name) => this.count(name) > 0)) this.rebuildAccumulator()
  }

  rebuildAccumulator(): void {
    this.db.exec('DELETE FROM authorityAccumulator')
    for (const name of Object.keys(AUTHORITY_COLUMNS)) {
      for (const row of this.authorityRows(name)) {
        this.db.prepare("SELECT zebot_acc(?, 'add', ?)").get(name, JSON.stringify(row))
      }
    }
  }

  private authorityRows(name: string): unknown[][] {
    const columns = AUTHORITY_COLUMNS[name]!
    return this.all(`SELECT ${columns.map((column) => `"${column}"`).join(', ')} FROM "${name}" ORDER BY rowid`)
      .map((row) => columns.map((column) => row[column] ?? null))
  }

  /** Full recomputation from the tables, used to verify the stored accumulator at startup. */
  recomputedAccumulator(): string {
    const state: Record<string, unknown> = {}
    for (const name of Object.keys(AUTHORITY_COLUMNS)) {
      const sum = [0n, 0n, 0n, 0n]
      const rows = this.authorityRows(name)
      for (const row of rows) {
        const limbs = rowLimbs(name, JSON.stringify(row), this.accumulatorKey)
        for (let index = 0; index < 4; index++) sum[index] = (sum[index]! + limbs[index]!) % MODULUS
      }
      state[name] = {limbs: sum.map((value) => value.toString(16).padStart(16, '0')), rows: rows.length}
    }
    return sha256(canonical(state))
  }

  accumulatorDigest(): string {
    const state: Record<string, unknown> = {}
    for (const row of this.all('SELECT * FROM authorityAccumulator ORDER BY name')) {
      if (Number(row.rows) === 0 && ['acc0', 'acc1', 'acc2', 'acc3'].every((key) => /^0+$/.test(String(row[key])))) continue
      state[String(row.name)] = {limbs: [row.acc0, row.acc1, row.acc2, row.acc3], rows: Number(row.rows)}
    }
    for (const name of Object.keys(AUTHORITY_COLUMNS)) {
      if (!(name in state)) state[name] = {limbs: ['0'.repeat(16), '0'.repeat(16), '0'.repeat(16), '0'.repeat(16)], rows: 0}
    }
    return sha256(canonical(state))
  }

  /** Digest of the authority state that the protected witness covers. */
  authorityDigest(): string {
    return this.accumulatorDigest()
  }

  accumulatorMatches(): boolean {
    return this.accumulatorDigest() === this.recomputedAccumulator()
  }

  /**
   * Consistent snapshot through VACUUM INTO, including committed WAL pages.
   * Active grants are removed from the snapshot, as the backup contract requires.
   */
  backup(destination: string): void {
    const target = resolve(destination)
    if (target.toLowerCase() === this.path.toLowerCase()) throw Error('backup destination is the live database')
    rmSync(target, {force: true})
    this.db.prepare('VACUUM INTO ?').run(target)
    const copy = new DatabaseSync(target, {allowExtension: false})
    try {
      copy.function('zebot_acc', (_name: unknown, _operation: unknown, _json: unknown) => 1)
      copy.exec('PRAGMA foreign_keys=OFF;')
      copy.exec('UPDATE effect SET grantRef = NULL;')
      copy.exec('UPDATE schedule SET grantRef = NULL;')
      copy.exec('DELETE FROM grantRow;')
      // Remove active W04 grants from the stored checkpoint, and keep revoked
      // grants, revoked session generations, epochs and the time high-water mark.
      const saved = copy.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get() as Row | undefined
      if (saved) {
        const checkpoint = JSON.parse(String(saved.checkpoint)) as {grants?: {grants?: {id: string; state?: string}[]; reserved?: unknown[]; children?: unknown[]}}
        if (checkpoint.grants && Array.isArray(checkpoint.grants.grants)) {
          const revoked = checkpoint.grants.grants.filter((grant) => grant.state === 'revoked')
          const revokedIds = new Set(revoked.map((grant) => grant.id))
          checkpoint.grants = {
            grants: revoked,
            reserved: (checkpoint.grants.reserved ?? []).filter((entry) => Array.isArray(entry) && revokedIds.has(String(entry[0]))),
            children: (checkpoint.grants.children ?? []).filter((entry) => Array.isArray(entry) && revokedIds.has(String(entry[0]))),
          }
          copy.prepare("UPDATE policyCheckpoint SET checkpoint = ? WHERE id = 'w04'").run(JSON.stringify(checkpoint))
        }
      }
      copy.exec('DELETE FROM authorityAccumulator;')
    } finally {
      copy.close()
    }
    const fd = openSync(target, 'r+')
    try { fsyncSync(fd) } finally { closeSync(fd) }
  }

  close(): void {
    this.db.close()
  }
}

export interface WitnessRecord {
  version: 1
  workspace: string
  profile: string
  phase: 'final' | 'pending'
  authoritySeq: number
  dbSeq: number
  digest: string
  highestEpoch: number
  fence: number
  highestTime: number
  consumedWatermark: number
  pendingHolds: string[]
  deletionFloor: number
  previousDigest?: string
  previousSeq?: number
  database?: string
}

/**
 * Synthetic protected continuity witness kept outside the database directory,
 * and therefore outside a database backup. It is authenticated with a key held
 * in the same directory. This detects missing, corrupted and rewound database
 * state while the witness survives. It is not the rollback-resistant,
 * non-exportable device identity that W46 requires, so a rollback of the whole
 * machine including this directory remains a W46 obligation.
 */
export class Witness {
  readonly directory: string
  readonly file: string
  private readonly legacyFile: string
  private readonly keyFile: string
  private connection: DatabaseSync | undefined

  constructor(directory: string) {
    this.directory = resolve(directory)
    // The witness is a SQLite database updated in place with synchronous FULL.
    // Windows cannot flush a directory entry after a file rename, so an
    // in-place transactional update avoids losing the newest record to a
    // power loss after the rename.
    this.file = join(this.directory, 'authority-witness.sqlite')
    this.legacyFile = join(this.directory, 'authority-witness.json')
    this.keyFile = join(this.directory, 'authority-witness.key')
  }

  exists(): boolean {
    return existsSync(this.file) || existsSync(this.legacyFile) || existsSync(this.keyFile)
  }

  private database(): DatabaseSync {
    if (!this.connection) {
      this.connection = new DatabaseSync(this.file, {allowExtension: false})
      // WAL commits append to the write-ahead log and do not delete a journal
      // file, so the commit point does not depend on a directory entry change.
      this.connection.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=250;')
      const mode = this.connection.prepare('PRAGMA journal_mode').get() as Row
      if (String(mode.journal_mode).toLowerCase() !== 'wal') throw Error('witness WAL journal mode is unavailable')
      this.connection.exec('CREATE TABLE IF NOT EXISTS witness(id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)')
    }
    return this.connection
  }

  close(): void {
    this.connection?.close()
    this.connection = undefined
  }

  keyBytes(): Buffer | undefined {
    return this.key()
  }

  initializeKey(): void {
    mkdirSync(this.directory, {recursive: true})
    if (!existsSync(this.keyFile)) writeDurable(this.keyFile, randomBytes(32).toString('hex'))
  }

  private key(): Buffer | undefined {
    if (!existsSync(this.keyFile)) return undefined
    const text = readFileSync(this.keyFile, 'utf8').trim()
    if (!/^[0-9a-f]{64}$/.test(text)) return undefined
    return Buffer.from(text, 'hex')
  }

  private mac(record: WitnessRecord, key: Buffer): string {
    return createHmac('sha256', key).update(canonical(record)).digest('hex')
  }

  read(): {ok: true; record: WitnessRecord} | {ok: false; reason: string} {
    if (!existsSync(this.file)) return {ok: false, reason: 'witness missing'}
    const key = this.key()
    if (!key) return {ok: false, reason: 'witness key missing or invalid'}
    let parsed: unknown
    try {
      const row = this.database().prepare('SELECT content FROM witness WHERE id = 1').get() as Row | undefined
      if (!row) return {ok: false, reason: 'witness missing'}
      parsed = JSON.parse(String(row.content))
    } catch {
      return {ok: false, reason: 'witness unreadable'}
    }
    if (!parsed || typeof parsed !== 'object') return {ok: false, reason: 'witness malformed'}
    const {record, mac} = parsed as {record?: WitnessRecord; mac?: unknown}
    if (!record || typeof mac !== 'string' || record.version !== 1) return {ok: false, reason: 'witness malformed'}
    const expected = Buffer.from(this.mac(record, key), 'hex')
    const actual = Buffer.from(mac, 'hex')
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return {ok: false, reason: 'witness authentication failed'}
    return {ok: true, record}
  }

  write(record: WitnessRecord): void {
    const key = this.key()
    if (!key) throw Error('witness key unavailable')
    const db = this.database()
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(`INSERT INTO witness(id, content) VALUES (1, ?)
        ON CONFLICT(id) DO UPDATE SET content = excluded.content`).run(JSON.stringify({record, mac: this.mac(record, key)}))
      db.exec('COMMIT')
    } catch (error) {
      try { db.exec('ROLLBACK') } catch { /* transaction already closed */ }
      throw error
    }
  }
}

export function witnessFiles(directory: string): string[] {
  const dir = resolve(directory)
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.startsWith('authority-witness.')).map((name) => join(dir, name))
}

export function isInside(child: string, parent: string): boolean {
  const a = resolve(child) + sep
  const b = resolve(parent) + sep
  return a.toLowerCase().startsWith(b.toLowerCase())
}

export function restoreFile(snapshot: string, database: string, workspace: string): void {
  const target = resolve(database)
  const source = resolve(snapshot)
  if (source.toLowerCase() === target.toLowerCase()) throw Error('snapshot is the live database')
  const header = readFileSync(source).subarray(0, 16).toString('latin1')
  if (header !== 'SQLite format 3\u0000') throw Error('snapshot is not a SQLite database')
  const probe = new DatabaseSync(source, {readOnly: true})
  try {
    const version = Number((probe.prepare('PRAGMA user_version').get() as Row).user_version)
    if (version < 1 || version > SCHEMA_VERSION) throw Error(`incompatible snapshot version ${version}`)
    const row = probe.prepare('SELECT id FROM workspace WHERE id = ?').get(workspace)
    if (!row) throw Error('snapshot belongs to a different workspace')
  } finally {
    probe.close()
  }
  copyFileSync(source, target)
  const fd = openSync(target, 'r+')
  try { fsyncSync(fd) } finally { closeSync(fd) }
  for (const suffix of ['-wal', '-shm']) rmSync(target + suffix, {force: true})
}
