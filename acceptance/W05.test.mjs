import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync, copyFileSync, mkdirSync, linkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync, spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import * as owner from '../apps/owner/index.ts'
import {Store, Witness} from '../apps/owner/store.ts'

const fixture = JSON.parse(readFileSync('fixtures/W05.json', 'utf8'))
const roots = []

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'zebot-w05-'))
  roots.push(root)
  const data = join(root, 'data')
  const witness = join(root, 'protected')
  mkdirSync(data)
  mkdirSync(witness)
  return {root, data, witness, database: join(data, 'owner.sqlite')}
}

function open(place, options = {}) {
  return owner.openOwner({
    database: place.database,
    witnessDirectory: options.witnessDirectory === undefined ? place.witness : options.witnessDirectory,
    workspace: fixture.workspace,
    ownerKey: fixture.ownerKey,
    profile: fixture.profile,
    wallClock: () => options.wall ?? fixture.clock.wall,
    approvers: ['approver-1'],
    approverCredentials: {'approver-1': 'synthetic-approver-credential-1'},
    ...options.extra,
  })
}

function prepare(gate) {
  gate.addGrant(fixture.grant)
  gate.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
}

function submit(gate, changes = {}) {
  return gate.submit({
    principal: fixture.principal,
    channel: fixture.channel,
    originalId: fixture.command.originalId,
    commandId: fixture.command.id,
    content: fixture.command.text,
    run: fixture.command.run,
    ...changes,
  })
}

function reserve(gate, changes = {}) {
  return gate.reserveEffect({...fixture.effect, budget: fixture.budget.id, ...changes})
}

// Independent observer: an external executor log that records every send the
// owner hands to the executor. It is separate from the owner database.
function executorLog(place) {
  const file = join(place.root, 'executor-observer.log')
  return {
    file,
    send(effect) {
      writeFileSync(file, `${effect.id}:${effect.attempt}\n`, {flag: 'a'})
    },
    count() {
      return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).length : 0
    },
  }
}

function child(place, operation, fault, extra = {}) {
  return spawnSync(process.execPath, [
    'apps/owner/main.ts', operation,
    '--database', place.database,
    '--witness', place.witness,
    '--workspace', fixture.workspace,
    '--owner-key', fixture.ownerKey,
    '--profile', fixture.profile,
    '--wall', String(extra.wall ?? fixture.clock.wall),
    '--fault', fault,
    '--observer', join(place.root, 'executor-observer.log'),
    '--fixture', 'fixtures/W05.json',
  ], {encoding: 'utf8'})
}

test.after(() => {
  for (const root of roots) rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100})
})

test('AW05 commits inbox, run, event and command receipt in one transaction and deduplicates retries', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  const first = submit(gate)
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.duplicate, false)
  for (let i = 0; i < fixture.limits.replays; i++) {
    const again = submit(gate)
    assert.equal(again.ok, true)
    assert.equal(again.duplicate, true)
    assert.equal(again.run, first.run)
  }
  const conflict = submit(gate, {content: 'different synthetic request'})
  assert.equal(conflict.ok, false)
  assert.equal(conflict.error.code, 'CONFLICT')
  const distinct = submit(gate, {originalId: 'original-2', commandId: 'cmd-2', run: 'run-2'})
  assert.equal(distinct.ok, true)
  assert.notEqual(distinct.run, first.run)
  assert.equal(gate.counts().inbox, 2)
  assert.equal(gate.counts().runs, 2)
  const journal = gate.events()
  assert.ok(journal.length >= 2)
  journal.forEach((event, index) => assert.equal(event.seq, index + 1))
  assert.equal(gate.verifyJournal().ok, true)
  assert.equal(gate.lookupCommand(fixture.principal, fixture.command.id).run, first.run)
  gate.close()
})

test('AW05 makes the event journal append-only', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  submit(gate)
  gate.close()
  const db = new DatabaseSync(place.database)
  assert.throws(() => db.exec("UPDATE event SET kind = 'Changed'"))
  assert.throws(() => db.exec('DELETE FROM event'))
  db.close()
})

test('AW05 crash before commit leaves no partial inbox, event or outbox state', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  gate.close()
  const crashed = child(place, 'submit', 'before-commit')
  assert.notEqual(crashed.status, 0)
  gate = open(place)
  const counts = gate.counts()
  assert.equal(counts.inbox, 0)
  assert.equal(counts.runs, 0)
  assert.equal(counts.events, 0)
  assert.equal(counts.commands, 0)
  assert.equal(gate.continuity().state, 'established', JSON.stringify(gate.continuity()))
  const retry = submit(gate)
  assert.equal(retry.ok, true)
  assert.equal(retry.duplicate, false)
  assert.equal(gate.continuity().state, 'established', JSON.stringify(gate.continuity()))
  gate.close()
  gate = open(place)
  assert.equal(gate.continuity().state, 'established', JSON.stringify(gate.continuity()))
  const retryAgain = submit(gate)
  assert.equal(retryAgain.ok, true)
  assert.equal(retryAgain.duplicate, true)
  gate.close()
})

test('AW05 crash after commit keeps the committed request and a retry returns it', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  gate.close()
  const crashed = child(place, 'submit', 'after-commit')
  assert.notEqual(crashed.status, 0)
  gate = open(place)
  assert.equal(gate.counts().inbox, 1)
  const retry = submit(gate)
  assert.equal(retry.ok, true)
  assert.equal(retry.duplicate, true)
  assert.equal(gate.counts().runs, 1)
  gate.close()
})

test('AW05 crash after database commit and before witness finalization recovers the committed request', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  gate.close()
  const crashed = child(place, 'submit', 'after-database-commit')
  assert.notEqual(crashed.status, 0)
  gate = open(place)
  assert.equal(gate.continuity().state, 'established', JSON.stringify(gate.continuity()))
  assert.equal(gate.counts().inbox, 1)
  const retry = submit(gate)
  assert.equal(retry.ok, true)
  assert.equal(retry.duplicate, true)
  assert.equal(gate.counts().runs, 1)
  gate.close()
})

test('AW05 crash after dispatch before receipt becomes unknown and is never resent', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  submit(gate)
  assert.equal(reserve(gate).ok, true)
  gate.close()
  const crashed = child(place, 'dispatch', 'after-dispatch')
  assert.notEqual(crashed.status, 0)
  const observer = executorLog(place)
  assert.equal(observer.count(), 1)

  gate = open(place)
  const recovery = gate.recover()
  assert.ok(recovery.unknown.includes(fixture.effect.id))
  assert.equal(gate.effect(fixture.effect.id).state, 'held')
  for (let i = 0; i < fixture.limits.replays; i++) {
    const again = gate.dispatch(fixture.effect.id, (effect) => observer.send(effect))
    assert.equal(again.sent, false)
    assert.equal(again.outcome, 'unknown')
  }
  assert.equal(observer.count(), fixture.expected.verifiedResults)
  const lookup = gate.reconcile(fixture.effect.id, () => ({result: 'unknown'}))
  assert.equal(lookup.outcome, 'unknown')
  assert.equal(gate.effect(fixture.effect.id).state, 'held')
  const verified = gate.reconcile(fixture.effect.id, () => ({result: 'present', digest: fixture.effect.actionHash}))
  assert.equal(verified.outcome, 'verified')
  assert.equal(gate.effect(fixture.effect.id).state, 'settled')
  assert.equal(observer.count(), 1)
  gate.close()
})

