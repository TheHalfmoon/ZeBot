// Locking-review probes L2 to L5 for the changes made after the migration review (W05-R43 to W05-R46).
// Run from the repository root with forced GC available:
// node --expose-gc docs/zebot/execution/W05-review/probes-locking/locking-new.mjs <repo> [probe-prefix]
// L2 lock lifecycle in one process, L3 restore outcomes and leftover files, L4 compensation step collisions,
// L5 crashes inside restoreSnapshot (restore-crash-child.mjs). Failures inside restoreSnapshot are injected by
// patching DatabaseSync.prototype and fs.copyFileSync (synchronised into ESM named imports). Databases live
// under the OS temp directory.
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {tmpdir} from 'node:os'
import {join, resolve, dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = resolve(process.argv[2] ?? '.')
const only = process.argv[3]
const here = join(repo, 'docs/zebot/execution/W05-review/probes-recovery-final')
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(fs.readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const credentials = {'approver-1': 'synthetic-approver-credential-1'}
const NOW = fixture.clock.wall
const OLD_INDEX = "CREATE UNIQUE INDEX effect_compensation_once ON effect(compensates) WHERE kind = 'compensation'"
const results = {}

function place() {
  const root = fs.mkdtempSync(join(tmpdir(), 'w05-locking-'))
  fs.mkdirSync(join(root, 'data')); fs.mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function options(p, opts = {}) {
  return {database: p.database, witnessDirectory: opts.witness ?? p.witness, workspace: opts.workspace ?? fixture.workspace, ownerKey: fixture.ownerKey,
    profile: fixture.profile, wallClock: () => opts.wall ?? NOW, approvers: ['approver-1'], approverCredentials: credentials, ...opts.extra}
}
const open = (p, opts) => owner.openOwner(options(p, opts))
const approve = (g, id) => g.approveCompensation({id, effect: 'eff-1', approver: 'approver-1', credential: credentials['approver-1']})
function counter() {
  const sends = []
  return {sends, exec: (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} }}
}
function settled(g) {
  g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
  g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
  g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
  g.dispatch('eff-1', () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}}))
  g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  g.enrollApprover('approver-1')
  if (!approve(g, 'approval-1').ok) throw Error('setup approval failed')
}
function toVersion1(file) {
  const db = new DatabaseSync(file)
  try {
    db.exec('DROP INDEX effect_compensation_once'); db.exec(OLD_INDEX)
    db.exec('DELETE FROM migrationLog WHERE version = 2'); db.exec('PRAGMA user_version = 1')
  } finally { db.close() }
}
function readDb(file) {
  const db = new DatabaseSync(file, {readOnly: true})
  try {
    return {
      userVersion: db.prepare('PRAGMA user_version').get().user_version,
      authoritySeq: db.prepare('SELECT authoritySeq FROM workspace').get()?.authoritySeq ?? null,
      inbox: db.prepare('SELECT count(*) AS n FROM inbox').get().n,
      effects: db.prepare('SELECT id, state, attempt FROM effect ORDER BY rowid').all().map((r) => `${r.id}:${r.state}:${r.attempt}`),
      decisions: db.prepare('SELECT count(*) AS n FROM decision').get().n,
      approvals: Object.fromEntries(db.prepare('SELECT id, usedBy FROM compensationApproval ORDER BY id').all().map((r) => [r.id, r.usedBy])),
    }
  } finally { db.close() }
}
/** Files in the database directory other than the live database, its WAL and SHM files and the owner lock. */
function extraFiles(p) {
  const expected = new Set(['owner.sqlite', 'owner.sqlite-wal', 'owner.sqlite-shm', `owner-${fixture.profile.replace(/[^A-Za-z0-9_-]/g, '_')}.lock`])
  return fs.readdirSync(p.data).filter((name) => !expected.has(name) && !name.endsWith('.lock-journal') && !name.endsWith('.lock-wal') && !name.endsWith('.lock-shm'))
}
function attempt(fn) { try { return fn() } catch (error) { return {threw: String(error.message).slice(0, 220)} } }
function tryOpen(p, opts) { try { const g = open(p, opts); const s = {opened: true, continuity: g.continuity().state, reason: g.continuity().reason}; g.close(); return s } catch (error) { return {opened: false, threw: String(error.message).slice(0, 200)} } }
async function probe(name, fn) {
  if (only && !name.startsWith(only)) return
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.stack || error)} }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// L2: lock lifecycle inside one process.
await probe('L2-lock-lifecycle', async () => {
  const out = {gcExposed: typeof globalThis.gc === 'function'}
  { // An owner dropped without close keeps its profile: lock connections stay referenced until release.
    const p = place()
    ;(() => { open(p) })()
    for (let i = 0; i < 5; i++) { globalThis.gc?.(); await sleep(100) }
    out.droppedOwnerAfterGc = tryOpen(p)
  }
  { // A closed owner releases both locks; repeated open and close leaves nothing held.
    const p = place()
    let failures = 0
    for (let i = 0; i < 200; i++) { try { open(p).close() } catch { failures++ } }
    globalThis.gc?.()
    out.openCloseCycles = {cycles: 200, failures, afterCycles: tryOpen(p)}
  }
  { // Failure paths in openOwner release the locks they took.
    const p = place(); open(p).close()
    out.differentWorkspace = {first: tryOpen(p, {workspace: 'workspace-other'}), then: tryOpen(p)}
    const a = place(); const b = place()
    const holder = open(a)
    out.witnessLockBusy = {secondOwnerOnSharedWitness: tryOpen(b, {witness: a.witness}), databaseOfSecondWithOwnWitness: tryOpen(b)}
    holder.close()
    const v = place(); open(v).close()
    const db = new DatabaseSync(v.database); db.exec('PRAGMA user_version = 3'); db.close()
    out.incompatibleVersion = {first: tryOpen(v), second: tryOpen(v)}
  }
  { // A lock held across forced GC by a reachable owner in this process.
    const p = place(); const g = open(p)
    for (let i = 0; i < 5; i++) { globalThis.gc?.(); await sleep(100) }
    out.reachableOwnerAfterGc = tryOpen(p)
    g.close()
    out.afterClose = tryOpen(p)
  }
  return out
})

