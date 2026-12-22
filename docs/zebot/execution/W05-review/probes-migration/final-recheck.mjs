// Confirmation copy of probes-recheck/final-recheck.mjs. Only change: Q6 snapshots and restores
// the witness database together with its WAL file.
// Recheck copy of probes-final/final.mjs. Changes, preserving each probe's intent:
// - witness records are read from and written to authority-witness.sqlite (witness-util.mjs).
// - Q6 simulates the lost witness write by putting back the earlier witness database bytes.
// - Q7 removes the SQLite witness instead of authority-witness.json.
// - open() configures approverCredentials. Q13 now records approval without a credential,
//   with a wrong credential and with the configured credential.
// Final-review adversarial probes Q1 to Q14. Run from the repository root:
// node docs/zebot/execution/W05-review/probes-recheck/final-recheck.mjs <repo>
// All databases live under the OS temp directory. Only the public owner API is
// used, except where a probe simulates an attacker, a crash or a lost write on disk.
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, copyFileSync, rmSync, cpSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync, execFileSync} from 'node:child_process'
import {createHash, createHmac} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const witnessUtil = await import(new URL('./witness-util.mjs', import.meta.url).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const policyFixture = JSON.parse(readFileSync(join(repo, 'fixtures/W04.json'), 'utf8'))
const results = {}

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-final-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function open(p, opts = {}) {
  return owner.openOwner({
    database: opts.database ?? p.database, witnessDirectory: opts.witness ?? p.witness,
    workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: opts.profile ?? fixture.profile,
    wallClock: () => (opts.clock ? opts.clock() : opts.wall ?? fixture.clock.wall), approvers: ['approver-1'],
    approverCredentials: witnessUtil.APPROVER_CREDENTIALS,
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
function counter() {
  const sends = []
  return {sends, exec: (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} }}
}
const receiptReply = (ref = 'r1') => () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: ref, digest: 'e'.repeat(64), disposition: 'received'}})
const key = (p) => Buffer.from(readFileSync(join(p.witness, 'authority-witness.key'), 'utf8').trim(), 'hex')
const witnessRecord = (p) => witnessUtil.readWitness(p.witness)
function child(p, operation, fault) {
  return spawnSync(process.execPath, ['apps/owner/main.ts', operation, '--database', p.database, '--witness', p.witness,
    '--workspace', fixture.workspace, '--owner-key', fixture.ownerKey, '--profile', fixture.profile,
    '--wall', String(fixture.clock.wall), '--fault', fault, '--fixture', 'fixtures/W05.json'], {encoding: 'utf8', cwd: repo})
}
async function probe(name, fn) {
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.message || error)} }
}

// Q1: the acceptance case "crash before commit" (main.ts submit --fault before-commit).
// The process exits inside the transaction after the intended pending witness is written.
await probe('Q1-crash-before-commit-continuity', () => {
  const p = place(); let g = open(p); prepare(g); g.close()
  const before = witnessRecord(p)
  const crashed = child(p, 'submit', 'before-commit')
  const pending = witnessRecord(p)
  g = open(p)
  const afterOpen = g.continuity()
  const finalized = witnessRecord(p)
  const counts = g.counts()
  const retry = submit(g, 'after')
  const reserved = reserve(g, 'run-after', 1)
  const c = counter()
  const dispatched = g.dispatch('eff-1', c.exec)
  g.close()
  g = open(p)
  const afterSecondRestart = g.continuity()
  g.close()
  return {
    childExit: crashed.status,
    pendingOnDisk: {phase: pending.phase, authoritySeq: pending.authoritySeq, previousSeq: pending.previousSeq,
      digestEqualsPrevious: pending.digest === pending.previousDigest, previousEqualsCommitted: pending.previousDigest === before.digest},
    witnessAfterRecovery: {phase: finalized.phase, authoritySeq: finalized.authoritySeq, digestIsIntendedNotCommitted: finalized.digest === pending.digest && finalized.digest !== before.digest},
    databaseCounts: counts,
    continuityAfterOpen: afterOpen,
    submitRetry: retry.ok, reserve: reserved, dispatch: dispatched, sends: c.sends.length,
    continuityAfterSecondRestart: afterSecondRestart,
  }
})