test('AW05 lost acknowledgement and missing receipt keep one outcome', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  const sent = gate.dispatch(fixture.effect.id, (effect) => {
    observer.send(effect)
    return {acknowledged: false}
  })
  assert.equal(sent.sent, true)
  assert.equal(sent.outcome, 'unknown')
  assert.equal(gate.effect(fixture.effect.id).state, 'held')
  assert.equal(gate.lookupReceipt(fixture.effect.id).found, false)
  for (let i = 0; i < fixture.limits.replays; i++) gate.dispatch(fixture.effect.id, (effect) => observer.send(effect))
  assert.equal(observer.count(), 1)
  const receipt = {effect: fixture.effect.id, attempt: 1, source: 'executor-1', receiptRef: 'receipt-1', digest: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', disposition: 'received'}
  assert.equal(gate.recordReceipt(receipt).ok, true)
  for (let i = 0; i < fixture.limits.replays; i++) assert.equal(gate.recordReceipt(receipt).duplicate, true)
  assert.equal(gate.recordReceipt({...receipt, digest: 'f'.repeat(64)}).error.code, 'CONFLICT')
  assert.equal(gate.lookupReceipt(fixture.effect.id).found, true)
  assert.equal(observer.count(), 1)
  gate.close()
})

test('AW05 allows only one local owner per profile', async () => {
  const place = workspace()
  const gate = open(place)
  assert.throws(() => open(place), /owner/)
  gate.close()
  const holder = spawn(process.execPath, [
    '--expose-gc', 'apps/owner/main.ts', 'hold',
    '--database', place.database, '--witness', place.witness, '--workspace', fixture.workspace,
    '--owner-key', fixture.ownerKey, '--profile', fixture.profile, '--wall', String(fixture.clock.wall),
    '--fixture', 'fixtures/W05.json',
  ], {stdio: ['pipe', 'pipe', 'pipe']})
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('holder did not report holding')), 30_000)
      holder.stdout.on('data', (chunk) => { if (String(chunk).includes('holding')) { clearTimeout(timer); resolve() } })
      holder.on('exit', () => { clearTimeout(timer); reject(Error('holder exited')) })
    })
    if (globalThis.gc) globalThis.gc()
    await new Promise((resolve) => setTimeout(resolve, 1500))
    assert.throws(() => open(place), /owner/)
  } finally {
    if (holder.exitCode === null && holder.signalCode === null) {
      const exited = new Promise((resolve) => holder.once('exit', resolve))
      holder.kill()
      await exited
    }
    holder.stdin.destroy()
    holder.stdout.destroy()
    holder.stderr.destroy()
  }
  const next = open(place)
  next.close()
})

test('AW05 bounds queues and returns BUSY', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  for (let i = 0; i < fixture.limits.readyRuns; i++) {
    const result = submit(gate, {originalId: `original-q-${i}`, commandId: `cmd-q-${i}`, run: `run-q-${i}`})
    assert.equal(result.ok, true, `run ${i}`)
  }
  const overflow = submit(gate, {originalId: 'original-overflow', commandId: 'cmd-overflow', run: 'run-overflow'})
  assert.equal(overflow.ok, false)
  assert.equal(overflow.error.code, 'BUSY')
  assert.equal(gate.counts().runs, fixture.limits.readyRuns)
  const stop = gate.stop('run-q-0', 'user stopped')
  assert.equal(gate.run('run-q-0').state, 'cancelled')
  const admitted = submit(gate, {originalId: 'original-after-stop', commandId: 'cmd-after-stop', run: 'run-after-stop'})
  assert.equal(admitted.ok, true)
  assert.equal(stop.ok, true)
  gate.close()
})

test('W05 persists cancellation and revocation across restart', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  assert.equal(gate.stop('run-1', 'user stopped').ok, true)
  assert.equal(gate.revokeGrant(fixture.grant.id).ok, true)
  assert.equal(gate.revokeSession(fixture.principal).ok, true)
  gate.close()
  gate = open(place)
  assert.equal(gate.run('run-1').state, 'cancelled')
  assert.equal(gate.effect(fixture.effect.id).state, 'cancelled')
  assert.equal(gate.grant(fixture.grant.id).revoked, true)
  assert.equal(gate.sessionRevoked(fixture.principal), true)
  const observer = executorLog(place)
  const dispatch = gate.dispatch(fixture.effect.id, (effect) => observer.send(effect))
  assert.equal(dispatch.sent, false)
  assert.equal(submit(gate, {originalId: 'original-after-revoke', commandId: 'cmd-after-revoke', run: 'run-after-revoke'}).error.code, 'DENIED')
  assert.equal(observer.count(), 0)
  gate.close()
})

test('W04-R10 keeps an expired grant expired after restart, missing checkpoint and clock rollback', () => {
  const place = workspace()
  let gate = open(place, {wall: fixture.grant.expires + 60_000})
  prepare(gate)
  assert.equal(gate.grantUsable(fixture.grant.id), false)
  gate.close()

  gate = open(place, {wall: fixture.clock.wall})
  assert.equal(gate.grantUsable(fixture.grant.id), false)
  gate.close()

  rmSync(join(place.data, 'checkpoint.json'), {force: true})
  gate = open(place, {wall: fixture.clock.wall})
  assert.equal(gate.grantUsable(fixture.grant.id), false)
  prepare(gate)
  submit(gate)
  reserve(gate)
  const observer = executorLog(place)
  gate.close()

  rmSync(place.witness, {recursive: true, force: true})
  gate = open(place, {wall: fixture.clock.wall, witnessDirectory: place.witness})
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(gate.grantUsable(fixture.grant.id), false)
  const denied = gate.dispatch(fixture.effect.id, (effect) => observer.send(effect))
  assert.equal(denied.sent, false)
  assert.equal(observer.count(), 0)
  assert.equal(gate.counts().runs, 1)
  gate.close()
})

