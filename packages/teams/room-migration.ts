// X03a — Atomic W05 Durable Room Projection Cutover (MIGRATION.md).
// COPY-FIRST: Preserves GL04 (at-most-once write), GL11 (interrupt fence), and
// GL13 (reconciliation) invariants. Zero external effects during import;
// legacy writer is fenced before import and refused after pointer activation.
import {createHash} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import type {V4OwnerExtension} from '../../apps/owner/v4.ts'

export interface LegacyRoomMigrationOptions {
  legacyDb: DatabaseSync
  owner: V4OwnerExtension
  roomId: string
  migrationId: string
  batchSize?: number
  faultAfterBatch?: number
  onExternalEffect?: () => void
}

export interface LegacyRoomMigrationResult {
  ok: true
  roomId: string
  migrationId: string
  importedCount: number
  lastSeq: number
  rollingDigest: string
  activated: boolean
}

type Row = Record<string, unknown>

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function migrateLegacyRoomToW05(options: LegacyRoomMigrationOptions): LegacyRoomMigrationResult {
  const {legacyDb, owner, roomId, migrationId} = options
  const batchSize = options.batchSize ?? 32
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) {
    throw Error('batchSize must be 1..500')
  }

  // Step 1: Fence legacy writer before importing any batch.
  legacyDb.exec('BEGIN IMMEDIATE')
  try {
    legacyDb
      .prepare('INSERT INTO migration_fence(roster, fenced, migratedTo) VALUES (?, 1, ?) ON CONFLICT(roster) DO UPDATE SET fenced=1, migratedTo=excluded.migratedTo')
      .run(roomId, owner.workspaceId)
    legacyDb.exec('COMMIT')
  } catch (error) {
    if (legacyDb.isTransaction) legacyDb.exec('ROLLBACK')
    throw error
  }

  // Load or initialize durable migration cursor in W05 owner extension.
  const state = owner.state()
  const existingCursor = owner.db
    .prepare('SELECT * FROM v4_migration_cursors WHERE workspaceId=? AND migrationId=?')
    .get(owner.workspaceId, migrationId) as Row | undefined

  let lastSeq = existingCursor ? Number(existingCursor.lastSeq) : 0
  let rollingDigest = existingCursor ? String(existingCursor.rollingDigest) : sha256(`${owner.workspaceId}:${roomId}:init`)
  let importedCount = Number(
    (
      owner.db
        .prepare('SELECT COUNT(*) AS n FROM v4_room_projections WHERE workspaceId=? AND roomId=?')
        .get(owner.workspaceId, roomId) as Row
    ).n,
  )

  if (existingCursor && String(existingCursor.state) === 'activated') {
    return {
      ok: true,
      roomId,
      migrationId,
      importedCount,
      lastSeq,
      rollingDigest,
      activated: true,
    }
  }

  const allLegacyRows = legacyDb
    .prepare('SELECT seq, revision, text, recipients FROM team_messages WHERE roster=? AND seq>? ORDER BY seq ASC')
    .all(roomId, lastSeq) as Row[]

  let expectedSeq = lastSeq + 1
  for (const row of allLegacyRows) {
    const seq = Number(row.seq)
    if (seq !== expectedSeq) {
      throw Error(`sequence gap detected during migration of ${roomId}: expected ${expectedSeq}, observed ${seq}`)
    }
    expectedSeq++
  }

  let batchesProcessed = 0
  for (let offset = 0; offset < allLegacyRows.length; offset += batchSize) {
    const batch = allLegacyRows.slice(offset, offset + batchSize)
    owner.db.exec('BEGIN IMMEDIATE')
    try {
      for (const row of batch) {
        const seq = Number(row.seq)
        const revision = Number(row.revision)
        const text = String(row.text)
        const recipientsJson = String(row.recipients)
        const bodyJson = JSON.stringify({text})
        const bodyHash = sha256(`${seq}:${revision}:${text}:${recipientsJson}`)
        const postId = `migrated-${roomId}-${seq}`

        const priorRow = owner.db
          .prepare('SELECT bodyHash FROM v4_room_projections WHERE workspaceId=? AND roomId=? AND seq=?')
          .get(owner.workspaceId, roomId, seq) as Row | undefined
        if (priorRow) {
          if (String(priorRow.bodyHash) !== bodyHash) {
            throw Error(`CONFLICT: duplicate batch digest mismatch at seq ${seq}`)
          }
        } else {
          owner.db
            .prepare(
              `INSERT INTO v4_room_projections(
                workspaceId, roomId, seq, postId, revision, senderId, recipientsJson,
                visibility, turnId, bodyHash, bodyJson, migratedFrom, createdAt
              ) VALUES (?, ?, ?, ?, ?, 'legacy-user', ?, 'shared', ?, ?, ?, ?, ?)`,
            )
            .run(
              owner.workspaceId,
              roomId,
              seq,
              postId,
              revision,
              recipientsJson,
              `turn-${seq}`,
              bodyHash,
              bodyJson,
              migrationId,
              Date.now(),
            )
          importedCount++
        }
        rollingDigest = sha256(`${rollingDigest}:${bodyHash}`)
        lastSeq = seq
      }

      owner.db
        .prepare(
          `INSERT INTO v4_migration_cursors(
            workspaceId, migrationId, sourceGeneration, lastSeq, schemaVersion, epoch, rollingDigest, state, activatedAt
          ) VALUES (?, ?, 1, ?, 1, ?, ?, 'copying', NULL)
          ON CONFLICT(workspaceId, migrationId) DO UPDATE SET
            lastSeq=excluded.lastSeq, epoch=excluded.epoch, rollingDigest=excluded.rollingDigest, state='copying'`,
        )
        .run(owner.workspaceId, migrationId, lastSeq, state.epoch, rollingDigest)
      owner.db.exec('COMMIT')
    } catch (error) {
      if (owner.db.isTransaction) owner.db.exec('ROLLBACK')
      throw error
    }

    batchesProcessed++
    if (options.faultAfterBatch !== undefined && batchesProcessed === options.faultAfterBatch) {
      throw Error(`injected migration interruption after batch ${batchesProcessed}`)
    }
  }

  // Flip single versioned activation pointer atomically.
  owner.db.exec('BEGIN IMMEDIATE')
  try {
    owner.db
      .prepare(
        `INSERT INTO v4_migration_cursors(
          workspaceId, migrationId, sourceGeneration, lastSeq, schemaVersion, epoch, rollingDigest, state, activatedAt
        ) VALUES (?, ?, 1, ?, 1, ?, ?, 'activated', ?)
        ON CONFLICT(workspaceId, migrationId) DO UPDATE SET
          lastSeq=excluded.lastSeq, epoch=excluded.epoch, rollingDigest=excluded.rollingDigest, state='activated', activatedAt=excluded.activatedAt`,
      )
      .run(owner.workspaceId, migrationId, lastSeq, state.epoch, rollingDigest, Date.now())
    owner.db.exec('COMMIT')
  } catch (error) {
    if (owner.db.isTransaction) owner.db.exec('ROLLBACK')
    throw error
  }

  return {
    ok: true,
    roomId,
    migrationId,
    importedCount,
    lastSeq,
    rollingDigest,
    activated: true,
  }
}

