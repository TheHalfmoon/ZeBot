// Locking-review child for L5: prepares an owner with a settled action eff-1, takes a snapshot, then reserves
// and dispatches eff-2 (sent once, held), stops admission and restores the snapshot. The process exits with
// code 86 at the chosen point inside restoreSnapshot:
//   staged     after the snapshot copy was staged and upgraded, before the live database is closed
//   previous   after the live database was copied to the previous file
//   torn       halfway through copying the staged file over the live database
//   replaced   after the staged file replaced the live database, before it is reopened
//   reopening  while the replaced live database is being reopened
// Usage: node restore-crash-child.mjs <repo> <database> <witness> <point> <observer-file>
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'

const [repo, database, witness, point, observerFile] = process.argv.slice(2)
const live = resolve(database).toLowerCase()
let armed = false
let replaced = false

const realCopy = fs.copyFileSync
fs.copyFileSync = function (source, destination, ...rest) {
  const src = String(source).toLowerCase()
  const dst = String(destination).toLowerCase()
  if (armed && point === 'previous' && dst.includes('.previous-')) { realCopy(source, destination, ...rest); process.exit(86) }
  if (armed && dst === live && src.includes('.restore-')) {
    if (point === 'torn') {
      const bytes = fs.readFileSync(source)
      fs.writeFileSync(destination, bytes.subarray(0, Math.floor(bytes.length / 2)))
      process.exit(86)
    }
    realCopy(source, destination, ...rest)
    replaced = true
    if (point === 'replaced') process.exit(86)
    return
  }
  return realCopy(source, destination, ...rest)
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
const observe = (e) => { fs.writeFileSync(observerFile, `${e.id}:${e.attempt}\n`, {flag: 'a'}); return {acknowledged: false} }
g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
  actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
g.dispatch('eff-1', (e) => { observe(e); return {acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}} })
g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
const snapshot = join(resolve(database, '..', '..'), 'snapshot.sqlite')
g.backup(snapshot)
g.reserveEffect({id: 'eff-2', run: 'run-1', step: 'step-2', rev: 1, businessKey: 'bk-2', executor: 'executor-1',
  actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
g.dispatch('eff-2', observe)
g.stopAdmission()
armed = true
const result = g.restoreSnapshot(snapshot)
console.log(JSON.stringify({reachedEnd: true, result}))
g.close()