test('W05 rejects corrupted continuity records and fails closed', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  submit(gate)
  gate.close()
  const files = owner.witnessFiles(place.witness)
  assert.ok(files.length > 0)
  writeFileSync(files[0], '{"corrupted":true}')
  gate = open(place)
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(submit(gate, {originalId: 'original-x', commandId: 'cmd-x', run: 'run-x'}).ok, true)
  assert.equal(gate.continuity().dispatchAllowed, false)
  gate.close()
})

test('W05 refuses incompatible database versions', () => {
  const place = workspace()
  const gate = open(place)
  gate.close()
  const db = new DatabaseSync(place.database)
  db.exec(`PRAGMA user_version = ${owner.SCHEMA_VERSION + 1}`)
  db.close()
  assert.throws(() => open(place), /version/)
})

test('W05 upgrades a version 1 database to the current compensation index', () => {
  const place = workspace()
  const gate = open(place)
  gate.close()
  const db = new DatabaseSync(place.database)
  db.exec('DROP INDEX effect_compensation_once')
  db.exec("CREATE UNIQUE INDEX effect_compensation_once ON effect(compensates) WHERE kind = 'compensation'")
  db.exec('DELETE FROM migrationLog WHERE version = 2')
  db.exec('PRAGMA user_version = 1')
  db.close()
  const upgraded = open(place)
  assert.equal(upgraded.schemaVersion(), 2)
  assert.equal(upgraded.continuity().state, 'established', JSON.stringify(upgraded.continuity()))
  upgraded.close()
  const check = new DatabaseSync(place.database, {readOnly: true})
  const index = check.prepare("SELECT sql FROM sqlite_master WHERE name = 'effect_compensation_once'").get().sql
  const logged = check.prepare('SELECT version FROM migrationLog ORDER BY version').all().map((row) => row.version)
  check.close()
  assert.match(index, /attempt = 0/)
  assert.deepEqual(logged, [1, 2])
})

test('W05 replaces a compensation cancelled before sending and rejects reuse of its ID', () => {
  const place = workspace()
  const observer = executorLog(place)
  let wall = fixture.clock.wall
  const openAt = () => owner.openOwner({
    database: place.database, witnessDirectory: place.witness, workspace: fixture.workspace,
    ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => wall,
    approvers: ['approver-1'], approverCredentials: {'approver-1': 'synthetic-approver-credential-1'},
  })
  const gate = openAt()
  settledAction(gate, observer)
  let writes = 0
  const realWrite = Witness.prototype.write
  Witness.prototype.write = function (record) {
    writes++
    if (writes === 4) throw Error('simulated crash before the compensation dispatch')
    return realWrite.call(this, record)
  }
  try {
    assert.throws(() => gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect)), /simulated crash/)
  } finally {
    Witness.prototype.write = realWrite
  }
  gate.close()
  const reopened = openAt()
  assert.equal(reopened.effect('compensation-1').state, 'reserved')
  wall += 11 * 60_000
  const before = observer.count()
  assert.equal(reopened.dispatch('compensation-1', (effect) => observer.send(effect)).sent, false)
  assert.equal(reopened.effect('compensation-1').state, 'cancelled')
  assert.equal(reopened.effect('compensation-1').attempt, 0)
  assert.equal(reopened.approveCompensation({id: 'approval-2', effect: fixture.effect.id, approver: 'approver-1', credential: 'synthetic-approver-credential-1'}).ok, true)
  const reused = reopened.compensate(fixture.effect.id, {approval: 'approval-2', compensationId: 'compensation-1'}, (effect) => observer.send(effect))
  assert.equal(reused.ok, false)
  assert.equal(reused.error.code, 'CONFLICT')
  const replacement = reopened.compensate(fixture.effect.id, {approval: 'approval-2', compensationId: 'compensation-2'}, (effect) => observer.send(effect))
  assert.equal(replacement.executed, true, JSON.stringify(replacement))
  for (let i = 0; i < fixture.limits.replays; i++) {
    reopened.compensate(fixture.effect.id, {approval: 'approval-2', compensationId: 'compensation-2'}, (effect) => observer.send(effect))
    reopened.dispatch('compensation-2', (effect) => observer.send(effect))
  }
  assert.equal(observer.count(), before + 1)
  reopened.close()
})

test('W05 keeps the live database when a restored snapshot cannot be upgraded', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  submit(gate)
  const snapshot = join(place.root, 'broken-upgrade.sqlite')
  gate.backup(snapshot)
  try {
    const copy = new DatabaseSync(snapshot)
    copy.exec('DROP INDEX IF EXISTS effect_compensation_once')
    copy.exec('DELETE FROM migrationLog WHERE version = 2')
    copy.exec('PRAGMA user_version = 1')
    // A table with the index name makes the version 2 migration fail.
    copy.exec('CREATE TABLE effect_compensation_once (id TEXT)')
    copy.close()
    gate.stopAdmission()
    assert.throws(() => gate.restoreSnapshot(snapshot), /migration failed/)
    assert.equal(gate.counts().inbox, 1)
    assert.equal(gate.schemaVersion(), 2)
    assert.equal(gate.uncertainKeys().length, 0)
  } finally {
    gate.close()
  }
  const reopened = open(place)
  assert.equal(reopened.counts().inbox, 1)
  assert.equal(reopened.schemaVersion(), 2)
  reopened.close()
})

test('W05 returns CONFLICT when a compensation step collides with an existing action step', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  settledAction(gate, observer)
  const collision = reserve(gate, {id: 'effect-9', step: 'compensate-compensation-2', businessKey: 'business-9'})
  assert.equal(collision.ok, true, JSON.stringify(collision))
  const before = observer.count()
  const result = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-2'}, (effect) => observer.send(effect))
  assert.equal(result.ok, false, JSON.stringify(result))
  assert.equal(result.error.code, 'CONFLICT')
  assert.equal(result.executed, false)
  assert.equal(observer.count(), before)
  assert.equal(gate.continuity().state, 'established')
  const replacement = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-3'}, (effect) => observer.send(effect))
  assert.equal(replacement.executed, true, JSON.stringify(replacement))
  assert.equal(observer.count(), before + 1)
  gate.close()
})

test('W05 refuses to restore the live database onto itself', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  submit(gate)
  gate.stopAdmission()
  try {
    assert.throws(() => gate.restoreSnapshot(place.database), /live database/)
    const hardLink = join(place.root, 'hard-link-to-live.sqlite')
    linkSync(place.database, hardLink)
    assert.throws(() => gate.restoreSnapshot(hardLink), /live database/)
    assert.throws(() => gate.restoreSnapshot(place.database + '-wal'))
    assert.equal(gate.counts().inbox, 1)
    submit(gate, {originalId: 'original-live', commandId: 'cmd-live', run: 'run-live'})
    assert.equal(gate.counts().inbox, 1)
    assert.equal(gate.schemaVersion(), 2)
  } finally {
    gate.close()
  }
})

