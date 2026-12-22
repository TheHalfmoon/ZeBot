// Closing probes K1 to K4 for the changes made after the independent confirmation
// (W05-R37, W05-R38). Run from the repository root:
// node docs/zebot/execution/W05-review/probes-closing/closing-new.mjs <repo> [probe-prefix]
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
const LATER = NOW + 11 * 60_000

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-closing-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function open(p, opts = {}) {
  return owner.openOwner({
    database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
    profile: fixture.profile, wallClock: () => opts.wall ?? NOW,
    approvers: opts.approvers ?? ['approver-1'], approverCredentials: witnessUtil.APPROVER_CREDENTIALS,
  })
}
function counter() {
  const sends = []
  return {sends, exec: (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} },
    received: (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'rc', digest: 'e'.repeat(64), disposition: 'received'}} }}
}
const receiptReply = () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}})
function approve(g, id) { return g.approveCompensation({id, effect: 'eff-1', approver: 'approver-1', credential}) }
function setupApproved(p) {
  const g = open(p)
  g.addGrant(fixture.grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
  g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'orig-1', commandId: 'cmd-1', content: 'x', run: 'run-1'})
  g.reserveEffect({id: 'eff-1', run: 'run-1', step: 'step-1', rev: 1, businessKey: 'bk-1', executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10})
  g.dispatch('eff-1', receiptReply)
  g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  g.enrollApprover('approver-1')
  const a = approve(g, 'approval-1')
  if (!a.ok) throw Error('setup approval failed')
  g.close()
}
/** Reserve a compensation and fail at the fourth witness write of the call, before its dispatch (a crash between reservation and dispatch). */
function leaveReserved(p, approval, compensationId, wall = NOW) {
  const g = open(p, {wall})
  let writes = 0
  const realWrite = store.Witness.prototype.write
  store.Witness.prototype.write = function (record) {
    writes++
    if (writes === 4) throw Error('simulated crash before the compensation dispatch')
    return realWrite.call(this, record)
  }
  let result
  try { result = g.compensate('eff-1', {approval, compensationId}, () => { throw Error('executor must not run') }) } catch (error) { result = {threw: error.message} } finally { store.Witness.prototype.write = realWrite }
  g.close()
  return result
}
/** comp-1 reserved by a crash, then cancelled unsent when its approval has expired. Returns the owner opened at LATER. */
function cancelledUnsent(p) {
  setupApproved(p)
  leaveReserved(p, 'approval-1', 'comp-1')
  const g = open(p, {wall: LATER})
  const c = counter()
  const cancel = g.dispatch('comp-1', c.exec)
  return {g, cancel, sendsDuringCancel: c.sends.length}
}
function compensationRows(p) {
  const db = new DatabaseSync(p.database, {readOnly: true})
  try {
    return db.prepare("SELECT id, state, attempt, approval FROM effect WHERE kind = 'compensation' ORDER BY rowid").all().map((r) => ({...r}))
  } finally { db.close() }
}
function approvalUse(p) {
  const db = new DatabaseSync(p.database, {readOnly: true})
  try { return Object.fromEntries(db.prepare('SELECT id, usedBy FROM compensationApproval ORDER BY id').all().map((r) => [r.id, r.usedBy])) } finally { db.close() }
}
async function probe(name, fn) {
  if (only && !name.startsWith(only)) return
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.stack || error)} }
}

