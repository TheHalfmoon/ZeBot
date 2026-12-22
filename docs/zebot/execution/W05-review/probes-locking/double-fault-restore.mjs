// Locking-review probe L8: restoreSnapshot when the reopen of the restored database fails and the reopen of the
// saved previous copy also fails (two injected failures of the first exec on the live path). Then: does close()
// release the profile locks, and does a later owner open in the same process and in a new process?
// Usage: node double-fault-restore.mjs <repo>
import {mkdtempSync, mkdirSync, readFileSync, readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = resolve(process.argv[2] ?? '.')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const root = mkdtempSync(join(tmpdir(), 'w05-doublefault-'))
mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
const p = {data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
const opts = {database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => fixture.clock.wall}
function attempt(fn) { try { return fn() } catch (error) { return {threw: String(error.message).slice(0, 200)} } }
function tryOpen() { try { const g = owner.openOwner(opts); const s = {opened: true, continuity: g.continuity().state}; g.close(); return s } catch (error) { return {opened: false, threw: String(error.message).slice(0, 200)} } }

const g = owner.openOwner(opts)
g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
const snap = join(root, 'snapshot.sqlite')
g.backup(snap)
g.stopAdmission()
const live = resolve(p.database).toLowerCase()
const realExec = DatabaseSync.prototype.exec
let failures = 0
DatabaseSync.prototype.exec = function (sql) {
  if (String(sql).startsWith('PRAGMA busy_timeout') && String(this.location()).toLowerCase() === live && failures < 2) { failures++; throw Error('injected reopen failure ' + failures) }
  return realExec.call(this, sql)
}
let restored
try { restored = attempt(() => g.restoreSnapshot(snap)) } finally { DatabaseSync.prototype.exec = realExec }
const out = {restored, injectedFailures: failures, filesAfter: readdirSync(p.data)}
out.readAfter = attempt(() => g.counts())
out.continuityAfter = attempt(() => g.continuity().state)
out.close = attempt(() => { g.close(); return 'closed' })
out.secondClose = attempt(() => { g.close(); return 'closed' })
out.openInSameProcess = tryOpen()
const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
  const owner = await import(${JSON.stringify(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)})
  try { const g = owner.openOwner(${JSON.stringify(opts).replace('}', '')}, wallClock: () => ${fixture.clock.wall}}); console.log(JSON.stringify({opened: true, continuity: g.continuity().state, inbox: g.counts().inbox})); g.close() }
  catch (error) { console.log(JSON.stringify({opened: false, threw: error.message})) }`], {encoding: 'utf8', cwd: repo})
out.openInNewProcessWhileThisProcessRuns = child.stdout.trim() || child.stderr.trim().slice(0, 300)
console.log(JSON.stringify(out, null, 2))