test('W05 recovers a restoration interrupted while the live database was being replaced', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  submit(gate)
  gate.close()
  const previous = `${place.database}.previous-11111111-1111-1111-1111-111111111111.sqlite`
  const staged = `${place.database}.restore-22222222-2222-2222-2222-222222222222.sqlite`
  copyFileSync(place.database, previous)
  copyFileSync(place.database, staged)
  writeFileSync(`${place.database}.restore-state.json`, JSON.stringify({previous: 'owner.sqlite.previous-11111111-1111-1111-1111-111111111111.sqlite', staged: 'owner.sqlite.restore-22222222-2222-2222-2222-222222222222.sqlite', phase: 'replacing'}))
  const bytes = readFileSync(place.database)
  writeFileSync(place.database, bytes.subarray(0, Math.floor(bytes.length / 2)))
  for (const suffix of ['-wal', '-shm']) rmSync(place.database + suffix, {force: true})

  const recovered = open(place)
  assert.equal(recovered.counts().inbox, 1)
  assert.equal(recovered.continuity().state, 'reconciliation-required')
  assert.equal(recovered.continuity().dispatchAllowed, false)
  recovered.close()
  for (const file of [previous, staged, `${place.database}.restore-state.json`]) assert.equal(existsSync(file), false, file)

  const again = open(place)
  assert.equal(again.continuity().state, 'reconciliation-required')
  assert.equal(again.counts().inbox, 1)
  again.close()
})

test('W05 rolls back an interrupted migration', () => {
  const place = workspace()
  assert.throws(() => open(place, {extra: {migrationFault: 'before-commit'}}), /migration/)
  const db = new DatabaseSync(place.database)
  const version = db.prepare('PRAGMA user_version').get().user_version
  const tables = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get().n
  db.close()
  assert.equal(version, 0)
  assert.equal(tables, 0)
  const gate = open(place)
  assert.equal(gate.schemaVersion(), owner.SCHEMA_VERSION)
  gate.close()
})

test('W05 quarantines restoration from an old backup', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  submit(gate)
  gate.backup(join(place.root, 'backup.sqlite'))
  reserve(gate)
  const observer = executorLog(place)
  assert.equal(gate.dispatch(fixture.effect.id, (effect) => observer.send(effect)).sent, true)
  gate.revokeGrant(fixture.grant.id)
  gate.close()

  copyFileSync(join(place.root, 'backup.sqlite'), place.database)
  for (const suffix of ['-wal', '-shm']) rmSync(place.database + suffix, {force: true})
  gate = open(place)
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(gate.continuity().dispatchAllowed, false)
  assert.equal(gate.grantUsable(fixture.grant.id), false)
  const resend = gate.dispatch(fixture.effect.id, (effect) => observer.send(effect))
  assert.equal(resend.sent, false)
  assert.equal(observer.count(), 1)
  gate.close()
})

import {generateKeyPairSync,randomBytes,sign} from 'node:crypto'
import {Continuity,statement} from '../packages/fencing/witness.ts'
import {advanceSnapshot,ownerSnapshot} from '../packages/fencing/snapshot.ts'
// W46 AW46 signed offline transfer over the recovered, closed W05
// schedule. The schedule's epoch and handoff generation are independent.
function transferSchedule(place){
  const image={database:place.database,witnessDirectory:place.witness}
  const authority=new Continuity(join(place.root,'handoff.sqlite'),randomBytes(32))
  const old=generateKeyPairSync('ed25519'),next=generateKeyPairSync('ed25519')
  const key=p=>p.publicKey.export({type:'spki',format:'der'}).toString('base64')
  const step=(state,command,peer=old)=>advanceSnapshot(authority,image,state,command,
    sign(null,Buffer.from(statement(state,command)),peer.privateKey))
  try{
    const current=authority.create(fixture.workspace,key(old),ownerSnapshot(image,fixture.workspace))
    const frozen=step(current,{op:'freeze',target:key(next)})
    const released=step(frozen,{op:'release'})
    assert.throws(()=>step(frozen,{op:'release'}),/stale/)
    const active=step(released,{op:'accept'},next)
    assert.equal(active.digest,current.digest)
    assert.throws(()=>step(active,{op:'consume',receipt:1}),/proof/)
    assert.throws(()=>step(current,{op:'consume',receipt:1}),/stale/)
    assert.equal(authority.read(fixture.workspace).floor,0)
  }finally{authority.close()}
}
for (const id of ['PE08', 'PE09', 'PE15', 'PE16', 'PE17']) {
  test(`${id} records an occurrence once and keeps an expired slot missed after crash, restart and clock rewind`, () => {
    const place = workspace()
    let gate = open(place, {wall: fixture.schedule.dueAt})
    assert.equal(gate.armOccurrence({...fixture.schedule}).ok, true)
    const first = gate.runOccurrence(fixture.schedule.schedule, fixture.schedule.slot, {epoch: 7, ownerKey: fixture.schedule.ownerKey})
    assert.equal(first.executed, true, JSON.stringify(first))
    for (let i = 0; i < fixture.limits.replays; i++) {
      assert.equal(gate.runOccurrence(fixture.schedule.schedule, fixture.schedule.slot, {epoch: 7, ownerKey: fixture.schedule.ownerKey}).executed, false)
    }
    const missed = {...fixture.schedule, slot: '2026-11-02#0', localTime: '2026-11-02T01:30:00', dueAt: fixture.schedule.deadline + 3_600_000, deadline: fixture.schedule.deadline + 7_200_000}
    assert.equal(gate.armOccurrence(missed).ok, true)
    gate.close()

    const crashed = child(place, 'recover', 'after-commit', {wall: missed.deadline + 60_000})
    assert.notEqual(crashed.status, 0)
    gate = open(place, {wall: fixture.schedule.dueAt})
    assert.equal(gate.occurrence(fixture.schedule.schedule, fixture.schedule.slot).state, 'recorded')
    assert.equal(gate.runOccurrence(fixture.schedule.schedule, fixture.schedule.slot, {epoch: 7, ownerKey: fixture.schedule.ownerKey}).executed, false)
    const expired = gate.runOccurrence(missed.schedule, missed.slot, {epoch: 7, ownerKey: missed.ownerKey})
    assert.equal(expired.state, 'missed')
    assert.equal(expired.executed, false)
    const prior = gate.runOccurrence(missed.schedule, missed.slot, {epoch: 6, ownerKey: 'owner-key-prior'})
    assert.equal(prior.ok, false)
    assert.equal(prior.executed, false)
    const priorRecorded = gate.runOccurrence(fixture.schedule.schedule, fixture.schedule.slot, {epoch: 6, ownerKey: 'owner-key-prior'})
    assert.equal(priorRecorded.ok, false)
    assert.equal(gate.occurrence(missed.schedule, missed.slot).state, 'missed')
    gate.close()
    if(id==='PE15'){
      transferSchedule(place)
      const recovered=open(place,{wall:fixture.schedule.dueAt})
      try{
        assert.equal(recovered.occurrence(fixture.schedule.schedule,fixture.schedule.slot).state,'recorded')
        assert.equal(recovered.occurrence(missed.schedule,missed.slot).state,'missed')
        assert.equal(recovered.runOccurrence(missed.schedule,missed.slot,{epoch:6,ownerKey:'owner-key-prior'}).ok,false)
      }finally{recovered.close()}
    }
  })
}

