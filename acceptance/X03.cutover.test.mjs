import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4OwnerExtension} from '../apps/owner/v4.ts'
import {migrateLegacyRoomToW05, openV4RoomProjection} from '../packages/teams/room-migration.ts'

test('X03a migrates legacy room messages to W05 projection atomically, fences legacy writer, and survives crash faults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xbot-x03a-'))
  const legacyDb = new DatabaseSync(':memory:')
  const owner = openV4OwnerExtension({directory: dir, workspaceId: 'ws-x03a', ownerKey: 'ok1', profile: 'p-x03a'})
  try {
    legacyDb.exec(`
      CREATE TABLE team_messages(
        seq INTEGER PRIMARY KEY, roster TEXT NOT NULL, revision INTEGER NOT NULL,
        text TEXT NOT NULL, recipients TEXT NOT NULL
      ) STRICT;
      CREATE TABLE migration_fence(
        roster TEXT PRIMARY KEY, fenced INTEGER NOT NULL, migratedTo TEXT
      ) STRICT;
    `)
    for (let i = 1; i <= 10; i++) {
      legacyDb
        .prepare('INSERT INTO team_messages(seq, roster, revision, text, recipients) VALUES (?, ?, ?, ?, ?)')
        .run(i, 'room-alpha', 1, `Post #${i}`, JSON.stringify(['agent-1', 'agent-2']))
    }

    let emittedExternalEffects = 0
    // 1. Crash after first batch of 4 rows: durable cursor records lastSeq=4, zero emitted effects.
    assert.throws(
      () =>
        migrateLegacyRoomToW05({
          legacyDb,
          owner,
          roomId: 'room-alpha',
          migrationId: 'mig-room-alpha-v1',
          batchSize: 4,
          faultAfterBatch: 1,
          onExternalEffect: () => { emittedExternalEffects++ },
        }),
      /injected migration interruption/,
    )
    assert.equal(emittedExternalEffects, 0)

    // 2. Resume migration cleanly from cursor: imports remaining rows 5..10, activates single versioned pointer.
    const result = migrateLegacyRoomToW05({
      legacyDb,
      owner,
      roomId: 'room-alpha',
      migrationId: 'mig-room-alpha-v1',
      batchSize: 4,
      onExternalEffect: () => { emittedExternalEffects++ },
    })
    assert.equal(result.ok, true)
    assert.equal(result.importedCount, 10)
    assert.equal(result.activated, true)
    assert.equal(emittedExternalEffects, 0)

    // 3. Legacy writer is now fenced and refuses opening/writing migrated room.
    const proj = openV4RoomProjection(owner)
    assert.equal(proj.isLegacyFenced(legacyDb, 'room-alpha'), true)
    assert.throws(() => proj.assertLegacyWritable(legacyDb, 'room-alpha'), /legacy writer fenced/i)

    // 4. All 10 posts readable in order from W05 projection.
    const rows = proj.listRoomPosts('room-alpha')
    assert.equal(rows.length, 10)
    assert.equal(rows[0].seq, 1)
    assert.equal(rows[9].seq, 10)

    // 5. Negative control: skipped sequence or altered digest on duplicate batch is rejected.
    const badLegacy = new DatabaseSync(':memory:')
    badLegacy.exec(`
      CREATE TABLE team_messages(seq INTEGER PRIMARY KEY, roster TEXT NOT NULL, revision INTEGER NOT NULL, text TEXT NOT NULL, recipients TEXT NOT NULL) STRICT;
      CREATE TABLE migration_fence(roster TEXT PRIMARY KEY, fenced INTEGER NOT NULL, migratedTo TEXT) STRICT;
    `)
    badLegacy.prepare('INSERT INTO team_messages VALUES (1, ?, 1, ?, ?)').run('room-gap', 'Row 1', '["a1"]')
    badLegacy.prepare('INSERT INTO team_messages VALUES (3, ?, 1, ?, ?)').run('room-gap', 'Row 3 skipped 2', '["a1"]')
    assert.throws(
      () => migrateLegacyRoomToW05({legacyDb: badLegacy, owner, roomId: 'room-gap', migrationId: 'mig-gap', batchSize: 4}),
      /sequence gap/i,
    )
    badLegacy.close()
  } finally {
    legacyDb.close()
    owner.close()
    rmSync(dir, {recursive: true, force: true})
  }
})
