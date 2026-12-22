// Identity review probe for W05-R54. Builds a live owner database and a distinct, valid backup whose NTFS file
// identifiers are different as exact (bigint) values but equal when converted to JavaScript numbers, then
// restores that backup. It also checks that hard links are refused and that distinct backups with large
// identifiers are accepted.
// Method: create many empty files in one directory until two have equal numeric identity and different bigint
// identity. Rename the first to owner.sqlite and write a valid owner database into it, and rename the second
// out of the data directory and write a valid backup into it. Rename and in-place writes keep the identity on
// NTFS (checked below). The witness directory belongs to the owner that produced the database.
// Usage: node identity-new.mjs <repo>
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const repo = resolve(process.argv[2] ?? '.')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(fs.readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const NOW = fixture.clock.wall
const SAFE = BigInt(Number.MAX_SAFE_INTEGER)
const id = (path) => ({big: fs.statSync(path, {bigint: true}).ino, num: fs.statSync(path).ino})
const show = (i) => ({ino: String(i.big), asNumber: i.num, aboveSafeInteger: i.big > SAFE})
const attempt = (fn) => { try { return fn() } catch (error) { return {threw: String(error.message).slice(0, 200)} } }
const submit = (g, n) => g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-' + n, commandId: 'cmd-' + n, content: 'x' + n, run: 'run-' + n})
const state = (g) => attempt(() => ({continuity: g.continuity().state, reason: g.continuity().reason, inbox: g.counts().inbox}))

const root = fs.mkdtempSync(join(tmpdir(), 'w05-identity-'))
const data = join(root, 'data'); const witness = join(root, 'protected'); const pool = join(root, 'pool')
for (const dir of [data, witness, pool]) fs.mkdirSync(dir)
const database = join(data, 'owner.sqlite')
const opts = {database, witnessDirectory: witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => NOW}
const result = {}

// 1. Produce a valid owner database (inbox 1) and an older valid backup (inbox 0 plus prepared state), then
//    keep their bytes. The owner is closed, so the main file is complete after the checkpoint on close.
let g = owner.openOwner(opts)
const olderBackup = join(root, 'older.sqlite'); g.backup(olderBackup)
submit(g, 1)
g.close()
for (const s of ['-wal', '-shm']) if (fs.existsSync(database + s)) result.sidecarAfterClose = (result.sidecarAfterClose ?? []).concat(s)
const liveBytes = fs.readFileSync(database)
const backupBytes = fs.readFileSync(olderBackup)
fs.rmSync(database)

// 2. Find two distinct files whose identities collide as numbers.
const seen = new Map()
let pair = null
let created = 0
for (; created < 20000 && !pair; created++) {
  const f = join(pool, `f${created}`)
  fs.writeFileSync(f, '')
  const i = id(f)
  const other = seen.get(i.num)
  if (other && other.big !== i.big) pair = [other.path, f]
  else seen.set(i.num, {...i, path: f})
}
result.search = {filesCreated: created, found: Boolean(pair)}
if (!pair) { console.log(JSON.stringify(result, null, 2)); process.exit(0) }

// 3. The first file becomes the live database, the second the backup.
const collidingBackup = join(root, 'colliding-backup.sqlite')
const before = [id(pair[0]), id(pair[1])]
fs.renameSync(pair[0], database)
fs.writeFileSync(database, liveBytes)
fs.renameSync(pair[1], collidingBackup)
fs.writeFileSync(collidingBackup, backupBytes)
const after = [id(database), id(collidingBackup)]
result.identities = {live: show(after[0]), backup: show(after[1]),
  keptByRenameAndWrite: before[0].big === after[0].big && before[1].big === after[1].big,
  equalAsNumbers: after[0].num === after[1].num, equalAsBigint: after[0].big === after[1].big}

// 4. Open the owner on that file, stop admission and restore the colliding backup.
g = owner.openOwner(opts)
result.opened = state(g)
result.liveIdentityWhileOpen = show(id(database))
submit(g, 2)
g.stopAdmission()
result.beforeRestore = state(g)
const sidecars = ['-wal', '-shm'].map((s) => ({file: 'owner.sqlite' + s, ...show(id(database + s))}))
result.sidecars = sidecars
result.collidingBackupRestore = attempt(() => g.restoreSnapshot(collidingBackup))
result.afterCollidingRestore = state(g)
g.close()
g = owner.openOwner(opts)
result.reopenAfterCollidingRestore = state(g)

// 5. Hard links are still refused, and distinct backups with large identifiers are accepted.
submit(g, 3)
g.stopAdmission()
const links = {}
for (const [label, target] of [['liveDatabase', database], ['wal', database + '-wal'], ['shm', database + '-shm']]) {
  const link = join(root, `link-${label}.sqlite`)
  fs.linkSync(target, link)
  links[label] = {identity: show(id(link)), sameAsTarget: id(link).big === id(target).big, restore: attempt(() => g.restoreSnapshot(link)), after: state(g)}
}
result.hardLinks = links
const distinct = []
for (let n = 0; n < 5; n++) {
  const f = join(root, `distinct-${n}.sqlite`)
  g.backup(f)
  distinct.push({identity: show(id(f)), restore: attempt(() => g.restoreSnapshot(f)), after: state(g)})
}
result.distinctBackups = distinct
g.close()
result.finalReopen = attempt(() => { const h = owner.openOwner(opts); const s = state(h); h.close(); return s })
result.dataFiles = fs.readdirSync(data)
console.log(JSON.stringify(result, null, 2))
