// Confirmation copy of probes-recheck/witness-util.mjs. The witness now uses WAL, so removing,
// snapshotting and restoring the witness include the -wal and -shm files.
// Recheck helpers for the SQLite continuity witness (authority-witness.sqlite).
// The earlier probes read and wrote authority-witness.json. These helpers read and
// write the same {record, mac} content in the witness table instead.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync, writeFileSync, rmSync, existsSync} from 'node:fs'
import {join} from 'node:path'
import {createHmac} from 'node:crypto'

export const APPROVER_CREDENTIALS = {'approver-1': 'synthetic-approver-credential-1'}
export const witnessPath = (dir) => join(dir, 'authority-witness.sqlite')
export const keyPath = (dir) => join(dir, 'authority-witness.key')
export const witnessKey = (dir) => Buffer.from(readFileSync(keyPath(dir), 'utf8').trim(), 'hex')

export function readWitnessContent(dir) {
  const db = new DatabaseSync(witnessPath(dir), {readOnly: true})
  try {
    const row = db.prepare('SELECT content FROM witness WHERE id = 1').get()
    return row ? String(row.content) : undefined
  } finally {
    db.close()
  }
}

export function readWitness(dir) {
  const content = readWitnessContent(dir)
  return content === undefined ? undefined : JSON.parse(content).record
}

export function writeWitnessContent(dir, content) {
  const db = new DatabaseSync(witnessPath(dir))
  try {
    db.exec('PRAGMA busy_timeout=2000')
    db.exec('BEGIN IMMEDIATE')
    db.prepare('INSERT INTO witness(id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content').run(content)
    db.exec('COMMIT')
  } finally {
    db.close()
  }
}

export function writeWitness(dir, record, canonical) {
  const mac = createHmac('sha256', witnessKey(dir)).update(canonical(record)).digest('hex')
  writeWitnessContent(dir, JSON.stringify({record, mac}))
}

/** Equivalent of deleting authority-witness.json: remove the witness database. */
export function removeWitness(dir) {
  for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(witnessPath(dir) + suffix, {force: true})
}

/** Witness database files including WAL, and the key. */
export function witnessFiles(dir) {
  return ['authority-witness.sqlite', 'authority-witness.sqlite-wal', 'authority-witness.sqlite-shm', 'authority-witness.key']
    .filter((name) => existsSync(join(dir, name)))
}

/** Byte snapshot of the witness database and its WAL (owner idle). */
export function snapshotWitness(dir) {
  const files = {}
  for (const suffix of ['', '-wal']) {
    const file = witnessPath(dir) + suffix
    if (existsSync(file)) files[suffix] = readFileSync(file)
  }
  return files
}

/** Put a byte snapshot back (owner closed), simulating lost later witness writes. */
export function restoreWitness(dir, files) {
  for (const suffix of ['', '-wal', '-shm']) rmSync(witnessPath(dir) + suffix, {force: true})
  for (const [suffix, bytes] of Object.entries(files)) writeFileSync(witnessPath(dir) + suffix, bytes)
}