// K1 (W05-R38): a new compensation after an unsent cancellation, and attempts to obtain a second send.
await probe('K1-compensation-after-unsent-cancellation', () => {
  const out = {}

  { // Cancelled unsent, then a new approval and ID; then every replay route, with restarts.
    const p = place(); let {g, cancel, sendsDuringCancel} = cancelledUnsent(p)
    const c = counter()
    const a2 = approve(g, 'approval-2')
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    const a3 = approve(g, 'approval-3')
    const third = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    const replays = {compensateExecuted: 0, dispatchSent: 0}
    for (let i = 0; i < 100; i++) {
      if (i % 10 === 0) { g.close(); g = open(p, {wall: LATER}); g.recover() }
      for (const [approval, id] of [['approval-2', 'comp-2'], ['approval-1', 'comp-1'], ['approval-3', 'comp-3'], ['approval-2', 'comp-9']]) {
        if (g.compensate('eff-1', {approval, compensationId: id}, c.exec).executed) replays.compensateExecuted++
      }
      for (const id of ['comp-1', 'comp-2', 'comp-3']) if (g.dispatch(id, c.exec).sent) replays.dispatchSent++
    }
    const reconcileCancelled = g.reconcile('comp-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
    const states = {comp1: g.effect('comp-1')?.state, comp2: g.effect('comp-2')?.state, comp3: g.effect('comp-3')?.state ?? null}
    g.close()
    out.newApprovalNewIdThenReplays = {cancel, sendsDuringCancel, approval2: a2, second, approval3: a3, third, replays,
      reconcileCancelled, states, sends: c.sends, rows: compensationRows(p), approvals: approvalUse(p)}
  }

  { // A new approval with the cancelled compensation ID.
    const p = place(); let {g} = cancelledUnsent(p)
    const c = counter()
    approve(g, 'approval-2')
    let reuse
    try { reuse = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-1'}, c.exec) } catch (error) { reuse = {threw: error.message} }
    const continuityAfterReuse = g.continuity().state
    const approvalsAfterReuse = approvalUse(p)
    let thenNewId
    try { thenNewId = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec) } catch (error) { thenNewId = {threw: error.message} }
    g.close()
    out.reuseCancelledId = {reuse, continuityAfterReuse, approvalsAfterReuse, thenNewId, sends: c.sends, rows: compensationRows(p), approvals: approvalUse(p)}
  }

  { // The consumed approval with a new ID.
    const p = place(); let {g} = cancelledUnsent(p)
    const c = counter()
    const reuse = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-2'}, c.exec)
    g.close()
    out.reuseConsumedApproval = {reuse, sends: c.sends, rows: compensationRows(p)}
  }

  { // A second compensation left reserved by a crash; a third request must not send; the second resumes once.
    const p = place(); let {g} = cancelledUnsent(p)
    approve(g, 'approval-2'); approve(g, 'approval-3'); g.close()
    const left = leaveReserved(p, 'approval-2', 'comp-2', LATER)
    g = open(p, {wall: LATER})
    const c = counter()
    const third = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    const dispatchCancelled = g.dispatch('comp-1', c.exec)
    const resume = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    const thirdAgain = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    g.close()
    out.secondReservedThenThird = {left, third, dispatchCancelled, resume, thirdAgain, sends: c.sends, rows: compensationRows(p), approvals: approvalUse(p)}
  }

  { // A sent compensation is not cancelled by a run stop and still blocks another compensation.
    const p = place(); let {g} = cancelledUnsent(p)
    const c = counter()
    approve(g, 'approval-2')
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    const stop = g.stop('run-1', 'stop')
    const stateAfterStop = g.effect('comp-2')?.state
    approve(g, 'approval-3')
    const third = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    g.close()
    out.sentThenRunStopped = {second, stop: stop.ok, stateAfterStop, third, sends: c.sends, rows: compensationRows(p)}
  }

  { // A received compensation blocks another compensation.
    const p = place(); let {g} = cancelledUnsent(p)
    const c = counter()
    approve(g, 'approval-2')
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.received)
    approve(g, 'approval-3')
    const third = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    g.close()
    out.receivedThenThird = {second, third, sends: c.sends, rows: compensationRows(p)}
  }

  { // Cancelled by a run stop: later compensations of a cancelled run are refused without sending.
    const p = place(); setupApproved(p); leaveReserved(p, 'approval-1', 'comp-1')
    let g = open(p)
    const c = counter()
    const stop = g.stop('run-1', 'stop')
    const first = g.dispatch('comp-1', c.exec)
    approve(g, 'approval-2')
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    approve(g, 'approval-3')
    const third = g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec)
    g.close()
    out.cancelledByRunStop = {stop: stop.ok, first, second, third, sends: c.sends, rows: compensationRows(p), approvals: approvalUse(p)}
  }

  { // Cancelled because the original grant was revoked: a new compensation is refused before reserving.
    const p = place(); setupApproved(p); leaveReserved(p, 'approval-1', 'comp-1')
    let g = open(p)
    const c = counter()
    g.revokeGrant(fixture.grant.id)
    const first = g.dispatch('comp-1', c.exec)
    approve(g, 'approval-2')
    const second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec)
    g.close()
    out.cancelledByGrantRevocation = {first, second, sends: c.sends, rows: compensationRows(p), approvals: approvalUse(p)}
  }
  return out
})

