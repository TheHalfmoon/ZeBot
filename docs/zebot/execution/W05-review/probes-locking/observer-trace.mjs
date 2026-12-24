// Closing probe: reproduce W05-evidence/observer-traces.json through apps/owner/main.ts with the
// after-dispatch fault, an observer file outside the database, recovery, 100 replays and verification.
// Usage: node observer-trace.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'

const repo = resolve(process.argv[2] ?? '.')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const root = mkdtempSync(join(tmpdir(), 'w05-closing-trace-'))
mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
const database = join(root, 'data', 'owner.sqlite'); const witness = join(root, 'protected'); const observer = join(root, 'observer.log')
const open = () => owner.openOwner({database, witnessDirectory: witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => fixture.clock.wall})

let g = open()
g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
g.submit({principal: fixture.principal, channel: fixture.channel, originalId: fixture.command.originalId, commandId: fixture.command.id,
  content: fixture.command.text, run: fixture.command.run})
const reserved = g.reserveEffect({...fixture.effect, budget: fixture.budget.id})
g.close()

const child = spawnSync(process.execPath, [join(repo, 'apps/owner/main.ts'), 'dispatch', '--database', database, '--witness', witness,
  '--fault', 'after-dispatch', '--observer', observer], {encoding: 'utf8', cwd: repo})

g = open()
const recovery = g.recover()
const outcomes = new Set()
let replaySent = 0
for (let i = 0; i < 100; i++) {
  if (i > 0 && i % 10 === 0) { g.close(); g = open() }
  const r = g.dispatch(fixture.effect.id, () => { replaySent++; return {acknowledged: false} })
  outcomes.add(r.outcome)
}
const unknownLookup = g.reconcile(fixture.effect.id, () => ({result: 'unknown'}))
const stateBefore = g.effect(fixture.effect.id)?.state
const presentLookup = g.reconcile(fixture.effect.id, () => ({result: 'present', digest: fixture.effect.actionHash}))
const finalState = g.effect(fixture.effect.id)?.state
const journal = g.verifyJournal()
const continuity = g.continuity()
g.close()
const lines = readFileSync(observer, 'utf8').split('\n').filter(Boolean)
const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)
console.log(JSON.stringify({
  reserved: reserved.ok ?? reserved,
  crashAfterDispatch: {childExitStatus: child.status, fault: 'after-dispatch'},
  recoveryUnknown: recovery.unknown,
  replays: {count: 100, outcomes: [...outcomes], replaySent},
  lookupWithUnknownEvidence: unknownLookup.outcome ?? unknownLookup,
  stateBeforeVerification: stateBefore,
  lookupWithPresentEvidence: presentLookup.outcome ?? presentLookup,
  finalState,
  observerSends: lines.length,
  observerEntries: lines.map((line) => ({line, sha256Line16: digest(line), sha256LineNewline16: digest(line + '\n')})),
  journal: {ok: journal.ok, events: journal.events},
  continuity,
}, null, 2))
