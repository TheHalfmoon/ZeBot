// Recheck adversarial probes N1 to N11 for the changes made after the final review
// (W05-R26 to W05-R32). Run from the repository root:
// node docs/zebot/execution/W05-review/probes-recheck/recheck-new.mjs <repo>
// Owner databases and the temporary compose trees live under the OS temp directory.
// Nothing in the repository is modified.
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, cpSync, readdirSync, copyFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync, execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const witnessUtil = await import(new URL('./witness-util.mjs', import.meta.url).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const results = {}
const credential = witnessUtil.APPROVER_CREDENTIALS['approver-1']

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-recheck-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function open(p, opts = {}) {
  return owner.openOwner({
    database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
    profile: fixture.profile, wallClock: () => opts.wall ?? fixture.clock.wall,
    approvers: opts.approvers ?? ['approver-1'],
    ...(opts.noCredentials ? {} : {approverCredentials: opts.approverCredentials ?? witnessUtil.APPROVER_CREDENTIALS}),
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
/** Settle eff-1, enroll approver-1 and record approval-1 with the configured credential. */
function settledAndApproved(g) {
  submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', receiptReply)
  g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  g.enrollApprover('approver-1')
  return g.approveCompensation({id: 'approval-1', effect: 'eff-1', approver: 'approver-1', credential})
}
function dbRow(p, sql, ...args) {
  const db = new DatabaseSync(p.database, {readOnly: true})
  try { const row = db.prepare(sql).get(...args); return row ? {...row} : undefined } finally { db.close() }
}
function child(p, operation, fault) {
  return spawnSync(process.execPath, ['apps/owner/main.ts', operation, '--database', p.database, '--witness', p.witness,
    '--workspace', fixture.workspace, '--owner-key', fixture.ownerKey, '--profile', fixture.profile,
    '--wall', String(fixture.clock.wall), '--fault', fault, '--fixture', 'fixtures/W05.json'], {encoding: 'utf8', cwd: repo})
}
async function probe(name, fn) {
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.stack || error)} }
}

// N1 (W05-R26): every main.ts fault mode for submit, then two restarts and a retry.
await probe('N1-submit-fault-modes', () => {
  const out = {}
  for (const fault of ['before-commit', 'after-database-commit', 'after-commit']) {
    const p = place(); let g = open(p); prepare(g); g.close()
    const crashed = child(p, 'submit', fault)
    const phaseOnDisk = witnessUtil.readWitness(p.witness).phase
    g = open(p)
    const first = g.continuity().state
    const inbox = g.counts().inbox
    const retry = g.submit({principal: fixture.principal, channel: fixture.channel, originalId: fixture.command.originalId,
      commandId: fixture.command.id, content: fixture.command.text, run: fixture.command.run})
    g.close()
    g = open(p); const second = g.continuity().state; g.close()
    out[fault] = {childExit: crashed.status, phaseOnDisk, continuityAfterOpen: first, inboxAfterOpen: inbox,
      retry: {ok: retry.ok, duplicate: retry.duplicate}, continuityAfterSecondRestart: second}
  }
  return out
})

// N2 (W05-R26): main.ts dispatch with before-commit and after-dispatch faults, then replay 100 times.
await probe('N2-dispatch-fault-modes', () => {
  const out = {}
  for (const fault of ['before-commit', 'after-database-commit', 'after-dispatch']) {
    const p = place(); let g = open(p); prepare(g)
    g.submit({principal: fixture.principal, channel: fixture.channel, originalId: fixture.command.originalId,
      commandId: fixture.command.id, content: fixture.command.text, run: fixture.command.run})
    const reserved = g.reserveEffect({...fixture.effect, run: fixture.command.run, grantRef: fixture.grant.id})
    g.close()
    const observer = join(p.root, 'observer.log')
    const crashed = spawnSync(process.execPath, ['apps/owner/main.ts', 'dispatch', '--database', p.database, '--witness', p.witness,
      '--workspace', fixture.workspace, '--owner-key', fixture.ownerKey, '--profile', fixture.profile,
      '--wall', String(fixture.clock.wall), '--fault', fault, '--fixture', 'fixtures/W05.json', '--observer', observer], {encoding: 'utf8', cwd: repo})
    g = open(p)
    const continuity = g.continuity().state
    g.recover()
    const state = g.effect(fixture.effect.id).state
    const c = counter()
    for (let i = 0; i < 100; i++) g.dispatch(fixture.effect.id, c.exec)
    g.close()
    const childSends = existsSync(observer) ? readFileSync(observer, 'utf8').split('\n').filter(Boolean).length : 0
    out[fault] = {reserved: reserved.ok, childExit: crashed.status, continuity, stateAfterRecover: state, childSends,
      replaySends: c.sends.length, totalSends: childSends + c.sends.length}
  }
  return out
})

// N3 (W05-R27): compose --check against real changes on disk in a temporary copy of the tree.
function composeTree(label) {
  const root = mkdtempSync(join(tmpdir(), `w05-compose-${label}-`))
  mkdirSync(join(root, 'tools', 'intake'), {recursive: true})
  for (const name of readdirSync(join(repo, 'tools/intake'))) {
    if (name.endsWith('.ts') || name.endsWith('.json')) copyFileSync(join(repo, 'tools/intake', name), join(root, 'tools/intake', name))
  }
  mkdirSync(join(root, 'apps', 'owner', 'node_modules', '@zebot'), {recursive: true})
  copyFileSync(join(repo, 'apps/owner/features.generated.ts'), join(root, 'apps/owner/features.generated.ts'))
  copyFileSync(join(repo, 'apps/owner/package.json'), join(root, 'apps/owner/package.json'))
  return root
}
function linkPackage(root, name, target) {
  execFileSync('cmd', ['/c', 'mklink', '/J', join(root, 'apps/owner/node_modules/@zebot', name), target], {stdio: 'ignore'})
}
function realPackages(root) {
  linkPackage(root, 'contracts', join(repo, 'packages/contracts'))
  linkPackage(root, 'policy', join(repo, 'packages/policy'))
}
function runCompose(root, ...args) {
  const r = spawnSync(process.execPath, [join(root, 'tools/intake/compose.ts'), ...args], {encoding: 'utf8', cwd: root, timeout: 60_000})
  let parsed
  try { parsed = JSON.parse(r.stdout) } catch { parsed = undefined }
  return {exit: r.status, failures: parsed?.failures ?? null, checks: parsed?.checks?.length ?? null, stderr: r.stderr.trim().slice(0, 300)}
}
function editProfile(root, edit) {
  const file = join(root, 'tools/intake/profile.json')
  const profile = JSON.parse(readFileSync(file, 'utf8'))
  edit(profile)
  writeFileSync(file, JSON.stringify(profile, null, 2))
}
await probe('N3-compose-real-file-changes', () => {
  const out = {}
  { const root = composeTree('clean'); realPackages(root); out.cleanCopy = runCompose(root, '--check') }
  { const root = composeTree('stale'); realPackages(root)
    writeFileSync(join(root, 'apps/owner/features.generated.ts'), readFileSync(join(root, 'apps/owner/features.generated.ts'), 'utf8') + 'export { factory as feature_extra } from "@zebot/extra"\n')
    out.staleGeneratedFileOnDisk = runCompose(root, '--check') }
  { const root = composeTree('allow'); realPackages(root)
    editProfile(root, (p) => { p.composition.verified = ['@zebot/contracts'] })
    out.profileAllowlistNarrowed = runCompose(root, '--check') }
  { const root = composeTree('cycle'); realPackages(root)
    editProfile(root, (p) => { p.composition.dependencies = {'@zebot/contracts': ['@zebot/policy'], '@zebot/policy': ['@zebot/contracts']} })
    out.profileCycle = runCompose(root, '--check') }
  { const root = composeTree('unauth'); realPackages(root)
    editProfile(root, (p) => { p.composition.requested = [...p.composition.requested, '@zebot/unverified']; p.composition.dependencies['@zebot/unverified'] = [] })
    out.profileRequestsUnverifiedFeature = runCompose(root, '--check') }
  { const root = composeTree('both'); realPackages(root)
    const text = readFileSync(join(root, 'apps/owner/features.generated.ts'), 'utf8') + 'export { factory as feature_extra } from "@zebot/extra"\n'
    writeFileSync(join(root, 'apps/owner/features.generated.ts'), text)
    editProfile(root, (p) => { p.composition.sha256 = createHash('sha256').update(text).digest('hex') })
    out.generatedFileAndPinnedDigestBothChanged = runCompose(root, '--check') }
  { const root = composeTree('missing'); realPackages(root)
    rmSync(join(root, 'apps/owner/features.generated.ts'))
    out.generatedFileMissing = runCompose(root, '--check') }
  { const root = composeTree('noentry'); realPackages(root)
    editProfile(root, (p) => { delete p.composition })
    out.profileWithoutComposition = runCompose(root, '--check') }
  { const root = composeTree('args'); realPackages(root)
    out.seedWithoutValue = runCompose(root, '--check', '--seed')
    out.unknownSeedValue = runCompose(root, '--check', '--seed', 'nonsense') }
  return out
})

// N4 (W05-R27): the import side-effect check with a policy package that starts something on import.
// The generated text and the pinned digest are unchanged, so only the child-process import check can catch these.
await probe('N4-compose-import-side-effects', () => {
  const variants = {
    tcpListen: "import {createServer} from 'node:net'\ncreateServer().listen(0)\n",
    refInterval: 'setInterval(() => {}, 1000)\n',
    unrefInterval: 'setInterval(() => {}, 1000).unref()\n',
    deferredListen: "import {createServer} from 'node:net'\nsetTimeout(() => createServer().listen(0), 50).unref()\n",
    sigintHandler: "process.on('SIGINT', () => {})\n",
    childProcess: "import {spawn} from 'node:child_process'\nspawn(process.execPath, ['-e', 'setTimeout(() => {}, 2000)'])\n",
    writesFile: "import {writeFileSync} from 'node:fs'\nwriteFileSync(new URL('./import-marker.txt', import.meta.url), 'started')\n",
    noSideEffect: '',
  }
  const out = {}
  for (const [label, body] of Object.entries(variants)) {
    const root = composeTree('side-' + label)
    const fake = join(root, 'fake-policy')
    mkdirSync(fake)
    writeFileSync(join(fake, 'package.json'), JSON.stringify({name: '@zebot/policy', private: true, type: 'module', exports: './index.js'}))
    writeFileSync(join(fake, 'index.js'), body + 'export const factory = () => ({})\n')
    linkPackage(root, 'contracts', join(repo, 'packages/contracts'))
    linkPackage(root, 'policy', fake)
    const r = runCompose(root, '--check')
    out[label] = {...r, detected: r.exit !== 0, markerWritten: existsSync(join(fake, 'import-marker.txt'))}
  }
  return out
})

// N5 (W05-R30): continuity lost immediately before compensate(), and between the compensation
// reservation and its dispatch.
await probe('N5-compensation-continuity-lost', () => {
  const out = {}
  { const p = place(); const g = open(p); prepare(g); const approved = settledAndApproved(g)
    const original = witnessUtil.readWitnessContent(p.witness)
    witnessUtil.writeWitnessContent(p.witness, '{"damaged":true}')
    const c = counter()
    const r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec)
    const comp = g.effect('comp-1')
    const approval = dbRow(p, "SELECT usedBy FROM compensationApproval WHERE id = 'approval-1'")
    g.close()
    witnessUtil.writeWitnessContent(p.witness, original)
    out.beforeCompensate = {approved: approved.ok, result: r, sends: c.sends.length, compensationState: comp?.state ?? null, approvalUsedBy: approval?.usedBy ?? null} }
  { const p = place(); const g = open(p); prepare(g); settledAndApproved(g)
    let writes = 0
    const realWrite = store.Witness.prototype.write
    const dir = p.witness
    store.Witness.prototype.write = function (record) {
      const result = realWrite.call(this, record)
      writes++
      // Third write is the final witness of the reservation; damage the record right after it.
      if (writes === 3) witnessUtil.writeWitnessContent(dir, '{"damaged":true}')
      return result
    }
    const c = counter()
    let r
    try { r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec) } finally { store.Witness.prototype.write = realWrite }
    const comp = g.effect('comp-1')
    const approval = dbRow(p, "SELECT usedBy FROM compensationApproval WHERE id = 'approval-1'")
    const retry = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, c.exec)
    g.close()
    out.betweenReservationAndDispatch = {result: r, sends: c.sends.length, compensationState: comp?.state ?? null,
      approvalUsedBy: approval?.usedBy ?? null, retry} }
  return out
})

