// Restore-review probes R1 to R4 for the changes made after the locking review (W05-R47, W05-R48).
// Run from the repository root: node docs/zebot/execution/W05-review/probes-restore/restore-new.mjs <repo> [probe-prefix]
// R1 refusal of the live database, its WAL and SHM files, aliases and links to it, and restoration working files.
//    Each case first checkpoints the live database by close and reopen, then commits one more request that stays in
//    the WAL, so a restore from the live main file would drop it.
// R2 interrupted restoration at eight points (interrupt-child.mjs), then the next start, a later restart, and a
//    crash of the next start between removing the database marker and writing the witness marker.
// R3 double failures inside restoreSnapshot (injected through DatabaseSync.prototype and fs.copyFileSync).
// R4 successful restores: in-process quarantine, files, reopen.
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {tmpdir} from 'node:os'
import {join, resolve, basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync, execSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = resolve(process.argv[2] ?? '.')
const only = process.argv[3]
const here = join(repo, 'docs/zebot/execution/W05-review/probes-restore')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(fs.readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const NOW = fixture.clock.wall
const results = {}
const profileSafe = fixture.profile.replace(/[^A-Za-z0-9_-]/g, '_')

function place() {
  const root = fs.mkdtempSync(join(tmpdir(), 'w05-restore-'))
  fs.mkdirSync(join(root, 'data')); fs.mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
const opts = (p) => ({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => NOW})
const open = (p) => owner.openOwner(opts(p))
const submit = (g, n) => g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-' + n, commandId: 'cmd-' + n, content: 'x' + n, run: 'run-' + n})
function attempt(fn) { try { return fn() } catch (error) { return {threw: String(error.message).slice(0, 220)} } }
function state(g) { return attempt(() => ({continuity: g.continuity().state, reason: g.continuity().reason, inbox: g.counts().inbox})) }
function tryOpen(p) {
  try { const g = open(p); const s = {opened: true, continuity: g.continuity().state, reason: g.continuity().reason, inbox: g.counts().inbox, effects: g.uncertainKeys().map((k) => `${k.id}:${k.state}`)}; g.close(); return s }
  catch (error) { return {opened: false, threw: String(error.message).slice(0, 220)} }
}
function dataFiles(p) {
  const lock = `owner-${profileSafe}.lock`
  return fs.readdirSync(p.data).filter((n) => !['owner.sqlite', 'owner.sqlite-wal', 'owner.sqlite-shm', lock, lock + '-journal'].includes(n))
}
const witnessMarker = (p) => fs.existsSync(join(p.witness, `restore-interrupted-${profileSafe}.json`))
function shortPath(path) {
  try { return execSync(`cmd /d /c for %I in ("${path}") do @echo %~sI`, {encoding: 'utf8'}).trim() } catch (error) { return null }
}
async function probe(name, fn) {
  if (only && !name.startsWith(only)) return
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.stack || error)} }
}

// R1: refusal.
await probe('R1-refusal', () => {
  const out = {}
  const variants = {
    livePath: (p) => p.database,
    livePathUpperCase: (p) => p.database.toUpperCase(),
    livePathForwardSlashes: (p) => p.database.replace(/\\/g, '/'),
    livePathDotSegments: (p) => join(p.data, '.', '..', 'data', '.', 'owner.sqlite'),
    livePathShortName: (p) => shortPath(p.database),
    walFile: (p) => p.database + '-wal',
    shmFile: (p) => p.database + '-shm',
    walFileUpperCase: (p) => (p.database + '-WAL'),
    directoryJunction: (p) => { const j = join(p.root, 'junction'); fs.symlinkSync(p.data, j, 'junction'); return join(j, 'owner.sqlite') },
    fileSymlink: (p) => { const l = join(p.root, 'link.sqlite'); fs.symlinkSync(p.database, l, 'file'); return l },
    hardLink: (p) => { const l = join(p.root, 'hard.sqlite'); fs.linkSync(p.database, l); return l },
    workingRestoreName: (p, g) => { const f = `${p.database}.restore-operator.sqlite`; g.backup(f); return f },
    workingPreviousName: (p, g) => { const f = `${p.database}.previous-operator.sqlite`; g.backup(f); return f },
    workingPreviousNameUpperCase: (p, g) => { const f = join(p.data, 'OWNER.SQLITE.previous-operator.sqlite'); g.backup(f); return f },
    workingPreviousViaJunction: (p, g) => { g.backup(`${p.database}.previous-junction.sqlite`); const j = join(p.root, 'junction2'); fs.symlinkSync(p.data, j, 'junction'); return join(j, 'owner.sqlite.previous-junction.sqlite') },
    controlBackupOutsideDirectory: (p, g) => { const f = join(p.root, 'control.sqlite'); g.backup(f); return f },
  }
  for (const [label, makePath] of Object.entries(variants)) {
    const p = place()
    let g = open(p); submit(g, 1); g.close()
    g = open(p); submit(g, 2)
    let snapshotPath
    try { snapshotPath = makePath(p, g) } catch (error) { out[label] = {setupFailed: String(error.message).slice(0, 200)}; g.close(); continue }
    g.stopAdmission()
    const before = state(g)
    const restored = attempt(() => g.restoreSnapshot(snapshotPath))
    const after = state(g)
    const files = dataFiles(p)
    g.close()
    out[label] = {snapshotPath: snapshotPath && snapshotPath.replace(p.root, '<root>'), restored, before, after, inboxKept: after.inbox === 2,
      dataFiles: files, reopen: tryOpen(p), reopenFiles: dataFiles(p)}
  }
  return out
})

