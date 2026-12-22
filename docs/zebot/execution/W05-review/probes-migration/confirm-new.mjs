// Confirmation probes C1 to C6 for the changes made after the independent recheck
// (W05-R31, W05-R33, W05-R34, W05-R35). Run from the repository root:
// node docs/zebot/execution/W05-review/probes-confirmation/confirm-new.mjs <repo>
// Owner databases and temporary compose trees live under the OS temp directory.
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, copyFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync, execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const only = process.argv[3]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const witnessUtil = await import(new URL('./witness-util.mjs', import.meta.url).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const results = {}
const credential = witnessUtil.APPROVER_CREDENTIALS['approver-1']
const NOW = fixture.clock.wall

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-confirm-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function open(p, opts = {}) {
  return owner.openOwner({
    database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
    profile: fixture.profile, wallClock: opts.clock ?? (() => opts.wall ?? NOW),
    approvers: opts.approvers ?? ['approver-1'], approverCredentials: witnessUtil.APPROVER_CREDENTIALS,
  })
}
function prepare(g, grant = fixture.grant) { g.addGrant(grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap}) }
function submit(g, n = 1) {
  return g.submit({principal: fixture.principal, channel: fixture.channel, originalId: `orig-${n}`, commandId: `cmd-${n}`, content: 'x', run: `run-${n}`})
}
function reserve(g, run, i, extra = {}) {
  return g.reserveEffect({id: `eff-${i}`, run, step: `step-${i}`, rev: 1, businessKey: `bk-${i}`, executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10, ...extra})
}
const receiptReply = () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}})
function counter() {
  const sends = []
  return {sends, exec: (e) => { sends.push({id: e.id, attempt: e.attempt, permitUntil: e.permitUntil}); return {acknowledged: false} }}
}
function settledAndApproved(g, approval = 'approval-1') {
  submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', receiptReply)
  g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  g.enrollApprover('approver-1')
  return g.approveCompensation({id: approval, effect: 'eff-1', approver: 'approver-1', credential})
}
function dbRow(p, sql, ...args) {
  const db = new DatabaseSync(p.database, {readOnly: true})
  try { const row = db.prepare(sql).get(...args); return row ? {...row} : undefined } finally { db.close() }
}
async function probe(name, fn) {
  if (only && !name.startsWith(only)) return
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.stack || error)} }
}

/** Leave comp-1 reserved: a simulated crash at the fourth witness write (before the compensation dispatch). */
function leaveReserved(opts = {}) {
  const p = place(); let g = open(p, opts); prepare(g, opts.grant ?? fixture.grant); const approved = settledAndApproved(g)
  let writes = 0
  const realWrite = store.Witness.prototype.write
  store.Witness.prototype.write = function (record) {
    writes++
    if (writes === 4) throw Error('simulated crash before the compensation dispatch')
    return realWrite.call(this, record)
  }
  try { g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, () => ({acknowledged: false})) } catch {} finally { store.Witness.prototype.write = realWrite }
  g.close()
  return {p, approved: approved.ok}
}