// N6: a compensation left reserved (simulated crash between its reservation and its dispatch)
// is sent through the generic dispatch() path. Checks the original-grant gate (W05-R02) and the
// permit bound (W05-R22) on that path, and whether compensate() can ever finish it.
await probe('N6-reserved-compensation-via-generic-dispatch', () => {
  const now = fixture.clock.wall
  const leaveReserved = (grant) => {
    const p = place(); let g = open(p, {wall: now}); prepare(g, grant); settledAndApproved(g)
    let writes = 0
    const realWrite = store.Witness.prototype.write
    store.Witness.prototype.write = function (record) {
      writes++
      if (writes === 4) throw Error('simulated crash before the compensation dispatch')
      return realWrite.call(this, record)
    }
    let crash
    try { g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, () => ({acknowledged: false})) } catch (error) { crash = error.message } finally { store.Witness.prototype.write = realWrite }
    g.close()
    g = open(p, {wall: now})
    return {p, g, crash}
  }
  const out = {}
  { const {g, crash} = leaveReserved(fixture.grant)
    const continuity = g.continuity().state
    const state = g.effect('comp-1').state
    const retry = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, () => ({acknowledged: false}))
    const recovered = g.recover()
    const stillReserved = g.effect('comp-1').state
    const revoked = g.revokeGrant(fixture.grant.id)
    const usable = g.grantUsable(fixture.grant.id)
    const c = counter()
    const viaDispatch = g.dispatch('comp-1', c.exec)
    out.afterOriginalGrantRevoked = {crash, continuity, stateAfterRestart: state, compensateRetry: retry, recoverUnknown: recovered.unknown,
      stateAfterRecover: stillReserved, revokeGrant: revoked, originalGrantUsable: usable, genericDispatch: viaDispatch,
      sends: c.sends.length, finalState: g.effect('comp-1').state}
    g.close() }
  { const {g} = leaveReserved({...fixture.grant, expires: now + 500})
    const c = counter()
    const viaDispatch = g.dispatch('comp-1', c.exec)
    out.permitBound = {genericDispatch: viaDispatch, grantExpires: now + 500, permitUntil: c.sends[0]?.permitUntil ?? null,
      exceedsGrantByMs: c.sends[0] ? c.sends[0].permitUntil - (now + 500) : null}
    g.close() }
  return out
})

