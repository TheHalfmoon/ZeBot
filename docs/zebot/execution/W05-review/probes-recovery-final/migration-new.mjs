// Locking-review copy of probes-migration/migration-new.mjs. Only change: the kill-child path.
// Migration-review probes M1 to M4 for the changes made after the closing review
// (W05-R40, W05-R41). Run from the repository root:
// node docs/zebot/execution/W05-review/probes-migration/migration-new.mjs <repo> [probe-prefix]
// A version 1 database is produced as in the acceptance test: the current schema with the
// earlier index, migrationLog row 2 removed and user_version 1. Databases live under the OS temp directory.
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync, rmSync, statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const only = process.argv[3]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const credentials = {'approver-1': 'synthetic-approver-credential-1'}
const NOW = fixture.clock.wall
const LATER = NOW + 11 * 60_000
const OLD_INDEX = "CREATE UNIQUE INDEX effect_compensation_once ON effect(compensates) WHERE kind = 'compensation'"
const results = {}

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-migration-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function options(p, opts = {}) {
  return {database: p.database, witnessDirectory: p.witness, workspace: opts.workspace ?? fixture.workspace, ownerKey: fixture.ownerKey,
    profile: fixture.profile, wallClock: () => opts.wall ?? NOW, approvers: ['approver-1'], approverCredentials: credentials, ...opts.extra}
}
const open = (p, opts) => owner.openOwner(options(p, opts))
const approve = (g, id) => g.approveCompensation({id, effect: 'eff-1', approver: 'approver-1', credential: credentials['approver-1']})
function counter() {
  const sends = []
  return {sends, exec: (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} }}
}
function settled(g) {
  g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
  g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
  g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
  g.dispatch('eff-1', () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}}))
  g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  g.enrollApprover('approver-1')
  if (!approve(g, 'approval-1').ok) throw Error('setup approval failed')
}
/** Reserve comp-1 and fail at the fourth witness write of the call, before its dispatch. */
function leaveReserved(g, approval = 'approval-1', id = 'comp-1') {
  let writes = 0
  const realWrite = store.Witness.prototype.write
  store.Witness.prototype.write = function (record) {
    writes++
    if (writes === 4) throw Error('simulated crash before the compensation dispatch')
    return realWrite.call(this, record)
  }
  try { g.compensate('eff-1', {approval, compensationId: id}, () => { throw Error('must not run') }) } catch {} finally { store.Witness.prototype.write = realWrite }
}
function toVersion1(file) {
  const db = new DatabaseSync(file)
  try {
    db.exec('DROP INDEX effect_compensation_once')
    db.exec(OLD_INDEX)
    db.exec('DELETE FROM migrationLog WHERE version = 2')
    db.exec('PRAGMA user_version = 1')
  } finally { db.close() }
}
function schema(file) {
  const db = new DatabaseSync(file, {readOnly: true})
  try {
    return {
      userVersion: db.prepare('PRAGMA user_version').get().user_version,
      index: db.prepare("SELECT sql FROM sqlite_master WHERE name = 'effect_compensation_once'").get()?.sql?.replace(/\s+/g, ' ') ?? null,
      migrationLog: db.prepare('SELECT version FROM migrationLog ORDER BY version').all().map((r) => r.version),
      workspaceSchemaVersion: db.prepare('SELECT schemaVersion FROM workspace').get()?.schemaVersion ?? null,
      compensations: db.prepare("SELECT id, state, attempt FROM effect WHERE kind = 'compensation' ORDER BY rowid").all().map((r) => `${r.id}:${r.state}:${r.attempt}`),
    }
  } finally { db.close() }
}
function attempt(fn) { try { return fn() } catch (error) { return {threw: String(error.message).slice(0, 220)} } }
async function probe(name, fn) {
  if (only && !name.startsWith(only)) return
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.stack || error)} }
}

