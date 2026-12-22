// Locking-review copy of probes-migration/crash-matrix.mjs. Only change: the child script path.
// Migration-review copy of probes-closing/crash-matrix.mjs. Only change: the child script path.
// Closing copy of probes-confirmation/crash-matrix.mjs. Only change: the child script path.
// Confirmation copy of probes-recheck/crash-matrix.mjs. Changes: the child script path, and each
// compensate crash point also tries generic dispatch('comp-1') after the 100 compensate replays.
// Recheck copy of probes-final/crash-matrix.mjs. Changes, preserving intent:
// - approverCredentials is configured and the setup approval supplies the credential.
// - the child script is the recheck copy.
// - each crash point records continuity after a second restart and whether the
//   compensation effect was left reserved; replay counts use the observer file only.
// Final-review crash matrix. For each operation, crash the owner immediately
// before and after every protected witness write the operation performs, reopen,
// recover, replay the operation 100 times and count external sends through an
// independent observer file. Also swaps the database with a consistent
// pre-transaction snapshot inside the commit window (W05-R19 variants).
// Usage: node crash-matrix.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync, existsSync, copyFileSync, rmSync, appendFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const childScript = join(repo, 'docs/zebot/execution/W05-review/probes-recovery-final/crash-child.mjs')

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-final-crash-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite'), observer: join(root, 'observer.log')}
}
function open(p) {
  return owner.openOwner({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace,
    ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall, approvers: ['approver-1'],
    approverCredentials: {'approver-1': 'synthetic-approver-credential-1'}})
}
function sends(p, prefix) {
  if (!existsSync(p.observer)) return []
  return readFileSync(p.observer, 'utf8').split('\n').filter(Boolean).filter((line) => !prefix || line.startsWith(prefix))
}
const ack = () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r-setup', digest: 'e'.repeat(64), disposition: 'received'}})

function setup(op) {
  const p = place()
  const g = open(p)
  g.addGrant(fixture.grant)
  g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
  g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
  g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
  if (op === 'compensate') {
    g.dispatch('eff-1', ack)
    g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
    g.enrollApprover('approver-1')
    const approved = g.approveCompensation({id: 'approval-1', effect: 'eff-1', approver: 'approver-1', credential: 'synthetic-approver-credential-1'})
    if (!approved.ok) throw Error('setup approval failed')
  }
  g.close()
  return p
}

function runChild(p, op, crashAt, mode, snapshotAt, snapshotPath) {
  const args = [childScript, repo, p.database, p.witness, op, String(crashAt), mode, p.observer]
  if (snapshotAt) args.push(String(snapshotAt), snapshotPath)
  return spawnSync(process.execPath, args, {encoding: 'utf8', cwd: repo})
}

function afterCrash(p, op) {
  const g = open(p)
  const continuity = g.continuity()
  const recovery = g.recover()
  const before = {effect: g.effect('eff-1')?.state, compensation: g.effect('comp-1')?.state ?? null, grantRevoked: g.grant(fixture.grant.id)?.revoked}
  const exec = (e) => { require_send(p, e); return {acknowledged: false} }
  let replayed = 0
  for (let i = 0; i < 100; i++) {
    if (op === 'compensate') {
      const r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, exec)
      if (r.executed) replayed++
    } else {
      const r = g.dispatch('eff-1', exec)
      if (r.sent) replayed++
    }
  }
  const genericDispatch = op === 'compensate' ? g.dispatch('comp-1', exec) : undefined
  const after = {effect: g.effect('eff-1')?.state, compensation: g.effect('comp-1')?.state ?? null, genericDispatch}
  g.close()
  const g2 = open(p)
  const secondRestart = g2.continuity().state
  g2.close()
  const target = op === 'compensate' ? 'comp-1:' : 'eff-1:'
  const replaySends = sends(p, target).length - childSendsAtReopen
  return {continuity: continuity.state, reason: continuity.reason, secondRestart, unknown: recovery.unknown, before, after,
    replayReportedExecuted: replayed, replaySends}
}
let childSendsAtReopen = 0
function require_send(p, e) { appendFileSync(p.observer, `${e.id}:${e.attempt}\n`) }

const matrix = []
const violations = []
for (const op of ['dispatch', 'dispatch-receipt', 'compensate', 'revoke']) {
  for (const mode of ['before', 'after']) {
    for (let crashAt = 1; crashAt <= 20; crashAt++) {
      const p = setup(op)
      const child = runChild(p, op, crashAt, mode)
      if (child.status === 0) {
        const info = JSON.parse(child.stdout.trim().split('\n').at(-1))
        matrix.push({op, mode, crashAt, completedWithoutCrash: true, writesDuringOp: info.writes})
        break
      }
      if (child.status !== 86) { matrix.push({op, mode, crashAt, unexpectedExit: child.status, stderr: child.stderr.slice(0, 400)}); break }
      const target = op === 'compensate' ? 'comp-1:' : 'eff-1:'
      childSendsAtReopen = sends(p, target).length
      const outcome = afterCrash(p, op)
      const total = sends(p, target).length
      const row = {op, mode, crashAt, ...outcome, totalSends: total, childSends: total - outcome.replaySends}
      if (total > 1) violations.push(row)
      if (op === 'revoke' && outcome.before.grantRevoked && outcome.replaySends > 0) violations.push({...row, issue: 'send after durable revocation'})
      matrix.push(row)
    }
  }
}

// W05-R19 window swaps. The child crashes after the commit and before finalization
// of the transition, and the database is replaced with a consistent snapshot.
const swaps = []
function swap(label, op, snapshotAt, crashBefore) {
  const p = setup(op)
  const snapshot = join(p.root, 'pre.sqlite')
  const child = runChild(p, op, crashBefore, 'before', snapshotAt, snapshot)
  for (const suffix of ['-wal', '-shm']) rmSync(p.database + suffix, {force: true})
  copyFileSync(snapshot, p.database)
  childSendsAtReopen = sends(p, 'eff-1:').length
  const outcome = afterCrash(p, op)
  const total = sends(p, 'eff-1:').length
  const row = {label, childExit: child.status, ...outcome, totalSends: total}
  if (total > 1) violations.push(row)
  swaps.push(row)
}
// Dispatch witness writes: 1 consume pending, 2 consume intended, 3 consume final,
// executor call, 4 held pending, 5 held intended, 6 held final.
swap('consume window, database replaced by its exact pre-transaction state', 'dispatch', 1, 3)
swap('held window, database replaced by its exact pre-transaction state (effect sent)', 'dispatch', 4, 6)
swap('held window, database replaced by the state before the consume (effect reserved)', 'dispatch', 1, 6)

console.log(JSON.stringify({violations, swaps, matrix}, null, 1))
