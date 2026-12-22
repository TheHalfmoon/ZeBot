// Closing copy of probes-confirmation/crash-child.mjs. Added op 'compensate-second' for the
// closing crash matrix: compensate with approval-2 and comp-2; the wall clock comes from CRASH_WALL when set.
// Confirmation copy of probes-recheck/crash-child.mjs (unchanged).
// Recheck copy of probes-final/crash-child.mjs. Only change: approverCredentials is configured.
// Final-review crash-point child. Opens the owner, then terminates the process
// immediately before or after the Nth protected witness write performed during
// one operation. Optionally takes a consistent VACUUM INTO snapshot of the
// committed database at witness write `snapshotAt`, before that write happens.
// Usage: node crash-child.mjs <repo> <database> <witness> <op> <crashAt> <before|after> <observer> [snapshotAt snapshotPath]
import {readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'

const [repo, database, witnessDirectory, op, crashAtText, mode, observer, snapshotAtText, snapshotPath] = process.argv.slice(2)
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const crashAt = Number(crashAtText)
const snapshotAt = snapshotAtText ? Number(snapshotAtText) : -1

const g = owner.openOwner({
  database, witnessDirectory, workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile,
  wallClock: () => (process.env.CRASH_WALL ? Number(process.env.CRASH_WALL) : fixture.clock.wall), approvers: ['approver-1'], approverCredentials: {'approver-1': 'synthetic-approver-credential-1'},
})

let writes = 0
const realWrite = store.Witness.prototype.write
store.Witness.prototype.write = function (record) {
  writes++
  if (writes === snapshotAt) {
    const db = new DatabaseSync(database, {readOnly: true})
    db.prepare('VACUUM INTO ?').run(snapshotPath)
    db.close()
  }
  if (writes === crashAt && mode === 'before') process.exit(86)
  const result = realWrite.call(this, record)
  if (writes === crashAt && mode === 'after') process.exit(86)
  return result
}

const send = (effect) => writeFileSync(observer, `${effect.id}:${effect.attempt}\n`, {flag: 'a'})
const receipt = (ref) => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: ref, digest: 'e'.repeat(64), disposition: 'received'}})

let result
switch (op) {
  case 'dispatch':
    result = g.dispatch('eff-1', (e) => { send(e); return {acknowledged: false} })
    break
  case 'dispatch-receipt':
    result = g.dispatch('eff-1', (e) => { send(e); return receipt('r-child') })
    break
  case 'compensate':
    result = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, (e) => { send(e); return {acknowledged: false} })
    break
  case 'compensate-second':
    result = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, (e) => { send(e); return {acknowledged: false} })
    break
  case 'revoke':
    result = g.revokeGrant(fixture.grant.id)
    break
  default:
    process.exit(2)
}
store.Witness.prototype.write = realWrite
g.close()
console.log(JSON.stringify({completed: true, writes, result}))
