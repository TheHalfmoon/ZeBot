// Closing probe K5: compensation IDs that collide with existing rows, to separate the W05-R38
// change from earlier behaviour. Usage: node id-collision.mjs <repo> [baseline-repo]
// When a baseline repository is given (a tree before the R38 change), the same cases run there too.
import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const credentials = {'approver-1': 'synthetic-approver-credential-1'}

async function run(repo) {
  const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
  const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
  const place = () => {
    const root = mkdtempSync(join(tmpdir(), 'w05-closing-id-'))
    mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
    return {witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
  }
  const open = (p) => owner.openOwner({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
    profile: fixture.profile, wallClock: () => fixture.clock.wall, approvers: ['approver-1'], approverCredentials: credentials})
  const settled = (g) => {
    g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
    g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
    g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
      actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
    g.dispatch('eff-1', () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}}))
    g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
    g.enrollApprover('approver-1')
    g.approveCompensation({id: 'approval-1', effect: 'eff-1', approver: 'approver-1', credential: credentials['approver-1']})
  }
  const out = {}
  const p = place(); const g = open(p); settled(g)
  const sends = []
  const exec = (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} }
  try { out.compensationIdEqualsActionId = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'eff-1'}, exec) } catch (error) { out.compensationIdEqualsActionId = {threw: error.message} }
  out.continuity = g.continuity().state
  out.sends = sends
  g.close()
  return out
}

const result = {current: await run(resolve(process.argv[2]))}
if (process.argv[3]) result.baseline = await run(resolve(process.argv[3]))
console.log(JSON.stringify(result, null, 2))