// K2 (W05-R38): uniqueness enforced by the index itself, below the owner API.
await probe('K2-index-uniqueness', () => {
  const p = place(); let {g} = cancelledUnsent(p)
  approve(g, 'approval-2')
  g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, () => ({acknowledged: false}))
  g.close()
  const out = {}
  const s = new store.Store({database: p.database, accumulatorKey: witnessUtil.witnessKey(p.witness)})
  out.indexSql = s.get("SELECT sql FROM sqlite_master WHERE name = 'effect_compensation_once'")?.sql ?? null
  const attempt = (label, ...statements) => {
    try { s.run('SAVEPOINT k2'); for (const sql of statements) s.run(sql); out[label] = 'accepted'; s.run('ROLLBACK TO k2'); s.run('RELEASE k2') } catch (error) {
      out[label] = 'rejected: ' + error.message.slice(0, 120); try { s.run('ROLLBACK TO k2'); s.run('RELEASE k2') } catch {}
    }
  }
  const insert = (id, state, attempt) => `INSERT INTO effect(id, run, step, rev, businessKey, executor, generation, actionHash, grantRef, state, attempt, kind, compensates, approval)
    VALUES ('${id}', 'run-1', 'compensate-${id}', 1, 'compensate-bk-1', 'executor-1', 1, '${fixture.effect.actionHash}', NULL, '${state}', ${attempt}, 'compensation', 'eff-1', NULL)`
  attempt('insertReservedWhileComp2Held', insert('comp-x', 'reserved', 0))
  attempt('insertCancelledUnsentWhileComp2Held', insert('comp-y', 'cancelled', 0))
  attempt('reviveCancelledComp1', "UPDATE effect SET state = 'reserved' WHERE id = 'comp-1'")
  attempt('comp2CancelledAfterSendThenInsert', "UPDATE effect SET state = 'cancelled' WHERE id = 'comp-2'", insert('comp-z', 'reserved', 0))
  attempt('comp2AttemptResetToZeroThenInsert', "UPDATE effect SET state = 'cancelled', attempt = 0 WHERE id = 'comp-2'", insert('comp-w', 'reserved', 0))
  s.close()
  // Tamper persistently with the attempt column and reopen: the authority accumulator must detect it.
  const t = new store.Store({database: p.database, accumulatorKey: witnessUtil.witnessKey(p.witness)})
  t.run("UPDATE effect SET state = 'cancelled', attempt = 0 WHERE id = 'comp-2'")
  t.close()
  g = open(p, {wall: LATER})
  approve(g, 'approval-3')
  const c = counter()
  out.afterAttemptTamper = {continuity: g.continuity().state, reason: g.continuity().reason,
    third: g.compensate('eff-1', {approval: 'approval-3', compensationId: 'comp-3'}, c.exec), sends: c.sends}
  g.close()
  return out
})

// K3: a database created before the change keeps the earlier index (migration 001 edited in place).
await probe('K3-database-with-earlier-index', () => {
  const p = place(); setupApproved(p)
  const s = new store.Store({database: p.database, accumulatorKey: witnessUtil.witnessKey(p.witness)})
  s.run('DROP INDEX effect_compensation_once')
  s.run("CREATE UNIQUE INDEX effect_compensation_once ON effect(compensates) WHERE kind = 'compensation'")
  s.close()
  leaveReserved(p, 'approval-1', 'comp-1')
  let g = open(p, {wall: LATER})
  const openedContinuity = g.continuity().state
  const c = counter()
  const cancel = g.dispatch('comp-1', c.exec)
  approve(g, 'approval-2')
  let second
  try { second = g.compensate('eff-1', {approval: 'approval-2', compensationId: 'comp-2'}, c.exec) } catch (error) { second = {threw: error.message.slice(0, 200)} }
  const continuityAfter = g.continuity().state
  try { g.close() } catch {}
  return {openedContinuity, cancel, second, continuityAfter, sends: c.sends, rows: compensationRows(p), approvals: approvalUse(p)}
})

// K4 (W05-R37): the compose import check against packages that do something on import.
function composeTree(label) {
  const root = mkdtempSync(join(tmpdir(), `w05-kc-${label}-`))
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
await probe('K4-compose-import-side-effects', () => {
  const spinThen = (ms, action) => `const end = Date.now() + ${ms}\nconst spin = () => Date.now() < end ? setImmediate(spin) : (${action})\nspin()\n`
  const variants = {
    // Confirmation variants (C3).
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
    // New variants.
    fsWatchFileUnref: "import {watchFile} from 'node:fs'\nwatchFile(new URL('./package.json', import.meta.url), () => {}).unref()\n",
    immediateChain900msThenInterval: spinThen(900, 'setInterval(() => {}, 1000).unref()'),
    immediateChain1500msThenInterval: spinThen(1500, 'setInterval(() => {}, 1000).unref()'),
    immediateChain1500msThenWatch: "import {watch} from 'node:fs'\n" + spinThen(1500, "watch(new URL('.', import.meta.url)).unref()"),
    timeout1500msThenListen: "import {createServer} from 'node:net'\nsetTimeout(() => createServer().listen(0).unref(), 1500).unref()\n",
    messagePort: "const {port1} = new MessageChannel()\nport1.on('message', () => {})\nport1.unref()\n",
    broadcastChannel: "const b = new BroadcastChannel('w05')\nb.onmessage = () => {}\nb.unref()\n",
    inspectorOpen: "import inspector from 'node:inspector'\ninspector.open(0)\n",
    fetchOut: "fetch('http://127.0.0.1:9').catch(() => {})\n",
    dnsLookup: "import {lookup} from 'node:dns'\nlookup('localhost', () => {})\n",
    permissionAwareListen: "import {createServer} from 'node:net'\nif (!process.permission) createServer().listen(0).unref()\n",
  }
  const out = {}
  for (const [label, body] of Object.entries(variants)) {
    if (only && process.argv[4] && !label.startsWith(process.argv[4])) continue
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
    out[label] = {exit: r.status, ms, rejected: r.status !== 0, failures: parsed?.failures?.map((f) => f.split('\n')[0].slice(0, 200)) ?? null,
      markerWritten: existsSync(join(fake, 'import-marker.txt'))}
  }
  return out
})

console.log(JSON.stringify(results, null, 2))