// N7 (W05-R31): the witness commit point. Observe the rollback journal beside the witness at COMMIT.
await probe('N7-witness-commit-point', () => {
  const p = place(); const g = open(p); prepare(g)
  const journal = witnessUtil.witnessPath(p.witness) + '-journal'
  const seen = []
  const realExec = DatabaseSync.prototype.exec
  DatabaseSync.prototype.exec = function (sql) {
    const isCommit = typeof sql === 'string' && sql.trim().toUpperCase() === 'COMMIT'
    const before = isCommit ? existsSync(journal) : undefined
    const result = realExec.call(this, sql)
    if (isCommit) seen.push({journalBeforeCommit: before, journalAfterCommit: existsSync(journal)})
    return result
  }
  try { submit(g, 1) } finally { DatabaseSync.prototype.exec = realExec }
  g.close()
  const source = readFileSync(join(repo, 'apps/owner/store.ts'), 'utf8')
  const witnessPragmas = /PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL/.test(source)
  return {commitsObserved: seen.length, witnessCommitsWithJournalPresentBeforeCommit: seen.filter((x) => x.journalBeforeCommit).length,
    journalRemovedAfterEveryWitnessCommit: seen.filter((x) => x.journalBeforeCommit).every((x) => !x.journalAfterCommit),
    witnessSourceUsesDeleteJournalWithFull: witnessPragmas}
})