// L3: restore outcomes, leftovers and usability.
function restoreCase(label, prepareSnapshot, {inject, afterFailure, snapshotPath} = {}) {
  const p = place(); const g = open(p); settled(g)
  const backup = join(p.root, 'snapshot.sqlite')
  g.backup(backup)
  const snap = snapshotPath ? snapshotPath(p) : backup
  const c = counter()
  g.reserveEffect({id: 'eff-2', run: 'run-1', step: 'step-2', rev: 1, businessKey: 'bk-2', executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 1})
  g.dispatch('eff-2', c.exec)
  prepareSnapshot?.(snap, p, g)
  g.stopAdmission()
  const liveBefore = readDb(p.database)
  const undo = inject?.(p) ?? (() => {})
  let restored
  try { restored = attempt(() => g.restoreSnapshot(snap)) } finally { undo() }
  const out = {restored, extraFilesAfterRestore: extraFiles(p)}
  out.ownerAfterRestore = attempt(() => ({continuity: g.continuity().state, reason: g.continuity().reason, schemaVersion: g.schemaVersion(),
    counts: g.counts(), journal: g.verifyJournal().ok, uncertain: g.uncertainKeys().map((k) => k.id)}))
  out.dispatchEff2 = attempt(() => g.dispatch('eff-2', c.exec))
  out.compensate = attempt(() => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec))
  if (afterFailure) out.afterFailure = afterFailure(g, p, c)
  out.closed = attempt(() => { g.close(); return 'closed' })
  const liveAfter = attempt(() => readDb(p.database))
  out.liveUnchanged = JSON.stringify(liveAfter) === JSON.stringify(liveBefore)
  out.liveBefore = {userVersion: liveBefore.userVersion, authoritySeq: liveBefore.authoritySeq, inbox: liveBefore.inbox}
  out.liveAfter = liveAfter.threw ? liveAfter : {userVersion: liveAfter.userVersion, authoritySeq: liveAfter.authoritySeq, inbox: liveAfter.inbox}
  out.reopen = tryOpen(p)
  out.reopenAgain = tryOpen(p)
  out.extraFilesAtEnd = extraFiles(p)
  out.sendsAfterSetup = c.sends.slice(1)
  results[`L3-restore/${label}`] = out
}
function restoreValidAfterFailure(g, p, c) {
  const second = join(p.root, 'snapshot-valid.sqlite')
  g.backup(second)
  const restoredValid = attempt(() => g.restoreSnapshot(second))
  return {restoredValid, continuity: g.continuity().state, extraFiles: extraFiles(p), dispatch: attempt(() => g.dispatch('eff-2', c.exec))}
}
/** Throw once from DatabaseSync.prototype[method] when the SQL and connection match. */
function injectThrow(method, matchSql, matchLocation, nth = 1) {
  return () => {
    const real = DatabaseSync.prototype[method]
    let seen = 0
    DatabaseSync.prototype[method] = function (sql, ...rest) {
      if (matchSql(String(sql)) && matchLocation(String(this.location()).toLowerCase())) {
        seen++
        if (seen === nth) throw Error(`injected ${method} failure`)
      }
      return real.call(this, sql, ...rest)
    }
    return () => { DatabaseSync.prototype[method] = real }
  }
}
function injectCopy(handler) {
  return () => {
    const real = fs.copyFileSync
    fs.copyFileSync = function (source, destination, ...rest) { return handler(real, String(source), String(destination), rest) }
    syncBuiltinESMExports()
    return () => { fs.copyFileSync = real; syncBuiltinESMExports() }
  }
}

