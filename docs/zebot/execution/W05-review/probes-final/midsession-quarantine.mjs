// Final-review probe Q15: quarantine detected inside dispatch (the witness changes
// while the owner runs). Records whether the reserved effect is refused or cancelled.
// Usage: node midsession-quarantine.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const root = mkdtempSync(join(tmpdir(), 'w05-final-midq-'))
mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
const options = {database: join(root, 'data', 'o.sqlite'), witnessDirectory: join(root, 'protected'), workspace: fixture.workspace,
  ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall}
const g = owner.openOwner(options)
g.addGrant(fixture.grant)
g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'o1', commandId: 'c1', content: 'x', run: 'run-1'})
g.reserveEffect({id: 'eff-1', run: 'run-1', step: 's', rev: 1, businessKey: 'b-1', executor: 'executor-1',
  actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
// The witness file is damaged while the owner runs (for example a transient read failure).
const witnessFile = join(root, 'protected', 'authority-witness.json')
const original = readFileSync(witnessFile)
writeFileSync(witnessFile, '{"damaged":true}')
const sends = []
const dispatch = g.dispatch('eff-1', (e) => { sends.push(e.id); return {acknowledged: false} })
const state = g.effect('eff-1').state
const db = new DatabaseSync(options.database, {readOnly: true})
const reservation = db.prepare("SELECT status FROM reservation WHERE effect = 'eff-1'").get()
const outbox = db.prepare("SELECT count(*) AS n FROM outbox WHERE effect = 'eff-1'").get().n
db.close()
g.close()
writeFileSync(witnessFile, original)
const reopened = owner.openOwner(options)
const after = {continuity: reopened.continuity().state, reason: reopened.continuity().reason, effect: reopened.effect('eff-1').state}
reopened.close()
console.log(JSON.stringify({dispatch, sends: sends.length, effectState: state, reservation: reservation?.status, outboxRows: outbox,
  afterWitnessRestored: after}))