// R2: interrupted restoration.
await probe('R2-interrupted', () => {
  const out = {}
  const child = join(here, 'interrupt-child.mjs')
  for (const point of ['staged', 'previous', 'marker', 'torn-half', 'torn-mixed', 'replaced', 'reopening', 'before-cleanup']) {
    const p = place()
    const observer = join(p.root, 'observer.log')
    const run = spawnSync(process.execPath, [child, repo, p.database, p.witness, point, observer], {encoding: 'utf8', cwd: repo})
    const leftoversBeforeStart = dataFiles(p)
    const sends = () => fs.existsSync(observer) ? fs.readFileSync(observer, 'utf8').split('\n').filter(Boolean) : []
    const childSends = sends()
    let next
    const extra = []
    try {
      const g = open(p)
      next = {opened: true, ...state(g), uncertain: g.uncertainKeys().map((k) => `${k.id}:${k.state}`),
        dispatchEff2: attempt(() => g.dispatch('eff-2', (e) => { extra.push(`${e.id}:${e.attempt}`); return {acknowledged: false} })),
        dispatchEff1: attempt(() => g.dispatch('eff-1', (e) => { extra.push(`${e.id}:${e.attempt}`); return {acknowledged: false} }))}
      g.close()
    } catch (error) { next = {opened: false, threw: String(error.message).slice(0, 220)} }
    out[point] = {childExit: run.status, childStderr: run.stderr.trim().slice(0, 200), leftoversBeforeStart, childSends,
      nextStart: next, leftoversAfterStart: dataFiles(p), witnessMarkerAfterStart: witnessMarker(p), laterRestart: tryOpen(p), leftoversAfterLaterRestart: dataFiles(p), sendsAfterRestart: extra}
  }
  { // The next start crashes after it removed the database-directory marker, before it wrote the witness marker.
    const p = place()
    const observer = join(p.root, 'observer.log')
    const first = spawnSync(process.execPath, [child, repo, p.database, p.witness, 'torn-half', observer], {encoding: 'utf8', cwd: repo})
    const leftovers = dataFiles(p)
    const start = spawnSync(process.execPath, [child, repo, p.database, p.witness, 'start', observer, 'after-marker-removal'], {encoding: 'utf8', cwd: repo})
    out.nextStartCrashAfterMarkerRemoval = {firstExit: first.status, leftovers, startExit: start.status, startStdout: start.stdout.trim().slice(0, 200),
      filesAfterCrashedStart: dataFiles(p), witnessMarker: witnessMarker(p), thirdStart: tryOpen(p), filesAfterThirdStart: dataFiles(p), fourthStart: tryOpen(p)}
  }
  return out
})