// Q2: control for Q1. Crash before the first pending witness write is reached (no fault) and
// the clean previous-state branch with the pre-transaction pending record.
await probe('Q2-backward-branch-with-first-pending-record', () => {
  const p = place(); let g = open(p); prepare(g); g.close()
  let first
  const realWrite = store.Witness.prototype.write
  g = open(p)
  store.Witness.prototype.write = function (record) {
    if (record.phase === 'pending' && !first) { first = structuredClone(record); throw Error('simulated crash after first pending write') }
    return realWrite.call(this, record)
  }
  try { submit(g, 1) } catch {}
  store.Witness.prototype.write = realWrite
  g.close()
  const mac = createHmac('sha256', key(p)).update(store.canonical(first)).digest('hex')
  witnessUtil.writeWitnessContent(p.witness, JSON.stringify({record: first, mac}))
  g = open(p)
  const out = {continuity: g.continuity().state, reason: g.continuity().reason}
  g.close(); return out
})

// Q3: an effect in state received keeps its business key, but reserveEffect's own
// check omits 'received', so the unique index raises an exception instead of CONFLICT.
await probe('Q3-business-key-reuse-after-received', () => {
  const p = place(); const g = open(p); prepare(g); g.addBudget({id: 'big', cap: 100000})
  submit(g, 1); submit(g, 2)
  reserve(g, 'run-1', 1, {budget: 'big'})
  const first = g.dispatch('eff-1', receiptReply())
  let second
  try { second = reserve(g, 'run-2', 2, {businessKey: 'bk-1', budget: 'big'}) } catch (error) { second = {threw: String(error.message)} }
  const heldControl = (() => {
    reserve(g, 'run-1', 3, {budget: 'big'}); g.dispatch('eff-3', () => ({acknowledged: false}))
    try { return reserve(g, 'run-2', 4, {businessKey: 'bk-3', budget: 'big'}) } catch (error) { return {threw: String(error.message)} }
  })()
  const out = {firstDispatch: first, reuseWhileReceived: second, reuseWhileHeldControl: heldControl,
    effects: g.counts().effects, continuityAfter: g.continuity().state}
  g.close(); return out
})