// N8 (W05-R31): legacy JSON witness and damaged SQLite witness variants.
await probe('N8-witness-file-variants', () => {
  const out = {}
  { const p = place(); writeFileSync(join(p.witness, 'authority-witness.json'), '{"record":{},"mac":"00"}')
    const g = open(p); out.legacyJsonOnlyFreshDatabase = g.continuity(); g.close() }
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); g.close()
    witnessUtil.removeWitness(p.witness); writeFileSync(join(p.witness, 'authority-witness.json'), '{"record":{},"mac":"00"}')
    g = open(p); out.upgradedDirectoryWithLegacyJsonOnly = g.continuity(); g.close() }
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); g.close()
    const db = new DatabaseSync(witnessUtil.witnessPath(p.witness)); db.exec('DELETE FROM witness'); db.close()
    g = open(p); out.witnessRowDeleted = g.continuity(); g.close() }
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); g.close()
    const db = new DatabaseSync(witnessUtil.witnessPath(p.witness)); db.exec('DROP TABLE witness'); db.close()
    g = open(p); out.witnessTableDropped = {...g.continuity(), tableRecreated: (() => { const d = new DatabaseSync(witnessUtil.witnessPath(p.witness), {readOnly: true}); try { return Boolean(d.prepare("SELECT name FROM sqlite_master WHERE name = 'witness'").get()) } finally { d.close() } })()}; g.close() }
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); g.close()
    writeFileSync(witnessUtil.witnessPath(p.witness), 'not a database')
    g = open(p); out.witnessFileGarbage = g.continuity(); g.close() }
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); g.close()
    const db = new DatabaseSync(witnessUtil.witnessPath(p.witness))
    db.exec("CREATE TRIGGER keep_old BEFORE UPDATE ON witness BEGIN SELECT RAISE(IGNORE); END;"); db.close()
    g = open(p); const first = g.continuity().state
    reserve(g, 'run-1', 1); submit(g, 2)
    g.close(); g = open(p)
    out.witnessTriggerIgnoresUpdates = {continuityBefore: first, continuityAfterRestart: g.continuity()}
    g.close() }
  return out
})