// C1 (W05-R33): a reserved compensation through generic dispatch() and through compensate() resume.
await probe('C1-reserved-compensation-paths', () => {
  const out = {}
  const scenario = (label, fn, opts = {}) => {
    const {p, approved} = leaveReserved(opts)
    const g = open(p, opts.reopen ?? opts)
    const before = {continuity: g.continuity().state, state: g.effect('comp-1')?.state}
    const c = counter()
    let result
    try { result = fn(g, c, p) } catch (error) { result = {threw: error.message} }
    let finalState = null
    let continuityAfter = null
    try { finalState = g.effect('comp-1')?.state ?? null; continuityAfter = g.continuity().state; g.close() } catch {
      const r = open(p, opts.reopen ?? opts); finalState = r.effect('comp-1')?.state ?? null; continuityAfter = r.continuity().state; r.close()
    }
    out[label] = {approved, before, result, sends: c.sends.length, permitUntil: c.sends[0]?.permitUntil ?? null, finalState, continuityAfter}
  }
  scenario('validGenericDispatchThenReplays', (g, c) => {
    const first = g.dispatch('comp-1', c.exec)
    const again = g.dispatch('comp-1', c.exec)
    const viaCompensate = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec)
    return {first, again, viaCompensate}
  })
  scenario('originalGrantRevoked', (g, c) => { g.revokeGrant(fixture.grant.id); return g.dispatch('comp-1', c.exec) })
  scenario('originalGrantExpiresIn500ms', (g, c) => g.dispatch('comp-1', c.exec), {grant: {...fixture.grant, expires: NOW + 500}})
  scenario('approverSessionRevoked', (g, c) => { g.revokeSession('approver-1'); return g.dispatch('comp-1', c.exec) })
  scenario('principalSessionRevoked', (g, c) => { g.revokeSession(fixture.principal); return g.dispatch('comp-1', c.exec) })
  scenario('approverRemovedFromConfiguration', (g, c) => g.dispatch('comp-1', c.exec), {reopen: {approvers: []}})
  scenario('approvalExpiredAfter11Minutes', (g, c) => {
    const d = g.dispatch('comp-1', c.exec)
    const newApproval = g.approveCompensation({id: 'approval-2', effect: 'eff-1', approver: 'approver-1', credential})
    const retryNewId = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    return {dispatch: d, newApproval, retryWithNewApprovalAndId: retryNewId}
  }, {reopen: {wall: NOW + 11 * 60_000}})
  scenario('runStopped', (g, c) => { const s = g.stop('run-1', 'stop'); return {stop: s.ok, dispatch: g.dispatch('comp-1', c.exec)} })
  scenario('admissionStopped', (g, c) => { g.stopAdmission(); return g.dispatch('comp-1', c.exec) })
  scenario('resumeViaCompensateSameIdAndApproval', (g, c) => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec))
  scenario('resumeViaCompensateOtherApproval', (g, c) => g.compensate('eff-1', {approval: 'approval-x', compensationId: 'comp-1'}, c.exec))
  scenario('resumeViaCompensateOtherId', (g, c) => g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-9'}, c.exec))
  scenario('resumeAfterGrantRevokedViaCompensate', (g, c) => { g.revokeGrant(fixture.grant.id); return g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec) })
  scenario('decisionRowExpiryEdited', (g, c, p) => {
    g.close()
    const s = new store.Store({database: p.database, accumulatorKey: witnessUtil.witnessKey(p.witness)})
    s.run("UPDATE decision SET expires = 0 WHERE id = 'decision-comp-1'")
    s.close()
    const g2 = open(p)
    const r = {continuity: g2.continuity().state, dispatch: g2.dispatch('comp-1', c.exec)}
    g2.close()
    return r
  })
  return out
})

// C2 (W05-R34): continuity lost before compensate() and between the reservation and its dispatch.
await probe('C2-compensate-continuity-lost', () => {
  const out = {}
  { const p = place(); const g = open(p); prepare(g); settledAndApproved(g)
    const original = witnessUtil.readWitnessContent(p.witness)
    witnessUtil.writeWitnessContent(p.witness, '{"damaged":true}')
    const c = counter()
    const r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec)
    out.beforeCompensate = {result: r, sends: c.sends.length, compensation: g.effect('comp-1')?.state ?? null,
      approvalUsedBy: dbRow(p, "SELECT usedBy FROM compensationApproval WHERE id = 'approval-1'")?.usedBy ?? null,
      decisions: dbRow(p, 'SELECT count(*) AS n FROM decision').n}
    g.close()
    witnessUtil.writeWitnessContent(p.witness, original)
    const g2 = open(p); const c2 = counter()
    out.beforeCompensate.afterWitnessRestored = {continuity: g2.continuity().state,
      compensate: g2.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c2.exec), sends: c2.sends.length}
    g2.close() }
  { const p = place(); const g = open(p); prepare(g); settledAndApproved(g)
    let writes = 0; let saved
    const realWrite = store.Witness.prototype.write
    const dir = p.witness
    store.Witness.prototype.write = function (record) {
      const result = realWrite.call(this, record)
      writes++
      if (writes === 3) { saved = witnessUtil.readWitnessContent(dir); witnessUtil.writeWitnessContent(dir, '{"damaged":true}') }
      return result
    }
    const c = counter()
    let r
    try { r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec) } finally { store.Witness.prototype.write = realWrite }
    const retry = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec)
    const viaDispatch = g.dispatch('comp-1', c.exec)
    out.betweenReservationAndDispatch = {result: r, retry, viaDispatch, sends: c.sends.length, compensation: g.effect('comp-1')?.state ?? null,
      approvalUsedBy: dbRow(p, "SELECT usedBy FROM compensationApproval WHERE id = 'approval-1'")?.usedBy ?? null}
    g.close()
    witnessUtil.writeWitnessContent(p.witness, saved)
    const g2 = open(p); const c2 = counter()
    out.betweenReservationAndDispatch.afterWitnessRestored = {continuity: g2.continuity().state,
      resume: g2.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c2.exec), sends: c2.sends.length,
      replay: g2.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c2.exec), sendsAfterReplay: c2.sends.length}
    g2.close() }
  return out
})

