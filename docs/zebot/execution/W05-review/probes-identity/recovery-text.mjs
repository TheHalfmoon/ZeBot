// Identity review probe for W05-R55. Follows "Recovering an interrupted restoration by hand" in W05.md step by
// step after a torn replacement whose saved copy is damaged, and compares the result with actual cleanup.
//   moved:     every <database>.restore-* and <database>.previous-* file is moved to an inspection directory
//              outside the database directory before the backup is copied in and the owner is started
//   notMoved:  control, the leftovers stay in the database directory
// Usage: node recovery-text.mjs <repo>
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'

const repo = resolve(process.argv[2] ?? '.')
const here = join(repo, 'docs/zebot/execution/W05-review/probes-identity')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(fs.readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const profileSafe = fixture.profile.replace(/[^A-Za-z0-9_-]/g, '_')
const digest = (path) => createHash('sha256').update(fs.readFileSync(path)).digest('hex').slice(0, 16)
const norm = (n) => n.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, 'U')
const out = {}

for (const variant of ['moved', 'notMoved']) {
  const root = fs.mkdtempSync(join(tmpdir(), 'w05-handrecovery-'))
  const data = join(root, 'data'); const witness = join(root, 'protected'); const inspection = join(root, 'inspection')
  for (const dir of [data, witness, inspection]) fs.mkdirSync(dir)
  const database = join(data, 'owner.sqlite')
  const observer = join(root, 'observer.log')
  const opts = {database, witnessDirectory: witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall}
  const tryOpen = () => {
    try { const g = owner.openOwner(opts); const s = {opened: true, continuity: g.continuity().state, reason: g.continuity().reason, dispatchAllowed: g.continuity().dispatchAllowed, inbox: g.counts().inbox, uncertain: g.uncertainKeys().map((k) => k.id)}; g.close(); return s }
    catch (error) { return {opened: false, threw: String(error.message).slice(0, 200)} }
  }
  const leftovers = () => fs.readdirSync(data).filter((n) => n.startsWith('owner.sqlite.restore-') || n.startsWith('owner.sqlite.previous-'))
  const child = spawnSync(process.execPath, [join(here, 'interrupt-child.mjs'), repo, database, witness, 'torn-half', observer], {encoding: 'utf8', cwd: repo})
  const previous = leftovers().find((n) => n.startsWith('owner.sqlite.previous-') && n.endsWith('.sqlite'))
  fs.writeFileSync(join(data, previous), fs.readFileSync(join(data, previous)).subarray(0, 1000))
  const r = {childExit: child.status, firstStart: tryOpen(), leftoversAfterFailedStart: leftovers().map(norm)}
  // "Stop the owner. To keep the unreadable files for inspection, move every <database>.restore-* and
  //  <database>.previous-* file out of the database directory first."
  const kept = {}
  if (variant === 'moved') {
    for (const name of leftovers()) {
      kept[name] = digest(join(data, name))
      fs.renameSync(join(data, name), join(inspection, name))
    }
  }
  // "Then copy a known compatible backup of this workspace over <database>. Remove <database>-wal,
  //  <database>-shm and <database>.restore-state.json, then start the owner again."
  fs.copyFileSync(join(root, 'snapshot.sqlite'), database)
  for (const suffix of ['-wal', '-shm', '.restore-state.json']) fs.rmSync(database + suffix, {force: true})
  r.movedFiles = Object.keys(kept).map(norm)
  r.markerWasAmongMovedFiles = Object.keys(kept).includes('owner.sqlite.restore-state.json')
  r.startAfterHandRecovery = tryOpen()
  r.dataDirectoryAfterStart = fs.readdirSync(data).map(norm)
  r.inspectionDirectoryAfterStart = fs.readdirSync(inspection).map(norm)
  r.inspectionFilesUnchanged = Object.entries(kept).every(([name, d]) => fs.existsSync(join(inspection, name)) && digest(join(inspection, name)) === d)
  r.witnessInterruptionRecord = fs.existsSync(join(witness, `restore-interrupted-${profileSafe}.json`))
  r.laterRestart = tryOpen()
  r.sends = fs.readFileSync(observer, 'utf8').split('\n').filter(Boolean)
  out[variant] = r
}
console.log(JSON.stringify(out, null, 2))