await probe('L3-restore', () => {
  restoreCase('version2Success')
  restoreCase('version1Success', (snap) => toVersion1(snap))
  restoreCase('version1FailingUpgrade', (snap) => {
    toVersion1(snap)
    const db = new DatabaseSync(snap); db.exec('DROP INDEX effect_compensation_once'); db.exec('CREATE TABLE effect_compensation_once (x)'); db.close()
  }, {afterFailure: restoreValidAfterFailure})
  restoreCase('version0', (snap) => { const db = new DatabaseSync(snap); db.exec('PRAGMA user_version = 0'); db.close() })
  restoreCase('version3', (snap) => { const db = new DatabaseSync(snap); db.exec('PRAGMA user_version = 3'); db.close() })
  restoreCase('damagedPages', (snap) => {
    const bytes = fs.readFileSync(snap)
    for (let i = 4096; i < bytes.length; i += 97) bytes[i] = bytes[i] ^ 0x5a
    fs.writeFileSync(snap, bytes)
  })
  restoreCase('otherWorkspace', (snap) => {
    const db = new DatabaseSync(snap); db.function('zebot_acc', (_name, _operation, _json) => 1); db.exec('PRAGMA foreign_keys=OFF'); db.exec("UPDATE workspace SET id = 'workspace-other'"); db.close()
  })
  restoreCase('notSqlite', (snap) => fs.writeFileSync(snap, 'not a database'))
  restoreCase('missingSnapshot', (snap) => fs.rmSync(snap))
  restoreCase('snapshotIsLiveDatabase', null, {snapshotPath: (p) => p.database})
  // Injected failures after the staged copy was upgraded.
  restoreCase('injectedPreviousCopyFailure', null, {inject: injectCopy((real, src, dst, rest) => {
    if (dst.includes('.previous-')) throw Error('injected previous copy failure')
    return real(src, dst, ...rest)
  }), afterFailure: restoreValidAfterFailure})
  restoreCase('injectedTornReplacementThenThrow', null, {inject: injectCopy((real, src, dst, rest) => {
    if (src.includes('.restore-') && dst.toLowerCase().endsWith('owner.sqlite')) {
      const bytes = fs.readFileSync(src)
      fs.writeFileSync(dst, bytes.subarray(0, Math.floor(bytes.length / 2)))
      throw Error('injected torn replacement')
    }
    return real(src, dst, ...rest)
  }), afterFailure: restoreValidAfterFailure})
  restoreCase('injectedStagedRevalidationFailure', null, {inject: injectThrow('prepare', (sql) => sql === 'PRAGMA user_version', (loc) => loc.includes('.restore-'), 2),
    afterFailure: restoreValidAfterFailure})
  restoreCase('injectedReopenFailure', null, {inject: (p) => {
    // Fail the first open of the live database after the replacement: the first busy_timeout exec on the live path
    // during restore happens in the reopen of the replaced database.
    const live = resolve(p.database).toLowerCase()
    return injectThrow('exec', (sql) => sql.startsWith('PRAGMA busy_timeout'), (loc) => loc === live, 1)()
  }, afterFailure: restoreValidAfterFailure})
  restoreCase('injectedAccumulatorRebuildFailure', null, {inject: (p) => {
    // The restored live database already has an accumulator from the staged open, so this also exercises a
    // failure in the quick_check of the reopened live database.
    const live = resolve(p.database).toLowerCase()
    return injectThrow('prepare', (sql) => sql === 'PRAGMA quick_check', (loc) => loc === live, 1)()
  }, afterFailure: restoreValidAfterFailure})
  return 'see L3-restore/*'
})