// Q4: two W04 policy gates on one owner. A revocation through one gate is overwritten
// by the other gate's stale checkpoint on its next call.
await probe('Q4-two-policy-gates-lose-revocation', () => {
  const p = place(); let g = open(p)
  const options = () => ({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  const a = g.createPolicyGate(options())
  const b = g.createPolicyGate(options())
  const ws = JSON.parse(a.checkpoint()).epochs[0][0]
  const revoked = a.revokeEpoch(ws)
  const stored1 = JSON.parse(new DatabaseSync(p.database, {readOnly: true}).prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get().checkpoint).epochs
  b.describeKey('anything')
  const stored2 = JSON.parse(new DatabaseSync(p.database, {readOnly: true}).prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get().checkpoint).epochs
  g.close()
  g = open(p)
  const restarted = JSON.parse(g.createPolicyGate(options()).checkpoint()).epochs
  g.close()
  return {revokedTo: revoked, storedAfterRevocation: stored1, storedAfterOtherGateCall: stored2, epochsAfterRestart: restarted}
})

// Q5: missing or damaged witness key.
await probe('Q5-missing-key-variants', () => {
  const out = {}
  // a: key file deleted between runs.
  { const p = place(); let g = open(p); prepare(g); submit(g); g.close()
    const oldKey = readFileSync(join(p.witness, 'authority-witness.key'), 'utf8')
    rmSync(join(p.witness, 'authority-witness.key'))
    g = open(p); out.keyDeleted = {continuity: g.continuity().state, reason: g.continuity().reason}; g.close()
    const newKey = readFileSync(join(p.witness, 'authority-witness.key'), 'utf8')
    out.keyDeleted.keyRegenerated = newKey !== oldKey
    writeFileSync(join(p.witness, 'authority-witness.key'), oldKey)
    g = open(p); out.keyDeleted.afterOriginalKeyRestored = {continuity: g.continuity().state, reason: g.continuity().reason}; g.close() }
  // b: key replaced with invalid content.
  { const p = place(); let g = open(p); prepare(g); submit(g); g.close()
    writeFileSync(join(p.witness, 'authority-witness.key'), 'not-hex')
    g = open(p); out.keyInvalid = {continuity: g.continuity().state, reason: g.continuity().reason, submitInQuarantine: submit(g, 2).ok}; g.close() }
  // c: key deleted while the owner runs.
  { const p = place(); const g = open(p); prepare(g); submit(g); reserve(g, 'run-1', 1)
    rmSync(join(p.witness, 'authority-witness.key'))
    const c = counter()
    let d; try { d = g.dispatch('eff-1', c.exec) } catch (error) { d = {threw: error.message} }
    out.keyDeletedAtRuntime = {dispatch: d, sends: c.sends.length, continuity: g.continuity().state, reason: g.continuity().reason}
    g.close() }
  // d: witness directory removed while the owner runs.
  { const p = place(); const g = open(p); prepare(g); submit(g); reserve(g, 'run-1', 1)
    let removed = true
    try { rmSync(p.witness, {recursive: true, force: true}) } catch (error) { removed = 'remove failed: ' + error.code }
    const c = counter()
    let d; try { d = g.dispatch('eff-1', c.exec) } catch (error) { d = {threw: error.message} }
    out.witnessDirectoryRemovedAtRuntime = {removed, dispatch: d, sends: c.sends.length, continuity: g.continuity().state, reason: g.continuity().reason}
    g.close() }
  // e: new database with an orphan key and no witness record.
  { const p = place(); mkdirSync(p.witness, {recursive: true}); writeFileSync(join(p.witness, 'authority-witness.key'), 'a'.repeat(64))
    const g = open(p); out.orphanKeyFreshDatabase = {continuity: g.continuity().state, reason: g.continuity().reason}; g.close() }
  return out
})

// Q6: a lost witness rename after power loss, simulated by putting back an earlier witness file.
await probe('Q6-lost-witness-write', () => {
  const p = place(); let g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
  const earlier = witnessUtil.snapshotWitness(p.witness)
  const c = counter(); g.dispatch('eff-1', c.exec); g.close()
  witnessUtil.restoreWitness(p.witness, earlier)
  g = open(p)
  const out = {continuity: g.continuity().state, reason: g.continuity().reason, redispatch: g.dispatch('eff-1', c.exec), sends: c.sends.length}
  g.close(); return out
})

// Q7: restoration from backups.
await probe('Q7-backup-restoration', () => {
  const out = {}
  // a: restoreSnapshot of a crafted same-workspace snapshot that resets a held effect to reserved.
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
    const c = counter(); g.dispatch('eff-1', c.exec)
    const snap = join(p.root, 'snap.sqlite'); g.backup(snap)
    const db = new DatabaseSync(snap); db.function('zebot_acc', (_a, _b, _c) => 1); db.exec("UPDATE effect SET state = 'reserved' WHERE id = 'eff-1'"); db.close()
    g.stopAdmission()
    const restored = g.restoreSnapshot(snap)
    const d1 = g.dispatch('eff-1', c.exec)
    g.close()
    g = open(p); const reopen = g.continuity(); const d2 = g.dispatch('eff-1', c.exec); g.close()
    witnessUtil.removeWitness(p.witness)
    g = open(p); const noWitness = g.continuity(); const d3 = g.dispatch('eff-1', c.exec); g.close()
    out.craftedSnapshot = {restored: {ok: restored.ok, retained: restored.retainedUncertainKeys?.map((k) => k.id)}, dispatchAfterRestore: d1,
      reopen: reopen.state, dispatchAfterReopen: d2, witnessRemovedThenReopen: noWitness.state, dispatchAfterWitnessRemoved: d3, sends: c.sends.length} }
  // b: old backup copied over the database with the witness record and key both deleted.
  { const p = place(); let g = open(p); prepare(g); submit(g, 1); g.backup(join(p.root, 'old.sqlite')); reserve(g, 'run-1', 1)
    const c = counter(); g.dispatch('eff-1', c.exec); g.close()
    for (const s of ['-wal', '-shm']) rmSync(p.database + s, {force: true})
    copyFileSync(join(p.root, 'old.sqlite'), p.database)
    rmSync(p.witness, {recursive: true, force: true}); mkdirSync(p.witness)
    g = open(p); out.oldBackupWitnessAndKeyDeleted = {continuity: g.continuity().state, reason: g.continuity().reason,
      grantUsable: g.grantUsable(fixture.grant.id)}; g.close() }
  // c: backup content after a W04 epoch revocation.
  { const p = place(); const g = open(p)
    const gate = g.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
    const original = JSON.parse(gate.checkpoint())
    const ws = original.epochs[0][0]
    gate.revokeEpoch(ws)
    const live = JSON.parse(gate.checkpoint())
    g.backup(join(p.root, 'b.sqlite')); g.close()
    const db = new DatabaseSync(join(p.root, 'b.sqlite'), {readOnly: true})
    const saved = JSON.parse(db.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get().checkpoint)
    const grantRows = db.prepare('SELECT count(*) AS n FROM grantRow').get().n
    const accRows = db.prepare('SELECT count(*) AS n FROM authorityAccumulator').get().n
    db.close()
    out.backupAfterEpochRevocation = {
      liveGrantStates: live.grants.grants.map((x) => x.state),
      backupGrantStates: saved.grants.grants.map((x) => x.state),
      backupEpochs: saved.epochs, liveEpochs: live.epochs, highWaterKept: saved.highWater === live.highWater,
      sessionsKept: JSON.stringify(saved.sessions) === JSON.stringify(live.sessions), grantRows, accumulatorRows: accRows,
    } }
  return out
})

// Q8: concurrent ownership variants while the first owner runs.
await probe('Q8-concurrent-ownership', () => {
  const p = place(); const g1 = open(p); prepare(g1); submit(g1, 1); reserve(g1, 'run-1', 1)
  const attempt = (fn) => { try { const g = fn(); const s = g.continuity().state; g.close(); return 'opened: ' + s } catch (error) { return 'refused: ' + error.message } }
  const out = {
    differentProfileSameDatabase: attempt(() => open(p, {profile: 'profile-other'})),
    upperCasePath: attempt(() => open(p, {database: p.database.toUpperCase(), witness: p.witness.toUpperCase()})),
  }
  const junction = join(p.root, 'junction')
  try {
    execFileSync('cmd', ['/c', 'mklink', '/J', junction, p.data], {stdio: 'ignore'})
    out.junctionPath = attempt(() => open(p, {database: join(junction, 'owner.sqlite')}))
  } catch (error) { out.junctionPath = 'junction unavailable: ' + error.message }
  const c = counter()
  out.firstOwnerDispatch = g1.dispatch('eff-1', c.exec)
  out.sends = c.sends.length
  g1.close()
  try { rmSync(junction, {recursive: false, force: true}) } catch {}
  return out
})

// Q9: replay the same request and the same effect 100 times with restarts every 10 replays.
await probe('Q9-replay-100-across-restarts', () => {
  const p = place(); let g = open(p); prepare(g)
  const first = submit(g, 1); reserve(g, 'run-1', 1)
  const runs = new Set([first.run]); const c = counter(); let duplicates = 0; let sentTrue = 0
  for (let i = 0; i < 100; i++) {
    if (i % 10 === 0) { g.close(); g = open(p) }
    const s = submit(g, 1); runs.add(s.run); if (s.duplicate) duplicates++
    const d = g.dispatch('eff-1', c.exec); if (d.sent) sentTrue++
  }
  const out = {distinctRuns: runs.size, duplicateReplies: duplicates, inbox: g.counts().inbox, sends: c.sends, dispatchReportedSent: sentTrue,
    finalState: g.effect('eff-1').state, continuity: g.continuity().state}
  g.close(); return out
})

// Q10: a database-only attacker without the witness key recomputes the accumulator
// with unkeyed SHA-256 row hashes (the previous scheme) after editing an effect.
await probe('Q10-unkeyed-accumulator-forgery', () => {
  const p = place(); let g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', () => ({acknowledged: false})); g.close()
  const db = new DatabaseSync(p.database)
  const MOD = 1n << 64n
  db.function('zebot_acc', {deterministic: false}, (name, op, json) => {
    const d = createHash('sha256').update(String(name) + '\0' + store.canonical(JSON.parse(String(json)))).digest()
    const limbs = [0, 1, 2, 3].map((i) => d.readBigUInt64BE(i * 8)); const sign = op === 'add' ? 1n : -1n
    const cur = db.prepare('SELECT * FROM authorityAccumulator WHERE name = ?').get(String(name))
    const next = [0, 1, 2, 3].map((i) => (((cur ? BigInt('0x' + cur[`acc${i}`]) : 0n) + sign * limbs[i] + MOD) % MOD).toString(16).padStart(16, '0'))
    db.prepare('INSERT INTO authorityAccumulator(name, acc0, acc1, acc2, acc3, rows) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET acc0 = excluded.acc0, acc1 = excluded.acc1, acc2 = excluded.acc2, acc3 = excluded.acc3, rows = excluded.rows')
      .run(String(name), next[0], next[1], next[2], next[3], (cur ? Number(cur.rows) : 0) + Number(sign))
    return 1
  })
  db.exec('DELETE FROM authorityAccumulator')
  db.exec("UPDATE effect SET state = 'reserved' WHERE id = 'eff-1'")
  db.close()
  g = open(p)
  const c = counter()
  const out = {continuity: g.continuity().state, reason: g.continuity().reason, redispatch: g.dispatch('eff-1', c.exec), sends: c.sends.length}
  g.close()
  const source = readFileSync(join(repo, 'apps/owner/store.ts'), 'utf8')
  out.sourceRegistersNonDeterministic = /function\('zebot_acc', \{deterministic: false\}/.test(source)
  out.sourceUsesHmac = /createHmac\('sha256', key\)\.update\(name/.test(source)
  return out
})

// Q11: received state handling (W05-R23).
await probe('Q11-received-state', () => {
  const p = place(); const g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
  const d = g.dispatch('eff-1', receiptReply())
  const out = {dispatch: d, outcome: g.effect('eff-1').outcome, stop: g.stop('run-1', 'stop'), uncertain: g.uncertainKeys(),
    replay: g.dispatch('eff-1', () => ({acknowledged: false})),
    reconcileMismatch: g.reconcile('eff-1', () => ({result: 'present', digest: '0'.repeat(64)})).outcome,
    reconcileMatch: g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash})).outcome,
    finalState: g.effect('eff-1').state}
  g.close(); return out
})