test('PN14 compensates one confirmed action once under separate approval', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  const unconfirmed = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect))
  assert.equal(unconfirmed.ok, false)
  gate.dispatch(fixture.effect.id, (effect) => {
    observer.send(effect)
    return {acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'receipt-1', digest: 'e'.repeat(64), disposition: 'received'}}
  })
  gate.reconcile(fixture.effect.id, () => ({result: 'present', digest: fixture.effect.actionHash}))
  assert.equal(gate.effect(fixture.effect.id).state, 'settled')
  assert.equal(gate.compensate(fixture.effect.id, {approval: null, compensationId: 'compensation-1'}, (effect) => observer.send(effect)).ok, false)
  assert.equal(gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect)).ok, false)
  assert.equal(gate.enrollApprover('approver-made-up').ok, false)
  assert.equal(gate.enrollApprover('approver-1').ok, true)
  assert.equal(gate.approveCompensation({id: 'approval-self', effect: fixture.effect.id, approver: fixture.principal}).ok, false)
  assert.equal(gate.approveCompensation({id: 'approval-1', effect: fixture.effect.id, approver: 'approver-1', profile: 'denied'}).ok, false)
  assert.equal(gate.approveCompensation({id: 'approval-missing', effect: fixture.effect.id, approver: 'approver-1'}).ok, false)
  assert.equal(gate.approveCompensation({id: 'approval-wrong', effect: fixture.effect.id, approver: 'approver-1', credential: 'wrong-credential'}).ok, false)
  assert.equal(gate.approveCompensation({id: 'approval-1', effect: fixture.effect.id, approver: 'approver-1', credential: 'synthetic-approver-credential-1'}).ok, true)
  const first = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect))
  assert.equal(first.ok, true, JSON.stringify(first))
  for (let i = 0; i < fixture.limits.replays; i++) {
    const again = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect))
    assert.equal(again.executed, false)
  }
  const other = gate.compensate(fixture.effect.id, {approval: 'approval-2', compensationId: 'compensation-2'}, (effect) => observer.send(effect))
  assert.equal(other.executed, false)
  assert.equal(observer.count(), 2)
  const deniedProfile = gate.compensate(fixture.effect.id, {approval: 'approval-3', compensationId: 'compensation-3', profile: 'denied'}, (effect) => observer.send(effect))
  assert.equal(deniedProfile.ok, false)
  gate.close()
})

test('W05 keeps personal data disabled until an encrypted driver is qualified', () => {
  const place = workspace()
  assert.throws(() => open(place, {extra: {personalData: true}}), /encrypt/)
  const gate = open(place)
  assert.equal(gate.storage().personalData, false)
  assert.equal(gate.storage().mode, 'synthetic')
  gate.close()
})

test('W05 rollback stops admission, retains uncertain keys and keeps a restored snapshot quarantined', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  gate.backup(join(place.root, 'rollback.sqlite'))
  gate.dispatch(fixture.effect.id, (effect) => {
    observer.send(effect)
    return {acknowledged: false}
  })
  assert.deepEqual(gate.uncertainKeys().map((item) => item.id), [fixture.effect.id])
  assert.equal(gate.restoreSnapshot(join(place.root, 'rollback.sqlite')).ok, false)
  assert.equal(gate.stopAdmission().ok, true)
  assert.equal(submit(gate, {originalId: 'original-stopped', commandId: 'cmd-stopped', run: 'run-stopped'}).error.code, 'UNAVAILABLE')
  const restored = gate.restoreSnapshot(join(place.root, 'rollback.sqlite'))
  assert.equal(restored.ok, true)
  assert.deepEqual(restored.retainedUncertainKeys.map((item) => item.id), [fixture.effect.id])
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(gate.dispatch(fixture.effect.id, (effect) => observer.send(effect)).sent, false)
  assert.equal(observer.count(), 1)
  gate.close()
  const reopened = open(place)
  assert.equal(reopened.continuity().dispatchAllowed, false)
  assert.equal(reopened.dispatch(fixture.effect.id, (effect) => observer.send(effect)).sent, false)
  assert.equal(observer.count(), 1)
  reopened.close()
})

test('W05 refuses a second owner on a database copy that shares the continuity witness', () => {
  const place = workspace()
  const observer = executorLog(place)
  const first = open(place)
  prepare(first)
  submit(first)
  reserve(first)
  const copyDirectory = join(place.root, 'copy')
  mkdirSync(copyDirectory)
  const copy = join(copyDirectory, 'owner.sqlite')
  first.backup(copy)
  assert.throws(() => owner.openOwner({
    database: copy, witnessDirectory: place.witness, workspace: fixture.workspace,
    ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall,
  }), /owner/)
  assert.equal(first.dispatch(fixture.effect.id, (effect) => observer.send(effect)).sent, true)
  assert.equal(observer.count(), 1)
  first.close()
  const second = owner.openOwner({
    database: copy, witnessDirectory: place.witness, workspace: fixture.workspace,
    ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall,
  })
  assert.equal(second.continuity().dispatchAllowed, false)
  assert.equal(second.dispatch(fixture.effect.id, (effect) => observer.send(effect)).sent, false)
  assert.equal(observer.count(), 1)
  second.close()
})

test('W05 verification requires the observed postcondition to match the expected hash', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  gate.dispatch(fixture.effect.id, () => ({acknowledged: false}))
  const mismatch = gate.reconcile(fixture.effect.id, () => ({result: 'present', digest: '0'.repeat(64)}))
  assert.equal(mismatch.outcome, 'unknown')
  assert.equal(gate.effect(fixture.effect.id).state, 'held')
  assert.equal(gate.recordReceipt({effect: fixture.effect.id, attempt: 9, source: 'executor-1', receiptRef: 'receipt-9', digest: 'not-a-digest', disposition: 'received'}).ok, false)
  assert.equal(gate.lookupReceipt(fixture.effect.id).found, false)
  gate.close()
})