// C3 (W05-R35): the compose import check against packages that do something on import.
function composeTree(label) {
  const root = mkdtempSync(join(tmpdir(), `w05-cc-${label}-`))
  mkdirSync(join(root, 'tools', 'intake'), {recursive: true})
  for (const name of readdirSync(join(repo, 'tools/intake'))) {
    if (name.endsWith('.ts') || name.endsWith('.json')) copyFileSync(join(repo, 'tools/intake', name), join(root, 'tools/intake', name))
  }
  mkdirSync(join(root, 'apps', 'owner', 'node_modules', '@zebot'), {recursive: true})
  copyFileSync(join(repo, 'apps/owner/features.generated.ts'), join(root, 'apps/owner/features.generated.ts'))
  copyFileSync(join(repo, 'apps/owner/package.json'), join(root, 'apps/owner/package.json'))
  return root
}
function link(root, name, target) {
  execFileSync('cmd', ['/c', 'mklink', '/J', join(root, 'apps/owner/node_modules/@zebot', name), target], {stdio: 'ignore'})
}
await probe('C3-compose-import-side-effects', () => {
  const variants = {
    tcpListen: "import {createServer} from 'node:net'\ncreateServer().listen(0)\n",
    httpListen: "import {createServer} from 'node:http'\ncreateServer(() => {}).listen(0)\n",
    outboundConnect: "import {connect} from 'node:net'\nconnect(9, '127.0.0.1').on('error', () => {})\n",
    udpBind: "import {createSocket} from 'node:dgram'\ncreateSocket('udp4').bind(0)\n",
    refInterval: 'setInterval(() => {}, 1000)\n',
    unrefInterval: 'setInterval(() => {}, 1000).unref()\n',
    deferredListenUnrefTimer: "import {createServer} from 'node:net'\nsetTimeout(() => createServer().listen(0), 50).unref()\n",
    deferredIntervalImmediateChain: 'const later = (n, f) => n ? setImmediate(() => later(n - 1, f)) : f()\nlater(3, () => setInterval(() => {}, 1000).unref())\n',
    deferredListenImmediateChain: "import {createServer} from 'node:net'\nconst later = (n, f) => n ? setImmediate(() => later(n - 1, f)) : f()\nlater(3, () => createServer().listen(0).unref())\n",
    deferredListenPromiseChain: "import {createServer} from 'node:net'\nlet p = Promise.resolve()\nfor (let i = 0; i < 50; i++) p = p.then(() => {})\np.then(() => createServer().listen(0).unref())\n",
    fsWatch: "import {watch} from 'node:fs'\nwatch(new URL('.', import.meta.url)).unref()\n",
    fsWatchFile: "import {watchFile} from 'node:fs'\nwatchFile(new URL('./package.json', import.meta.url), () => {})\n",
    sigintHandler: "process.on('SIGINT', () => {})\n",
    exitHandler: "process.on('exit', () => {})\n",
    stdinResume: 'process.stdin.resume()\n',
    childProcess: "import {spawn} from 'node:child_process'\nspawn(process.execPath, ['-e', '0'])\n",
    worker: "import {Worker} from 'node:worker_threads'\nnew Worker('setTimeout(() => {}, 100)', {eval: true}).unref()\n",
    writesFile: "import {writeFileSync} from 'node:fs'\nwriteFileSync(new URL('./import-marker.txt', import.meta.url), 'started')\n",
    busyLoop: 'const end = Date.now() + 30000\nwhile (Date.now() < end) {}\n',
    topLevelAwaitForever: 'await new Promise(() => {})\n',
    noSideEffect: '',
  }
  const out = {}
  for (const [label, body] of Object.entries(variants)) {
    const root = composeTree(label.slice(0, 12))
    const fake = join(root, 'fake-policy')
    mkdirSync(fake)
    writeFileSync(join(fake, 'package.json'), JSON.stringify({name: '@zebot/policy', private: true, type: 'module', exports: './index.js'}))
    writeFileSync(join(fake, 'index.js'), body + 'export const factory = () => ({})\n')
    link(root, 'contracts', join(repo, 'packages/contracts'))
    link(root, 'policy', fake)
    const started = performance.now()
    const r = spawnSync(process.execPath, [join(root, 'tools/intake/compose.ts'), '--check'], {encoding: 'utf8', cwd: root, timeout: 60_000})
    const ms = Math.round(performance.now() - started)
    let parsed; try { parsed = JSON.parse(r.stdout) } catch {}
    out[label] = {exit: r.status, ms, rejected: r.status !== 0, failures: parsed?.failures?.map((f) => f.slice(0, 220)) ?? null,
      markerWritten: existsSync(join(fake, 'import-marker.txt'))}
  }
  return out
})

