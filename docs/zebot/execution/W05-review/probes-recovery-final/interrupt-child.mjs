// Restore-review child for R2. Prepares an owner with a settled action eff-1, takes a snapshot, reserves and
// dispatches eff-2 (sent once, held), stops admission and restores the snapshot. Exits with code 86 at:
//   staged          after the staged copy was upgraded, at the live checkpoint before the live database closes
//   previous        after the live database was copied to the previous file, before the marker is written
//   marker          right after the restore-state marker was written (before it is flushed)
//   torn-half       after writing the first half of the staged file over the live database (file truncated)
//   torn-mixed      after overwriting the first half of the live database with the staged file (old tail kept)
//   replaced        after the staged file fully replaced the live database, before the reopen
//   reopening       while the replaced live database is being reopened
//   before-cleanup  after a successful reopen, when the success path removes the restore-state marker
// Mode 'start' instead opens the owner once (the next start) and can exit with code 87 at:
//   after-recovery-rename   right after the recovered copy was renamed over the live database
//   after-witness-marker    right after restore-interrupted-<profile>.json was written
//   during-cleanup          at the first removal of a leftover .previous- or .restore- file
//   after-marker-removal    right after the recovery removed <database>.restore-state.json
// Final recovery review: the start faults other than after-marker-removal were added to the restore-review copy.
// Usage: node interrupt-child.mjs <repo> <database> <witness> <point|start> <observer-file> [start-fault]
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'

const [repo, database, witness, point, observerFile, startFault] = process.argv.slice(2)
const live = resolve(database).toLowerCase()
let armed = false
let replaced = false

const realCopy = fs.copyFileSync
fs.copyFileSync = function (source, destination, ...rest) {
  const src = String(source).toLowerCase()
  const dst = String(destination).toLowerCase()
  if (armed && point === 'previous' && dst.includes('.previous-')) { realCopy(source, destination, ...rest); process.exit(86) }
  if (armed && dst === live && src.includes('.restore-')) {
    if (point === 'torn-half') {
      const bytes = fs.readFileSync(source)
      fs.writeFileSync(destination, bytes.subarray(0, Math.floor(bytes.length / 2)))
      process.exit(86)
    }
    if (point === 'torn-mixed') {
      const staged = fs.readFileSync(source)
      const old = fs.readFileSync(destination)
      const half = Math.floor(staged.length / 2 / 4096) * 4096
      const mixed = Buffer.concat([staged.subarray(0, half), old.subarray(Math.min(half, old.length))])
      fs.writeFileSync(destination, mixed)
      process.exit(86)
    }
    realCopy(source, destination, ...rest)
    replaced = true
    if (point === 'replaced') process.exit(86)
    return
  }
  return realCopy(source, destination, ...rest)
}
const realWrite = fs.writeFileSync
fs.writeFileSync = function (file, data, ...rest) {
  if (typeof file === 'string') trace('writeFileSync', file)
  const result = realWrite.call(this, file, data, ...rest)
  if (armed && point === 'marker' && String(file).toLowerCase().endsWith('.restore-state.json')) process.exit(86)
  if (point === 'start' && startFault === 'after-witness-marker' && String(file).includes('restore-interrupted-')) process.exit(87)
  return result
}
const trace = (...items) => { if (process.env.W05_TRACE) process.stderr.write(items.join(' ') + '\n') }
const realRename = fs.renameSync
fs.renameSync = function (from, to, ...rest) {
  trace('renameSync', from, to)
  const result = realRename.call(this, from, to, ...rest)
  if (point === 'start' && startFault === 'after-recovery-rename' && String(from).endsWith('.recovering')) process.exit(87)
  return result
}
const realRm = fs.rmSync
fs.rmSync = function (file, ...rest) {
  trace('rmSync', file)
  const name = String(file).toLowerCase()
  if (point === 'start' && startFault === 'during-cleanup' && (name.includes('.previous-') || name.includes('.restore-')) && !name.endsWith('.restore-state.json')) process.exit(87)
  if (armed && point === 'before-cleanup' && replaced && name.endsWith('.restore-state.json')) process.exit(86)
  const result = realRm.call(this, file, ...rest)
  if (point === 'start' && startFault === 'after-marker-removal' && name.endsWith('.restore-state.json')) process.exit(87)
  return result
}
syncBuiltinESMExports()

const realExec = DatabaseSync.prototype.exec
DatabaseSync.prototype.exec = function (sql) {
  if (armed && point === 'staged' && sql === 'PRAGMA wal_checkpoint(TRUNCATE)' && String(this.location()).toLowerCase() === live) process.exit(86)
  return realExec.call(this, sql)
}
const realPrepare = DatabaseSync.prototype.prepare
DatabaseSync.prototype.prepare = function (sql) {
  if (armed && replaced && point === 'reopening' && String(sql).includes('authorityAccumulator') && String(this.location()).toLowerCase() === live) process.exit(86)
  return realPrepare.call(this, sql)
}

const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(fs.readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const credentials = {'approver-1': 'synthetic-approver-credential-1'}
const g = owner.openOwner({database, witnessDirectory: witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile,
  wallClock: () => fixture.clock.wall, approvers: ['approver-1'], approverCredentials: credentials})
if (point === 'start') {
  console.log(JSON.stringify({opened: true, continuity: g.continuity().state, reason: g.continuity().reason}))
  g.close()
  process.exit(0)
}
const observe = (e) => { fs.writeFileSync(observerFile, `${e.id}:${e.attempt}\n`, {flag: 'a'}); return {acknowledged: false} }
g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
  actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
g.dispatch('eff-1', (e) => { observe(e); return {acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}} })
g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
const snapshot = join(resolve(database, '..', '..'), 'snapshot.sqlite')
g.backup(snapshot)
g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-2', commandId: 'cmd-2', content: 'y', run: 'run-2'})
g.reserveEffect({id: 'eff-2', run: 'run-1', step: 'step-2', rev: 1, businessKey: 'bk-2', executor: 'executor-1',
  actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
g.dispatch('eff-2', observe)
g.stopAdmission()
armed = true
const result = g.restoreSnapshot(snapshot)
console.log(JSON.stringify({reachedEnd: true, result}))
g.close()