test('W05 detects journal tampering at startup', () => {
  const place = workspace()
  let gate = open(place)
  prepare(gate)
  submit(gate)
  submit(gate, {originalId: 'original-2', commandId: 'cmd-2', run: 'run-2'})
  gate.close()
  const db = new DatabaseSync(place.database)
  db.function('zebot_acc', (_name, _operation, _json) => 1)
  const trigger = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'event_no_update'").get().sql
  db.exec('DROP TRIGGER event_no_update')
  db.exec("UPDATE event SET kind = 'Changed' WHERE seq = 1")
  db.exec(trigger)
  db.close()
  gate = open(place)
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(gate.continuity().dispatchAllowed, false)
  gate.close()
})

test('W05 stopping one run leaves another run and its reservation intact', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  prepare(gate)
  submit(gate)
  submit(gate, {originalId: 'original-b', commandId: 'cmd-b', run: 'run-b'})
  reserve(gate)
  reserve(gate, {id: 'effect-b', run: 'run-b', step: 'step-b', businessKey: 'business-b'})
  gate.stop('run-1', 'stop first run')
  assert.equal(gate.dispatch('effect-b', (effect) => observer.send(effect)).sent, true)
  assert.equal(observer.count(), 1)
  gate.close()
})

test('W04-R10 keeps the composed W04 policy gate expired after restart without a supplied checkpoint and clock rollback', () => {
  const place = workspace()
  const policyFixture = JSON.parse(readFileSync('fixtures/W04.json', 'utf8'))
  const session = policyFixture.sessions.find((entry) => entry.principal === 'principal-alpha')
  const late = Date.parse(policyFixture.restart?.wallAfterExpiry ?? '2026-12-21T12:30:00.000Z')
  const early = Date.parse('2026-12-21T11:00:00.000Z')
  let gate = open(place, {wall: early})
  let policyGate = gate.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(early).toISOString(), monotonicMs: 1000}})
  let connection = policyGate.openConnection({principal: session.principal, channel: session.channel})
  const before = policyGate.retrieve({...policyFixture.request}, connection)
  gate.close()

  gate = open(place, {wall: late})
  policyGate = gate.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(late).toISOString(), monotonicMs: 1000}})
  connection = policyGate.openConnection({principal: session.principal, channel: session.channel})
  const expired = policyGate.retrieve({...policyFixture.request}, connection)
  gate.close()

  gate = open(place, {wall: early})
  policyGate = gate.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(early).toISOString(), monotonicMs: 1000}})
  connection = policyGate.openConnection({principal: session.principal, channel: session.channel})
  const restarted = policyGate.client.retrieve({...policyFixture.request}, connection)
  const stored = new DatabaseSync(place.database)
  const checkpoint = stored.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get()
  stored.close()
  assert.ok(checkpoint, 'policy checkpoint is stored in the owner database')
  assert.equal(before.ok, true, JSON.stringify(before))
  assert.equal(expired.ok, false)
  assert.equal(expired.error.code, 'EXPIRED')
  assert.equal(restarted.ok, false)
  assert.equal(restarted.error.code, 'EXPIRED')
  gate.close()

  rmSync(place.witness, {recursive: true, force: true})
  gate = open(place, {wall: early})
  policyGate = gate.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(early).toISOString(), monotonicMs: 1000}})
  connection = policyGate.openConnection({principal: session.principal, channel: session.channel})
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(policyGate.retrieve({...policyFixture.request}, connection).ok, false)
  gate.close()
})

test('W05 loads the generated composition through the workspace packages', async () => {
  const features = await import('../apps/owner/features.generated.ts')
  assert.deepEqual(Object.keys(features).sort(), ['feature_contracts', 'feature_policy'])
  assert.equal(typeof features.feature_contracts(), 'object')
  assert.equal(typeof features.feature_policy(), 'function')
  const policy = features.feature_policy()
  assert.equal(typeof policy, 'function')
})

test('W05 composes only verified features and lists the files named by the work order', () => {
  const generated = readFileSync('apps/owner/features.generated.ts', 'utf8')
  assert.equal(generated, owner.generateFeatures() + (owner.generateFeatures().endsWith('\n') ? '' : '\n'))
  assert.match(generated, /@zebot\/contracts/)
  assert.match(generated, /@zebot\/policy/)
  assert.throws(() => owner.generateFeatures(['@zebot/missing']))
  for (const file of [
    'apps/owner/index.ts', 'apps/owner/package.json', 'apps/owner/migrations/001.sql', 'apps/owner/store.ts',
    'apps/owner/consumer.ts', 'apps/owner/reader.ts', 'apps/owner/main.ts', 'apps/owner/features.generated.ts',
    'acceptance/W05.test.mjs', 'fixtures/W05.json',
  ]) assert.equal(existsSync(file), true, file)
})

test('W05 pending recovery refuses a database edited during the commit window', () => {
  const place = workspace()
  const observer = executorLog(place)
  let gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  gate.dispatch(fixture.effect.id, (effect) => {
    observer.send(effect)
    return {acknowledged: false}
  })
  assert.equal(gate.effect(fixture.effect.id).state, 'held')
  gate.close()
  const crashed = child(place, 'submit', 'after-database-commit', {})
  assert.notEqual(crashed.status, 0)
  const witnessDb = new DatabaseSync(join(place.witness, 'authority-witness.sqlite'), {readOnly: true})
  const pending = JSON.parse(witnessDb.prepare('SELECT content FROM witness WHERE id = 1').get().content).record
  witnessDb.close()
  assert.equal(pending.phase, 'pending')
  assert.notEqual(pending.digest, pending.previousDigest)
  const key = Buffer.from(readFileSync(join(place.witness, 'authority-witness.key'), 'utf8').trim(), 'hex')
  const edited = new Store({database: place.database, accumulatorKey: key})
  edited.run("UPDATE effect SET state = 'reserved' WHERE id = ?", fixture.effect.id)
  assert.equal(edited.accumulatorMatches(), true)
  edited.close()
  gate = open(place)
  assert.equal(gate.continuity().state, 'reconciliation-required')
  assert.equal(gate.dispatch(fixture.effect.id, (effect) => observer.send(effect)).sent, false)
  assert.equal(observer.count(), 1)
  gate.close()
})

