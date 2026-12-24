import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const repo = process.argv[2]
const limit = Number(process.argv[3] ?? 3000)
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const root = mkdtempSync(join(tmpdir(), 'w05-scale-'))
mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
const g = owner.openOwner({database: join(root, 'data', 'o.sqlite'), witnessDirectory: join(root, 'protected'),
  workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall})
const report = []
let window = []
for (let i = 0; i < limit; i++) {
  const t = performance.now()
  const r = g.submit({principal: 'p', channel: 'c', originalId: `o-${i}`, commandId: `c-${i}`, content: 'x', run: `r-${i}`})
  window.push(performance.now() - t)
  if (!r.ok) throw Error(JSON.stringify(r))
  g.stop(`r-${i}`, 'drain')
  if ((i + 1) % 500 === 0) {
    window.sort((a, b) => a - b)
    report.push({runs: i + 1, submitP95Ms: +window[Math.ceil(0.95 * window.length) - 1].toFixed(1), submitMedianMs: +window[Math.floor(window.length / 2)].toFixed(1)})
    window = []
  }
}
g.close()
console.log(JSON.stringify(report))