export function openV4RoomProjection(owner: V4OwnerExtension) {
  function isLegacyFenced(legacyDb: DatabaseSync, roomId: string): boolean {
    const row = legacyDb.prepare('SELECT fenced FROM migration_fence WHERE roster=?').get(roomId) as Row | undefined
    return row !== undefined && Number(row.fenced) === 1
  }

  function assertLegacyWritable(legacyDb: DatabaseSync, roomId: string): void {
    if (isLegacyFenced(legacyDb, roomId)) {
      throw Error(`Legacy writer fenced for migrated room ${roomId}; open through W05 owner projection`)
    }
  }

  function listRoomPosts(roomId: string) {
    const rows = owner.db
      .prepare('SELECT seq, postId, revision, senderId, recipientsJson, visibility, bodyJson FROM v4_room_projections WHERE workspaceId=? AND roomId=? ORDER BY seq ASC')
      .all(owner.workspaceId, roomId) as Row[]
    return rows.map((row) => ({
      seq: Number(row.seq),
      postId: String(row.postId),
      revision: Number(row.revision),
      senderId: String(row.senderId),
      recipients: JSON.parse(String(row.recipientsJson)) as string[],
      visibility: String(row.visibility),
      body: JSON.parse(String(row.bodyJson)) as {text: string},
    }))
  }

  return {isLegacyFenced, assertLegacyWritable, listRoomPosts}
}