test('W05 persists a W04 policy revocation made while reconciliation is required', () => {
  const place = workspace()
  const policyFixture = JSON.parse(readFileSync('fixtures/W04.json', 'utf8'))
  const policyOptions = () => ({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  let gate = open(place)
  const policy = gate.createPolicyGate(policyOptions())
  const workspaceId = JSON.parse(policy.checkpoint()).epochs[0][0]
  const before = Number(JSON.parse(policy.checkpoint()).epochs[0][1])
  gate.close()
  rmSync(join(place.witness, 'authority-witness.sqlite'))
  gate = open(place)
  assert.equal(gate.continuity().state, 'reconciliation-required')
  const quarantined = gate.createPolicyGate(policyOptions())
  assert.equal(Number(quarantined.revokeEpoch(workspaceId)), before + 1)
  gate.close()
  const stored = new DatabaseSync(place.database)
  const checkpoint = JSON.parse(stored.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get().checkpoint)
  stored.close()
  assert.equal(Number(checkpoint.epochs.find(([id]) => id === workspaceId)[1]), before + 1)
  gate = open(place)
  assert.equal(Number(JSON.parse(gate.createPolicyGate(policyOptions()).checkpoint()).epochs.find(([id]) => id === workspaceId)[1]), before + 1)
  gate.close()
})

test('W05 bounds the compensation permit by the original grant expiry', () => {
  const place = workspace()
  const now = fixture.clock.wall
  const gate = open(place, {wall: now})
  gate.addGrant({...fixture.grant, expires: now + 500})
  gate.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
  submit(gate)
  reserve(gate)
  gate.dispatch(fixture.effect.id, () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'receipt-1', digest: 'e'.repeat(64), disposition: 'received'}}))
  gate.reconcile(fixture.effect.id, () => ({result: 'present', digest: fixture.effect.actionHash}))
  gate.enrollApprover('approver-1')
  assert.equal(gate.approveCompensation({id: 'approval-missing', effect: fixture.effect.id, approver: 'approver-1'}).ok, false)
  assert.equal(gate.approveCompensation({id: 'approval-wrong', effect: fixture.effect.id, approver: 'approver-1', credential: 'wrong-credential'}).ok, false)
  assert.equal(gate.approveCompensation({id: 'approval-1', effect: fixture.effect.id, approver: 'approver-1', credential: 'synthetic-approver-credential-1'}).ok, true)
  let permit
  const result = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => {
    permit = effect.permitUntil
    return {acknowledged: false}
  })
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.ok(permit <= now + 500, `permit ${permit} exceeds grant expiry ${now + 500}`)
  gate.close()
})

test('W05 backup excludes active W04 grants and keeps revoked grants and epochs', () => {
  const place = workspace()
  const policyFixture = JSON.parse(readFileSync('fixtures/W04.json', 'utf8'))
  const gate = open(place)
  prepare(gate)
  const policy = gate.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  const original = JSON.parse(policy.checkpoint())
  const target = join(place.root, 'grants-backup.sqlite')
  gate.backup(target)
  gate.close()
  const db = new DatabaseSync(target, {readOnly: true})
  const row = db.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get()
  db.close()
  assert.ok(row)
  const backup = JSON.parse(row.checkpoint)
  assert.equal(backup.grants.grants.filter((grant) => grant.state !== 'revoked').length, 0)
  assert.deepEqual(backup.epochs, original.epochs)
  assert.deepEqual(backup.sessions, original.sessions)
  assert.equal(backup.highWater, original.highWater)
})

test('W05 received effects stay unknown until verification and leave the outstanding bound', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  gate.addBudget({id: 'big', cap: 1000000})
  submit(gate)
  for (let i = 0; i < 17; i++) {
    reserve(gate, {id: `effect-r-${i}`, step: `step-r-${i}`, businessKey: `business-r-${i}`, budget: 'big'})
  }
  const receipt = (i) => () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: `receipt-r-${i}`, digest: 'e'.repeat(64), disposition: 'received'}})
  for (let i = 0; i < 17; i++) assert.equal(gate.dispatch(`effect-r-${i}`, receipt(i)).outcome, 'received')
  assert.equal(gate.effect('effect-r-0').outcome, 'unknown')
  assert.ok(gate.recover().unknown.includes('effect-r-0'))
  assert.ok(gate.uncertainKeys().some((item) => item.id === 'effect-r-0'))
  assert.equal(gate.dispatch('effect-r-0', receipt(0)).sent, false)
  gate.close()
})

test('COMPOSE checks generated imports against the pinned profile and rejects changed input', () => {
  const run = (...args) => spawnSync(process.execPath, ['tools/intake/compose.ts', ...args], {encoding: 'utf8'})
  const clean = run('--check')
  assert.equal(clean.status, 0, clean.stderr)
  const result = JSON.parse(clean.stdout)
  assert.equal(result.ok, true)
  assert.ok(result.checks.some((item) => item.includes('digest pinned in the profile')))
  assert.ok(result.checks.some((item) => item.includes('started no service')))
  for (const [seed, reason] of [['changed-allowlist', /ineligible feature/], ['cycle', /cyclic dependency/], ['stale-output', /does not match the digest pinned/]]) {
    const rejected = run('--check', '--seed', seed)
    assert.equal(rejected.status, 1, seed)
    const output = JSON.parse(rejected.stdout)
    assert.equal(output.ok, false)
    assert.match(output.failures.join('\n'), reason)
  }
  assert.equal(run('--definitely-not-a-flag').status, 2)
  assert.equal(run().status, 2)
})

test('COMPOSE rejects a composition that starts a watcher or a deferred timer during import', async () => {
  const {symlinkSync, cpSync} = await import('node:fs')
  const place = workspace()
  const copy = join(place.root, 'compose-copy')
  mkdirSync(copy)
  for (const entry of ['tools', 'apps', 'packages', 'package.json', 'tsconfig.json']) {
    if (existsSync(entry)) cpSync(entry, join(copy, entry), {recursive: true})
  }
  symlinkSync(join(process.cwd(), 'node_modules'), join(copy, 'node_modules'), 'junction')
  // Link the workspace packages inside the copy so they resolve to the copied sources.
  const linked = join(copy, 'apps', 'owner', 'node_modules', '@zebot')
  rmSync(linked, {recursive: true, force: true})
  mkdirSync(linked, {recursive: true})
  for (const name of ['contracts', 'policy']) symlinkSync(join(copy, 'packages', name), join(linked, name), 'junction')
  const clean = spawnSync(process.execPath, [join(copy, 'tools', 'intake', 'compose.ts'), '--check'], {encoding: 'utf8', cwd: copy})
  assert.equal(clean.status, 0, clean.stdout + clean.stderr)
  // The generated imports stay unchanged. The imported feature module starts the resource.
  const feature = join(copy, 'packages', 'contracts', 'index.ts')
  const original = readFileSync(feature, 'utf8')
  const cases = [
    ['watcher', "import {watch} from 'node:fs'\nwatch(new URL('.', import.meta.url))\n", /FSEVENTWRAP|STATWATCHER/],
    ['deferred timer', "setImmediate(() => { setTimeout(() => {}, 60_000) })\n", /Timeout/],
  ]
  for (const [name, addition, reason] of cases) {
    writeFileSync(feature, original + addition)
    const result = spawnSync(process.execPath, [join(copy, 'tools', 'intake', 'compose.ts'), '--check'], {encoding: 'utf8', cwd: copy})
    assert.equal(result.status, 1, `${name}: ${result.stdout} ${result.stderr}`)
    const output = JSON.parse(result.stdout)
    assert.equal(output.ok, false, name)
    assert.match(output.failures.join('\n'), /started resources/)
    assert.match(output.failures.join('\n'), reason)
  }
})