// M1: upgrade on open keeps continuity and applies the compensation rule to existing rows.
await probe('M1-upgrade-on-open', () => {
  const out = {}
  { // Activity, a held effect, then upgrade; continuity across two restarts.
    const p = place(); let g = open(p); settled(g); g.close()
    toVersion1(p.database)
    const before = schema(p.database)
    g = open(p)
    out.withActivity = {before, after: schema(p.database), continuity: g.continuity().state, reason: g.continuity().reason,
      journal: g.verifyJournal(), schemaVersion: g.schemaVersion()}
    g.close(); g = open(p); out.withActivity.secondRestart = g.continuity().state; g.close()
  }
  { // Version 1 database holding a compensation cancelled before sending.
    const p = place(); let g = open(p); settled(g); leaveReserved(g); g.close()
    g = open(p, {wall: LATER}); const c0 = counter(); const cancel = g.dispatch('comp-1', c0.exec); approve(g, 'approval-2'); approve(g, 'approval-3'); g.close()
    toVersion1(p.database)
    const before = schema(p.database)
    g = open(p, {wall: LATER})
    const c = counter()
    const continuity = g.continuity().state
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    const third = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    let replayExecuted = 0
    for (let i = 0; i < 100; i++) {
      if (i % 10 === 0) { g.close(); g = open(p, {wall: LATER}); g.recover() }
      if (g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec).executed) replayExecuted++
      if (g.dispatch('comp-2', c.exec).sent) replayExecuted++
      if (g.dispatch('comp-1', c.exec).sent) replayExecuted++
    }
    g.close()
    out.cancelledUnsentThenUpgrade = {cancel, sendsDuringCancel: c0.sends.length, before, continuity, second, third, replayExecuted, sends: c.sends, after: schema(p.database)}
  }
  { // Version 1 database holding a sent compensation.
    const p = place(); let g = open(p); settled(g)
    const c = counter()
    g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec)
    approve(g, 'approval-2'); g.close()
    toVersion1(p.database)
    g = open(p)
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    g.close()
    out.sentThenUpgrade = {second, sends: c.sends, after: schema(p.database)}
  }
  { // A pending witness transition from a crash after the database commit, then upgrade on the next open.
    const p = place(); let g = open(p); settled(g)
    let writes = 0
    const realWrite = store.Witness.prototype.write
    store.Witness.prototype.write = function (record) { writes++; if (writes === 3) throw Error('crash before the final witness write'); return realWrite.call(this, record) }
    let r
    try { r = attempt(() => g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-2', commandId: 'cmd-2', content: 'x', run: 'run-2'})) } finally { store.Witness.prototype.write = realWrite }
    try { g.close() } catch {}
    toVersion1(p.database)
    g = open(p)
    out.pendingTransitionThenUpgrade = {submit: r, continuity: g.continuity().state, reason: g.continuity().reason, run2: g.counts?.().runs ?? null, after: schema(p.database)}
    g.close()
  }
  return out
})

// M2: an interrupted upgrade from version 1 to version 2.
const killChild = join(repo, 'docs/zebot/execution/W05-review/probes-recovery-final/migration-kill-child.mjs')
await probe('M2-interrupted-upgrade', () => {
  const out = {}
  { // Injected fault before commit.
    const p = place(); let g = open(p); settled(g); g.close()
    toVersion1(p.database)
    const faulted = attempt(() => { const x = open(p, {extra: {migrationFault: 'before-commit'}}); x.close(); return 'opened' })
    const afterFault = schema(p.database)
    g = open(p)
    out.injectedFault = {faulted, afterFault, continuity: g.continuity().state, after: schema(p.database)}
    g.close()
  }
  for (const point of ['after-002', 'after-log', 'before-commit', 'after-commit']) {
    const p = place(); let g = open(p); settled(g); g.close()
    toVersion1(p.database)
    const child = spawnSync(process.execPath, [killChild, repo, p.database, p.witness, point], {encoding: 'utf8', cwd: repo})
    const afterKill = schema(p.database)
    g = open(p)
    const c = counter()
    approve(g, 'approval-2')
    out[`killed-${point}`] = {childExit: child.status, stderr: child.stderr.trim().slice(0, 200), afterKill, continuity: g.continuity().state,
      reason: g.continuity().reason, after: schema(p.database), compensate: g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec), sends: c.sends}
    g.close()
    g = open(p); out[`killed-${point}`].secondRestart = g.continuity().state; g.close()
  }
  return out
})