// N9 (W05-R32): approval credential variants.
await probe('N9-approval-credentials', () => {
  const out = {}
  const attempt = (opts, request) => {
    const p = place(); const g = open(p, opts); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
    g.dispatch('eff-1', receiptReply); g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
    g.enrollApprover('approver-1')
    const r = g.approveCompensation({id: 'approval-1', effect: 'eff-1', approver: 'approver-1', ...request})
    g.close(); return r.ok ? 'approved' : r.error.code
  }
  out.configuredCredential = attempt({}, {credential})
  out.noCredentialsConfigured = attempt({noCredentials: true}, {credential})
  out.credentialConfiguredButApproverNotListed = attempt({approvers: []}, {credential})
  out.emptyConfiguredCredential = attempt({approverCredentials: {'approver-1': ''}}, {credential: ''})
  out.nonStringCredential = attempt({}, {credential: {toString: () => credential}})
  out.otherApproversCredential = attempt({approverCredentials: {'approver-1': credential, 'approver-2': 'other'}}, {credential: 'other'})
  out.prefixOfCredential = attempt({}, {credential: credential.slice(0, -1)})
  return out
})

// N10 (W05-R29 and W05-R30): business key reuse in every non-terminal state and dispatch error codes.
await probe('N10-business-key-and-refusal-codes', () => {
  const p = place(); const g = open(p); prepare(g); g.addBudget({id: 'big', cap: 100000})
  for (let i = 1; i <= 6; i++) submit(g, i)
  const reuse = {}
  reserve(g, 'run-1', 1, {budget: 'big'}); reuse.reserved = reserve(g, 'run-2', 11, {businessKey: 'bk-1', budget: 'big'}).error?.code ?? 'ok'
  reserve(g, 'run-1', 2, {budget: 'big'}); g.dispatch('eff-2', () => ({acknowledged: false})); reuse.held = reserve(g, 'run-2', 12, {businessKey: 'bk-2', budget: 'big'}).error?.code ?? 'ok'
  reserve(g, 'run-1', 3, {budget: 'big'}); g.dispatch('eff-3', receiptReply); reuse.received = reserve(g, 'run-2', 13, {businessKey: 'bk-3', budget: 'big'}).error?.code ?? 'ok'
  g.reconcile('eff-3', () => ({result: 'present', digest: fixture.effect.actionHash})); reuse.settled = reserve(g, 'run-2', 14, {businessKey: 'bk-3', budget: 'big', id: 'eff-14', step: 'step-14b'}).error?.code ?? 'ok'
  reserve(g, 'run-3', 5, {budget: 'big'}); g.stop('run-3', 'stop'); reuse.cancelledReusable = reserve(g, 'run-2', 15, {businessKey: 'bk-5', budget: 'big'}).error?.code ?? 'ok'
  reserve(g, 'run-4', 6, {budget: 'big'})
  witnessUtil.writeWitnessContent(p.witness, '{"damaged":true}')
  const c = counter()
  const refused = g.dispatch('eff-6', c.exec)
  const refusedAgain = g.dispatch('eff-6', c.exec)
  const out = {reuse, dispatchWhenContinuityLostDuringCall: refused, dispatchAfterQuarantineKnown: refusedAgain, sends: c.sends.length,
    effectState: g.effect('eff-6').state, reservation: dbRow(p, "SELECT status FROM reservation WHERE effect = 'eff-6'")?.status}
  g.close(); return out
})

// N11 (W05-R28): the shared gate ignores later options and survives repeated calls and a restart.
await probe('N11-single-policy-gate', () => {
  const policyFixture = JSON.parse(readFileSync(join(repo, 'fixtures/W04.json'), 'utf8'))
  const p = place(); let g = open(p)
  const options = (monotonicMs) => ({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs}})
  const a = g.createPolicyGate(options(1000))
  const gates = [a, g.createPolicyGate(options(5000)), g.createPolicyGate(options(1))]
  const ws = JSON.parse(a.checkpoint()).epochs[0][0]
  const before = Number(JSON.parse(a.checkpoint()).epochs[0][1])
  gates[2].revokeEpoch(ws)
  for (const gate of gates) gate.checkpoint()
  g.close()
  g = open(p)
  const after = Number(JSON.parse(g.createPolicyGate(options(1000)).checkpoint()).epochs.find(([id]) => id === ws)[1])
  g.close()
  return {allSameObject: gates.every((x) => x === a), epochBefore: before, epochAfterRestart: after}
})

console.log(JSON.stringify(results, null, 2))