// C4 (W05-R31): the witness database journal mode and commit files.
await probe('C4-witness-wal', () => {
  const p = place(); const g = open(p); prepare(g)
  const wfile = witnessUtil.witnessPath(p.witness)
  const seen = []
  const realExec = DatabaseSync.prototype.exec
  DatabaseSync.prototype.exec = function (sql) {
    const isCommit = typeof sql === 'string' && sql.trim().toUpperCase() === 'COMMIT'
    const before = isCommit ? {journal: existsSync(wfile + '-journal'), wal: existsSync(wfile + '-wal')} : undefined
    const result = realExec.call(this, sql)
    if (isCommit) seen.push({before, after: {journal: existsSync(wfile + '-journal'), wal: existsSync(wfile + '-wal')}})
    return result
  }
  try { submit(g, 1); submit(g, 2) } finally { DatabaseSync.prototype.exec = realExec }
  const probeDb = new DatabaseSync(wfile)
  const mode = probeDb.prepare('PRAGMA journal_mode').get().journal_mode
  probeDb.close()
  const filesWhileOpen = witnessUtil.witnessFiles(p.witness)
  g.close()
  const filesAfterClose = witnessUtil.witnessFiles(p.witness)
  return {persistentJournalMode: mode, commits: seen.length, anyRollbackJournalAtCommit: seen.some((x) => x.before.journal || x.after.journal),
    walPresentAtEveryCommit: seen.every((x) => x.before.wal && x.after.wal), filesWhileOpen, filesAfterClose}
})

// C5: lost witness writes with WAL, simulated by putting back earlier witness bytes (database and WAL).
await probe('C5-lost-witness-write-wal', () => {
  const p = place(); let g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
  const earlier = witnessUtil.snapshotWitness(p.witness)
  const c = counter(); g.dispatch('eff-1', c.exec); g.close()
  witnessUtil.restoreWitness(p.witness, earlier)
  g = open(p)
  const out = {continuity: g.continuity().state, reason: g.continuity().reason, redispatch: g.dispatch('eff-1', c.exec), sends: c.sends.length}
  g.close(); return out
})

// C6: dispatch refusal codes when continuity is lost during the call (earlier low note).
await probe('C6-refusal-codes', () => {
  const p = place(); const g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
  witnessUtil.writeWitnessContent(p.witness, '{"damaged":true}')
  const c = counter()
  const out = {first: g.dispatch('eff-1', c.exec), second: g.dispatch('eff-1', c.exec), sends: c.sends.length}
  g.close(); return out
})

console.log(JSON.stringify(results, null, 2))