// M3: restoration of snapshots at older, newer and damaged versions.
await probe('M3-restore', () => {
  const out = {}
  const fresh = () => { const p = place(); const g = open(p); settled(g); return {p, g} }
  const restoreWith = (label, prepareSnapshot) => {
    const {p, g} = fresh()
    const snap = join(p.root, 'snapshot.sqlite')
    g.backup(snap)
    prepareSnapshot(snap, p)
    const liveBefore = schema(p.database)
    g.stopAdmission()
    const restored = attempt(() => g.restoreSnapshot(snap))
    const afterRestore = attempt(() => ({continuity: g.continuity().state, schemaVersion: g.schemaVersion()}))
    const c = counter()
    const submitAfter = attempt(() => g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-r', commandId: 'cmd-r', content: 'x', run: 'run-r'}))
    const compensate = attempt(() => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec))
    const closed = attempt(() => { g.close(); return 'closed' })
    const liveAfter = attempt(() => schema(p.database))
    const reopen = attempt(() => { const r = open(p); const s = {continuity: r.continuity().state, reason: r.continuity().reason}; r.close(); return s })
    out[label] = {restored, afterRestore, submitAfter, compensate, closed, sends: c.sends, liveBefore: {userVersion: liveBefore.userVersion}, liveAfter, reopen}
  }
  restoreWith('version1Snapshot', (snap) => toVersion1(snap))
  restoreWith('version0Snapshot', (snap) => { const db = new DatabaseSync(snap); db.exec('PRAGMA user_version = 0'); db.close() })
  restoreWith('version3Snapshot', (snap) => { const db = new DatabaseSync(snap); db.exec('PRAGMA user_version = 3'); db.close() })
  restoreWith('version1SnapshotFailingMigration', (snap) => {
    toVersion1(snap)
    const db = new DatabaseSync(snap); db.exec('DROP INDEX effect_compensation_once'); db.exec('CREATE TABLE effect_compensation_once (x)'); db.close()
  })
  restoreWith('version2SnapshotDamagedPages', (snap) => {
    const bytes = readFileSync(snap)
    for (let i = 4096; i < bytes.length; i += 97) bytes[i] = bytes[i] ^ 0x5a
    writeFileSync(snap, bytes)
  })
  { // The live owner sent a replacement compensation; a version 1 snapshot taken before it is restored.
    const p = place(); let g = open(p); settled(g); leaveReserved(g); g.close()
    g = open(p, {wall: LATER}); g.dispatch('comp-1', () => { throw Error('must not run') }); approve(g, 'approval-2'); approve(g, 'approval-3')
    const snap = join(p.root, 'before-replacement.sqlite')
    g.backup(snap)
    const c = counter()
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    toVersion1(snap)
    g.stopAdmission()
    const restored = attempt(() => g.restoreSnapshot(snap))
    const afterRestore = {continuity: g.continuity().state, comp2: g.effect('comp-2')?.state ?? null}
    const again = attempt(() => g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec))
    const third = attempt(() => g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec))
    const dispatch = attempt(() => g.dispatch('comp-2', c.exec))
    g.close()
    g = open(p, {wall: LATER})
    const reopened = {continuity: g.continuity().state, compensate: attempt(() => g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec))}
    g.close()
    out.version1SnapshotBeforeReplacement = {second, restored, afterRestore, again, third, dispatch, reopened, sends: c.sends, after: schema(p.database)}
  }
  return out
})

// M4 (W05-R40): compensation IDs that collide with existing rows.
await probe('M4-compensation-id-collisions', () => {
  const out = {}
  const cases = {
    cancelledCompensationId: (g, p) => { leaveReserved(g); g.close(); g = open(p, {wall: LATER}); g.dispatch('comp-1', () => { throw Error('must not run') }); approve(g, 'approval-2'); return {g, request: {approval: 'approval-2', compensationId: 'comp-1'}} },
    actionEffectId: (g) => ({g, request: {approval: 'approval-1', compensationId: 'eff-1'}}),
    actionStepCollision: (g) => {
      const reserved = g.reserveEffect({id: 'eff-9', run: 'run-1', step: 'compensate-comp-2', rev: 1, businessKey: 'bk-9', executor: 'executor-1',
        actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 1})
      return {g, request: {approval: 'approval-1', compensationId: 'comp-2'}, setup: reserved}
    },
  }
  for (const [label, prepare] of Object.entries(cases)) {
    const p = place(); let g = open(p); settled(g)
    const prepared = prepare(g, p); g = prepared.g
    const c = counter()
    const result = attempt(() => g.compensate('eff-1', prepared.request, c.exec))
    const db = new DatabaseSync(p.database, {readOnly: true})
    const approvalUse = Object.fromEntries(db.prepare('SELECT id, usedBy FROM compensationApproval').all().map((r) => [r.id, r.usedBy]))
    db.close()
    const continuity = g.continuity().state
    const fallback = attempt(() => g.compensate('eff-1', {approval: prepared.request.approval, compensationId: 'comp-77'}, c.exec))
    g.close()
    out[label] = {setup: prepared.setup, result, continuity, approvalUse, fallbackWithFreshId: fallback, sends: c.sends}
  }
  return out
})

console.log(JSON.stringify(results, null, 2))
