// Locking-review copy of probes-migration/closing-crash.mjs. Only change: the child script path.
// Migration-review copy of probes-closing/closing-crash.mjs. Only change: the child script path.
// Closing crash matrix for W05-R38. comp-1 is reserved, then cancelled unsent because its approval
// expired. A child process then compensates with approval-2 and comp-2 and is terminated immediately
// before or after each protected witness write. After each crash the owner is reopened, recovered and
// replayed 100 times through every route (restart every 10), and every executor call for any
// compensation is counted through an observer file outside the database.
// Usage: node closing-crash.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync, existsSync, appendFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const childScript = join(repo, 'docs/zebot/execution/W05-review/probes-recovery-final/crash-child.mjs')
const credentials = {'approver-1': 'synthetic-approver-credential-1'}
const LATER = fixture.clock.wall + 11 * 60_000

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-closing-crash-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite'), observer: join(root, 'observer.log')}
}
function open(p, wall = LATER) {
  return owner.openOwner({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace,
    ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => wall, approvers: ['approver-1'], approverCredentials: credentials})
}
const approve = (g, id) => g.approveCompensation({id, effect: 'eff-1', approver: 'approver-1', credential: credentials['approver-1']})
function sends(p) {
  if (!existsSync(p.observer)) return []
  return readFileSync(p.observer, 'utf8').split('\n').filter(Boolean).filter((line) => line.startsWith('comp-'))
}
function rows(p) {
  const db = new DatabaseSync(p.database, {readOnly: true})
  try { return db.prepare("SELECT id, state, attempt FROM effect WHERE kind = 'compensation' ORDER BY rowid").all().map((r) => `${r.id}:${r.state}:${r.attempt}`) } finally { db.close() }
}

function setup() {
  const p = place()
  let g = open(p, fixture.clock.wall)
  g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
  g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
  g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
  g.dispatch('eff-1', () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r-setup', digest: 'e'.repeat(64), disposition: 'received'}}))
  g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  g.enrollApprover('approver-1')
  if (!approve(g, 'approval-1').ok) throw Error('setup approval failed')
  let writes = 0
  const realWrite = store.Witness.prototype.write
  store.Witness.prototype.write = function (record) {
    writes++
    if (writes === 4) throw Error('simulated crash before the compensation dispatch')
    return realWrite.call(this, record)
  }
  try { g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, () => { throw Error('must not run') }) } catch {} finally { store.Witness.prototype.write = realWrite }
  g.close()
  g = open(p)
  const cancel = g.dispatch('comp-1', () => { throw Error('must not run') })
  if (g.effect('comp-1')?.state !== 'cancelled' || cancel.sent) throw Error('setup cancellation failed')
  if (!approve(g, 'approval-2').ok || !approve(g, 'approval-3').ok) throw Error('setup approvals failed')
  g.close()
  return p
}

function replay(p) {
  let g = open(p)
  const continuity = g.continuity()
  const recovery = g.recover()
  const before = rows(p)
  const exec = (e) => { appendFileSync(p.observer, `${e.id}:${e.attempt}\n`); return {acknowledged: false} }
  let executed = 0; let threw = 0
  for (let i = 0; i < 100; i++) {
    if (i > 0 && i % 10 === 0) { g.close(); g = open(p); g.recover() }
    for (const [approval, id] of [['approval-2', 'comp-2'], ['approval-3', 'comp-3'], ['approval-1', 'comp-1']]) {
      try { if (g.compensate('eff-1', {approval, compensationId: id}, exec).executed) executed++ } catch { threw++ }
    }
    for (const id of ['comp-1', 'comp-2', 'comp-3']) { try { if (g.dispatch(id, exec).sent) executed++ } catch { threw++ } }
  }
  g.close()
  const g2 = open(p)
  const secondRestart = g2.continuity().state
  g2.close()
  return {continuity: continuity.state, reason: continuity.reason, secondRestart, unknown: recovery.unknown, before, after: rows(p), replayExecuted: executed, replayThrew: threw}
}

const matrix = []
const violations = []
for (const mode of ['before', 'after']) {
  for (let crashAt = 1; crashAt <= 20; crashAt++) {
    const p = setup()
    const child = spawnSync(process.execPath, [childScript, repo, p.database, p.witness, 'compensate-second', String(crashAt), mode, p.observer],
      {encoding: 'utf8', cwd: repo, env: {...process.env, CRASH_WALL: String(LATER)}})
    if (child.status === 0) {
      const info = JSON.parse(child.stdout.trim().split('\n').at(-1))
      matrix.push({mode, crashAt, completedWithoutCrash: true, writesDuringOp: info.writes, result: info.result})
      break
    }
    if (child.status !== 86) { matrix.push({mode, crashAt, unexpectedExit: child.status, stderr: child.stderr.slice(0, 400)}); break }
    const childSends = sends(p).length
    const outcome = replay(p)
    const all = sends(p)
    const active = outcome.after.filter((r) => !r.endsWith(':cancelled:0'))
    const row = {mode, crashAt, childSends, totalSends: all.length, sentIds: [...new Set(all.map((s) => s.split(':')[0]))], activeRows: active.length, ...outcome}
    if (all.length > 1 || active.length > 1) violations.push(row)
    matrix.push(row)
  }
}
console.log(JSON.stringify({violations, matrix}, null, 1))
