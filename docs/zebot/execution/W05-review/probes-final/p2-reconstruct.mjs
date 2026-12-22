// Final-review P2 observation: reopen and reconstruct pending state with 1,000
// armed scheduled occurrences and 256 queued runs, each run holding one reserved
// effect and 16 of them sent without a receipt. Synthetic, this machine only.
// Usage: node p2-reconstruct.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const root = mkdtempSync(join(tmpdir(), 'w05-final-p2-'))
mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
const options = {database: join(root, 'data', 'o.sqlite'), witnessDirectory: join(root, 'protected'), workspace: fixture.workspace,
  ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall}
let g = owner.openOwner(options)
g.addGrant(fixture.grant)
g.addBudget({id: 'big', cap: 1_000_000_000})
const seedStart = performance.now()
for (let i = 0; i < 1000; i++) {
  const armed = g.armOccurrence({schedule: `schedule-${i}`, slot: `slot-${i}`, zone: 'UTC', localTime: '2027-01-01T00:00:00',
    dueAt: fixture.clock.wall + 86_400_000, deadline: fixture.clock.wall + 2 * 86_400_000, epoch: 7, ownerKey: fixture.ownerKey})
  if (!armed.ok) throw Error(JSON.stringify(armed))
}
for (let i = 0; i < 256; i++) {
  const s = g.submit({principal: 'p', channel: 'c', originalId: `o-${i}`, commandId: `c-${i}`, content: 'x', run: `r-${i}`})
  if (!s.ok) throw Error(JSON.stringify(s))
  const r = g.reserveEffect({id: `e-${i}`, run: `r-${i}`, step: 's', rev: 1, businessKey: `b-${i}`, executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: 'big', amount: 1})
  if (!r.ok) throw Error(JSON.stringify(r))
}
for (let i = 0; i < 16; i++) g.dispatch(`e-${i}`, () => ({acknowledged: false}))
const seedMs = performance.now() - seedStart
g.close()
const start = performance.now()
g = owner.openOwner(options)
const recovery = g.recover()
const reconstructMs = performance.now() - start
const out = {
  scope: 'synthetic observation on this Windows development machine; not a qualification result',
  occurrences: 1000, queuedRuns: 256, heldAfterRecovery: recovery.unknown.length,
  continuity: g.continuity().state, seedMs: +seedMs.toFixed(0), reopenAndRecoverMs: +reconstructMs.toFixed(1), budgetMs: 30_000,
}
g.close()
console.log(JSON.stringify(out))
