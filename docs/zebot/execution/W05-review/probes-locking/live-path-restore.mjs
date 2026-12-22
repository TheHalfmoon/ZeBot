// Locking-review probe L6: restoreSnapshot given the live database path. restoreFile's "snapshot is the live
// database" check compares the snapshot with the staging file, so it no longer applies to restoreSnapshot.
// Cases: (a) WAL frames not yet checkpointed into the main file, (b) main file checkpointed by close and reopen,
// then one further write that stays in the WAL.
// Usage: node live-path-restore.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync, readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const repo = resolve(process.argv[2] ?? '.')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-livepath-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
const open = (p) => owner.openOwner({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => fixture.clock.wall})
const submit = (g, n) => g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-' + n, commandId: 'cmd-' + n, content: 'x', run: 'run-' + n})
function attempt(fn) { try { return fn() } catch (error) { return {threw: String(error.message).slice(0, 200)} } }
function reopen(p) { const g = open(p); const s = {continuity: g.continuity().state, reason: g.continuity().reason, inbox: g.counts().inbox}; g.close(); return s }

const out = {}
{
  const p = place(); const g = open(p); submit(g, 1); g.stopAdmission()
  const restored = attempt(() => g.restoreSnapshot(p.database))
  out.uncheckpointed = {restored, after: {continuity: g.continuity().state, inbox: g.counts().inbox}, files: readdirSync(p.data)}
  g.close(); out.uncheckpointed.reopen = reopen(p)
}
{
  const p = place(); let g = open(p); submit(g, 1); g.close()
  g = open(p); submit(g, 2); g.stopAdmission()
  const restored = attempt(() => g.restoreSnapshot(p.database))
  out.checkpointedThenWalWrite = {restored, after: {continuity: g.continuity().state, reason: g.continuity().reason, inbox: g.counts().inbox}, files: readdirSync(p.data)}
  g.close(); out.checkpointedThenWalWrite.reopen = reopen(p)
}
console.log(JSON.stringify(out, null, 2))