// L4 (W05-R44): compensation step collisions.
await probe('L4-step-collision', () => {
  const out = {}
  const cases = {
    sameRunSameRev: {run: 'run-1', rev: 1, expectConflict: true},
    sameRunOtherRev: {run: 'run-1', rev: 2, expectConflict: false},
    otherRunSameRev: {run: 'run-2', rev: 1, expectConflict: false},
  }
  for (const [label, item] of Object.entries(cases)) {
    const p = place(); const g = open(p); settled(g)
    if (item.run === 'run-2') g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-2', commandId: 'cmd-2', content: 'y', run: 'run-2'})
    const setup = g.reserveEffect({id: 'eff-9', run: item.run, step: 'compensate-comp-2', rev: item.rev, businessKey: 'bk-9', executor: 'executor-1',
      actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 1})
    const before = readDb(p.database)
    const c = counter()
    const first = attempt(() => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-2'}, c.exec))
    const afterFirst = readDb(p.database)
    let replayCodes = {}
    for (let i = 0; i < 100; i++) {
      const r = attempt(() => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-2'}, c.exec))
      const key = r.threw ? 'threw:' + r.threw : (r.error?.code ?? (r.duplicate ? 'duplicate' : r.executed ? 'executed' : 'other'))
      replayCodes[key] = (replayCodes[key] ?? 0) + 1
    }
    const fresh = item.expectConflict ? attempt(() => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-3'}, c.exec)) : null
    const freshId = item.expectConflict ? 'comp-3' : 'comp-2'
    let freshReplaySends = 0
    for (let i = 0; i < 100; i++) {
      const before2 = c.sends.length
      g.compensate('eff-1', {approval: 'approval-1', compensationId: freshId}, c.exec)
      g.dispatch(freshId, c.exec)
      freshReplaySends += c.sends.length - before2
    }
    out[label] = {setup, first, stateUnchangedByFirst: item.expectConflict ? JSON.stringify(before) === JSON.stringify(afterFirst) : null,
      approvalsAfterFirst: afterFirst.approvals, replayCodes, fresh, freshReplaySends, sends: c.sends, continuity: g.continuity().state}
    g.close()
    out[label].reopen = tryOpen(p)
  }
  return out
})

// L5: a crash inside restoreSnapshot, then the next start.
await probe('L5-restore-crash', () => {
  const out = {}
  for (const point of ['staged', 'previous', 'torn', 'replaced', 'reopening']) {
    const p = place()
    const observerFile = join(p.root, 'observer.log')
    const child = spawnSync(process.execPath, [join(here, 'restore-crash-child.mjs'), repo, p.database, p.witness, point, observerFile], {encoding: 'utf8', cwd: repo})
    const leftovers = extraFiles(p)
    const sendsByChild = fs.existsSync(observerFile) ? fs.readFileSync(observerFile, 'utf8').split('\n').filter(Boolean) : []
    const c = counter()
    let next
    try {
      const g = open(p)
      next = {opened: true, continuity: g.continuity().state, reason: g.continuity().reason, schemaVersion: g.schemaVersion(), effects: readDb(p.database).effects,
        uncertain: g.uncertainKeys().map((k) => k.id), dispatchEff2: attempt(() => g.dispatch('eff-2', c.exec)), recover: attempt(() => g.recover())}
      g.close()
      next.reopen = tryOpen(p)
    } catch (error) {
      next = {opened: false, threw: String(error.message).slice(0, 200)}
    }
    let operatorRecovery = null
    const previous = leftovers.find((name) => name.includes('.previous-') && !name.endsWith('-wal') && !name.endsWith('-shm'))
    if (!next.opened && previous) {
      // Operator recovery: put the saved previous database back.
      fs.copyFileSync(join(p.data, previous), p.database)
      for (const suffix of ['-wal', '-shm']) fs.rmSync(p.database + suffix, {force: true})
      operatorRecovery = tryOpen(p)
    }
    out[point] = {childExit: child.status, childStdout: child.stdout.trim().slice(0, 200), childStderr: child.stderr.trim().slice(0, 300), leftovers,
      sendsByChild, next, sendsAfterRestart: c.sends, operatorRecovery}
  }
  return out
})

console.log(JSON.stringify(results, null, 2))