// Q12: clock moved far forward and back. Expected fail-closed: the high-water mark stays.
await probe('Q12-clock-far-forward-then-back', () => {
  const p = place(); let now = fixture.clock.wall
  let g = open(p, {clock: () => now}); prepare(g)
  const usableBefore = g.grantUsable(fixture.grant.id)
  now = fixture.clock.wall + 365 * 86_400_000
  const usableFuture = g.grantUsable(fixture.grant.id)
  now = fixture.clock.wall
  const usableBack = g.grantUsable(fixture.grant.id)
  g.close()
  g = open(p, {clock: () => fixture.clock.wall})
  const usableRestart = g.grantUsable(fixture.grant.id)
  g.close()
  return {usableBefore, usableFuture, usableBack, usableRestart}
})

// Q13: approver identity at approveCompensation is caller-asserted (residual of W05-R21).
await probe('Q13-approver-identity-asserted', () => {
  const p = place(); const g = open(p); prepare(g); submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', receiptReply()); g.reconcile('eff-1', () => ({result: 'present', digest: fixture.effect.actionHash}))
  const enrolled = g.enrollApprover('approver-1')
  const approved = g.approveCompensation({id: 'approval-x', effect: 'eff-1', approver: 'approver-1'})
  const wrong = g.approveCompensation({id: 'approval-y', effect: 'eff-1', approver: 'approver-1', credential: 'guess'})
  const empty = g.approveCompensation({id: 'approval-e', effect: 'eff-1', approver: 'approver-1', credential: ''})
  const right = g.approveCompensation({id: 'approval-z', effect: 'eff-1', approver: 'approver-1', credential: witnessUtil.APPROVER_CREDENTIALS['approver-1']})
  const out = {enrolled, approvedWithoutAnyApproverCredential: approved, approvedWithWrongCredential: wrong,
    approvedWithEmptyCredential: empty, approvedWithConfiguredCredential: right}
  g.close(); return out
})

// Q14: the order's compose verification command.
await probe('Q14-compose-check-command', () => {
  const run = (args) => { const r = spawnSync(process.execPath, args, {encoding: 'utf8', cwd: repo}); return {exit: r.status, stdout: r.stdout.trim(), stderr: r.stderr.trim()} }
  const source = readFileSync(join(repo, 'tools/intake/compose.ts'), 'utf8')
  return {
    check: run(['tools/intake/compose.ts', '--check']),
    nonsenseArgument: run(['tools/intake/compose.ts', '--definitely-not-a-flag']),
    composeReadsArgv: /process\.argv/.test(source),
    profilePinsGeneratedFile: /features\.generated/.test(readFileSync(join(repo, 'tools/intake/profile.json'), 'utf8')),
  }
})

console.log(JSON.stringify(results, null, 2))
