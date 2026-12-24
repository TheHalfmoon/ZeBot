// Reviewer probe: measures durable acknowledgement on the current tree, 200 submissions, as recorded in W05-evidence/durability-timing.json.
// Usage: node durability-timing.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const repo = resolve(process.argv[2] ?? '.')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))

const root = mkdtempSync(join(tmpdir(), 'w05-confirm-timing-'))
const data = join(root, 'data'); const witness = join(root, 'protected')
mkdirSync(data); mkdirSync(witness)
const opts = {
  database: join(data, 'owner.sqlite'), witnessDirectory: witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => fixture.clock.wall, approvers: ['approver-1'],
  approverCredentials: {'approver-1': 'synthetic-approver-credential-1'},
}
const g = owner.openOwner(opts)
g.addGrant(fixture.grant)
g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
const samples = []
for (let i = 0; i < 200; i++) {
  const start = performance.now()
  g.submit({principal: fixture.principal, channel: fixture.channel, originalId: `o-${i}`, commandId: `c-${i}`, content: fixture.command.text, run: `r-${i}`})
  samples.push(performance.now() - start)
}
g.close()
samples.sort((a, b) => a - b)
const at = (q) => samples[Math.ceil(q * samples.length) - 1]
const start = performance.now()
const r = owner.openOwner(opts); r.recover(); const reopenMs = performance.now() - start; r.close()
rmSync(root, {recursive: true, force: true})
console.log(JSON.stringify({node: process.version, samples: samples.length, medianMs: at(0.5), p95Ms: at(0.95), maxMs: samples.at(-1), reopenMs}, null, 2))