// R3: double failures.
function inject(p, kind) {
  const live = resolve(p.database).toLowerCase()
  const undo = []
  if (kind.reopenFailures) {
    const real = DatabaseSync.prototype.exec
    let n = 0
    DatabaseSync.prototype.exec = function (sql) {
      if (String(sql).startsWith('PRAGMA busy_timeout') && String(this.location()).toLowerCase() === live && n < kind.reopenFailures) { n++; throw Error('injected reopen failure ' + n) }
      return real.call(this, sql)
    }
    undo.push(() => { DatabaseSync.prototype.exec = real })
  }
  if (kind.copy) {
    const real = fs.copyFileSync
    fs.copyFileSync = function (src, dst, ...rest) { return kind.copy(real, String(src), String(dst), rest) }
    syncBuiltinESMExports()
    undo.push(() => { fs.copyFileSync = real; syncBuiltinESMExports() })
  }
  return () => undo.reverse().forEach((u) => u())
}
await probe('R3-double-failure', () => {
  const out = {}
  const cases = {
    bothReopensFail: {reopenFailures: 2},
    copyBackFailsAfterReopenFailure: {reopenFailures: 1, copy: (real, src, dst, rest) => { if (src.includes('.previous-')) throw Error('injected copy-back failure'); return real(src, dst, ...rest) }},
    tornReplacementThenCopyBackFails: {copy: (real, src, dst, rest) => {
      if (src.includes('.restore-') && dst.toLowerCase().endsWith('owner.sqlite')) { const b = fs.readFileSync(src); fs.writeFileSync(dst, b.subarray(0, Math.floor(b.length / 2))); throw Error('injected torn replacement') }
      if (src.includes('.previous-')) throw Error('injected copy-back failure')
      return real(src, dst, ...rest)
    }},
    previousCopyFailsThenReopenFails: {reopenFailures: 1, copy: (real, src, dst, rest) => { if (dst.includes('.previous-')) throw Error('injected previous copy failure'); return real(src, dst, ...rest) }},
  }
  for (const [label, kind] of Object.entries(cases)) {
    const p = place()
    const g = open(p); submit(g, 1)
    const snap = join(p.root, 'snapshot.sqlite')
    g.backup(snap)
    submit(g, 2)
    g.stopAdmission()
    const undo = inject(p, kind)
    let restored
    try { restored = attempt(() => g.restoreSnapshot(snap)) } finally { undo() }
    const r = {restored, continuity: attempt(() => g.continuity()), counts: attempt(() => g.counts()), filesAfterFailure: dataFiles(p)}
    const sent = []
    r.dispatchAfterFailure = attempt(() => g.dispatch('eff-x', (e) => { sent.push(e.id); return {acknowledged: true} }))
    r.submitAfterFailure = attempt(() => submit(g, 3))
    r.sendsAfterFailure = sent
    const child = () => {
      const c = spawnSync(process.execPath, ['--input-type=module', '-e', `
        const owner = await import(${JSON.stringify(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)})
        try { const g = owner.openOwner({...${JSON.stringify({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile})}, wallClock: () => ${NOW}}); console.log(JSON.stringify({opened: true, continuity: g.continuity().state, reason: g.continuity().reason, inbox: g.counts().inbox})); g.close() }
        catch (error) { console.log(JSON.stringify({opened: false, threw: error.message})) }`], {encoding: 'utf8', cwd: repo})
      return c.stdout.trim() || c.stderr.trim().slice(0, 200)
    }
    r.newProcessWhileOpen = child()
    r.close = attempt(() => { g.close(); return 'closed' })
    r.newProcessAfterClose = child()
    r.filesAfterNextStart = dataFiles(p)
    r.witnessMarker = witnessMarker(p)
    r.sameProcessAfterClose = tryOpen(p)
    r.laterRestart = tryOpen(p)
    out[label] = r
  }
  return out
})

// R4: successful restores.
await probe('R4-success', () => {
  const out = {}
  { // Older snapshot.
    const p = place(); const g = open(p); submit(g, 1)
    const snap = join(p.root, 'snapshot.sqlite'); g.backup(snap); submit(g, 2); g.stopAdmission()
    const restored = attempt(() => g.restoreSnapshot(snap))
    out.olderSnapshot = {restored, inProcess: state(g), files: dataFiles(p), witnessMarker: witnessMarker(p)}
    g.close()
    out.olderSnapshot.reopen = tryOpen(p); out.olderSnapshot.reopenAgain = tryOpen(p)
  }
  { // Snapshot with the same authority state as the live database (taken after stopping admission, no grants).
    const p = place(); const g = open(p); submit(g, 1); g.stopAdmission()
    const snap = join(p.root, 'snapshot.sqlite'); g.backup(snap)
    const restored = attempt(() => g.restoreSnapshot(snap))
    out.sameAuthoritySnapshot = {restored, inProcess: state(g), files: dataFiles(p), witnessMarker: witnessMarker(p)}
    g.close()
    out.sameAuthoritySnapshot.reopen = tryOpen(p)
  }
  return out
})

// R5: torn replacement when the saved previous copy is also damaged, followed by the hand recovery in W05.md.
await probe('R5-no-readable-previous', () => {
  const p = place()
  const observer = join(p.root, 'observer.log')
  const run = spawnSync(process.execPath, [join(here, 'interrupt-child.mjs'), repo, p.database, p.witness, 'torn-half', observer], {encoding: 'utf8', cwd: repo})
  const previous = dataFiles(p).find((n) => n.startsWith('owner.sqlite.previous-') && n.endsWith('.sqlite'))
  const bytes = fs.readFileSync(join(p.data, previous))
  fs.writeFileSync(join(p.data, previous), bytes.subarray(0, 1000))
  const out = {childExit: run.status, filesBeforeStart: dataFiles(p), start: tryOpen(p), filesAfterStart: dataFiles(p), secondStart: tryOpen(p)}
  fs.copyFileSync(join(p.data, previous), p.database)
  for (const suffix of ['-wal', '-shm']) fs.rmSync(p.database + suffix, {force: true})
  out.afterDocumentedHandRecovery = tryOpen(p)
  out.filesAfterHandRecovery = dataFiles(p)
  return out
})

console.log(JSON.stringify(results, null, 2))