test('W05 shares one W04 policy gate so a later gate cannot overwrite a revocation', () => {
  const place = workspace()
  const policyFixture = JSON.parse(readFileSync('fixtures/W04.json', 'utf8'))
  const policyOptions = () => ({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  let gate = open(place)
  const first = gate.createPolicyGate(policyOptions())
  const second = gate.createPolicyGate(policyOptions())
  assert.equal(first, second)
  const workspaceId = JSON.parse(first.checkpoint()).epochs[0][0]
  const before = Number(JSON.parse(first.checkpoint()).epochs[0][1])
  first.revokeEpoch(workspaceId)
  second.checkpoint()
  if (typeof second.describeKey === 'function') second.describeKey('missing-key')
  gate.close()
  const stored = new DatabaseSync(place.database)
  const checkpoint = JSON.parse(stored.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get().checkpoint)
  stored.close()
  assert.equal(Number(checkpoint.epochs.find(([id]) => id === workspaceId)[1]), before + 1)
  gate = open(place)
  assert.equal(Number(JSON.parse(gate.createPolicyGate(policyOptions()).checkpoint()).epochs.find(([id]) => id === workspaceId)[1]), before + 1)
  gate.close()
})

test('W05 returns CONFLICT when a business key is reused while its effect is received', () => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  gate.dispatch(fixture.effect.id, () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'receipt-1', digest: 'e'.repeat(64), disposition: 'received'}}))
  assert.equal(gate.effect(fixture.effect.id).state, 'received')
  const again = reserve(gate, {id: 'effect-again', step: 'step-again'})
  assert.equal(again.ok, false)
  assert.equal(again.error.code, 'CONFLICT')
  gate.close()
})

test('W05 refuses dispatch without cancelling the reserved effect when continuity is lost during the run', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  prepare(gate)
  submit(gate)
  reserve(gate)
  const witnessDb = new DatabaseSync(join(place.witness, 'authority-witness.sqlite'))
  witnessDb.prepare('UPDATE witness SET content = ? WHERE id = 1').run('{"damaged":true}')
  witnessDb.close()
  const result = gate.dispatch(fixture.effect.id, (effect) => observer.send(effect))
  assert.equal(result.sent, false)
  assert.equal(result.outcome, 'reconciliation-required')
  assert.equal(gate.effect(fixture.effect.id).state, 'reserved')
  assert.equal(observer.count(), 0)
  const db = new DatabaseSync(place.database, {readOnly: true})
  assert.equal(db.prepare('SELECT status FROM reservation WHERE effect = ?').get(fixture.effect.id).status, 'held')
  db.close()
  gate.close()
})

function settledAction(gate, observer) {
  prepare(gate)
  submit(gate)
  reserve(gate)
  gate.dispatch(fixture.effect.id, (effect) => {
    observer.send(effect)
    return {acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'receipt-1', digest: 'e'.repeat(64), disposition: 'received'}}
  })
  gate.reconcile(fixture.effect.id, () => ({result: 'present', digest: fixture.effect.actionHash}))
  gate.enrollApprover('approver-1')
  assert.equal(gate.approveCompensation({id: 'approval-1', effect: fixture.effect.id, approver: 'approver-1', credential: 'synthetic-approver-credential-1'}).ok, true)
}

test('W05 sends a reserved compensation through generic dispatch only with the compensation checks', () => {
  const place = workspace()
  const observer = executorLog(place)
  let gate = open(place)
  settledAction(gate, observer)
  // Leave a compensation reserved, as a crash between reservation and dispatch does.
  let writes = 0
  const realWrite = Witness.prototype.write
  Witness.prototype.write = function (record) {
    writes++
    if (writes === 4) throw Error('simulated crash before the compensation dispatch')
    return realWrite.call(this, record)
  }
  try {
    assert.throws(() => gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect)), /simulated crash/)
  } finally {
    Witness.prototype.write = realWrite
  }
  assert.equal(gate.effect('compensation-1').state, 'reserved')
  gate.close()
  gate = open(place)
  assert.equal(gate.continuity().state, 'established', JSON.stringify(gate.continuity()))
  assert.equal(gate.effect('compensation-1').state, 'reserved')
  gate.revokeGrant(fixture.grant.id)
  const before = observer.count()
  const sent = gate.dispatch('compensation-1', (effect) => observer.send(effect))
  assert.equal(sent.sent, false, JSON.stringify(sent))
  assert.equal(observer.count(), before)
  assert.notEqual(gate.effect('compensation-1').state, 'sent')
  gate.close()
})

test('W05 reports a compensation refused when continuity is lost and keeps its approval unused', () => {
  const place = workspace()
  const observer = executorLog(place)
  const gate = open(place)
  settledAction(gate, observer)
  const witnessDb = new DatabaseSync(join(place.witness, 'authority-witness.sqlite'))
  witnessDb.prepare('UPDATE witness SET content = ? WHERE id = 1').run('{"damaged":true}')
  witnessDb.close()
  const before = observer.count()
  const result = gate.compensate(fixture.effect.id, {approval: 'approval-1', compensationId: 'compensation-1'}, (effect) => observer.send(effect))
  assert.equal(result.ok, false, JSON.stringify(result))
  assert.equal(result.executed, false)
  assert.equal(observer.count(), before)
  const db = new DatabaseSync(place.database, {readOnly: true})
  assert.equal(db.prepare("SELECT usedBy FROM compensationApproval WHERE id = 'approval-1'").get().usedBy, null)
  assert.equal(db.prepare("SELECT count(*) AS n FROM effect WHERE kind = 'compensation'").get().n, 0)
  db.close()
  gate.close()
})

test('W05 measures durable acknowledgement against the P2 budget', t => {
  const place = workspace()
  const gate = open(place)
  prepare(gate)
  const samples = []
  for (let i = 0; i < 100; i++) {
    const start = performance.now()
    submit(gate, {originalId: `original-t-${i}`, commandId: `cmd-t-${i}`, run: `run-t-${i}`})
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const p95 = samples[Math.ceil(0.95 * samples.length) - 1]
  t.diagnostic('W05 P2 ordered durable acknowledgement ms '+JSON.stringify(samples.map(ms=>Number(ms.toFixed(3)))))
  assert.ok(p95 <= 100, `durable acknowledgement p95 ${p95} ms`)
  gate.close()
  const start = performance.now()
  const reopened = open(place)
  reopened.recover()
  const reopen = performance.now() - start
  assert.ok(reopen <= 5000, `reopen ${reopen} ms`)
  reopened.close()
})
