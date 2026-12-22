// Confirmation copy of probes-recheck/followup-recheck.mjs. Only change: F7 copies the witness
// WAL file with the witness database and key.
// Recheck copy of probes-final/followup-keyed.mjs. Changes, preserving intent:
// - F1 reads the witness phase from authority-witness.sqlite, F5 removes the SQLite witness,
//   F7 copies authority-witness.sqlite and the key.
// - open() configures approverCredentials. F2 approves with the configured credential,
//   F3 tries the unconfigured approver with that same credential.
// Final-review copy of probes-followup/followup.mjs. Changes, preserving intent:
// - F1 and F1-control supply accumulatorKey from authority-witness.key to new Store(),
//   so the database-only tamper keeps the accumulator self-consistent as before.
// - open() configures approvers ['approver-1'] so F2 can reach the compensation permit.
//   F3 still tries to enroll 'made-up-approver', which is not configured.
// Follow-up W05 reviewer probes. Run from the repository root.
import {mkdtempSync, mkdirSync, readFileSync, existsSync, copyFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const storeModule = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const reader = await import(pathToFileURL(join(repo, 'apps/owner/reader.ts')).href)
const witnessUtil = await import(new URL('./witness-util.mjs', import.meta.url).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const policyFixture = JSON.parse(readFileSync(join(repo, 'fixtures/W04.json'), 'utf8'))
const results = {}

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-follow-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function open(p, opts = {}) {
  return owner.openOwner({
    database: opts.database ?? p.database, witnessDirectory: opts.witness ?? p.witness,
    workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile,
    wallClock: () => opts.wall ?? fixture.clock.wall,
    approvers: ['approver-1'], approverCredentials: witnessUtil.APPROVER_CREDENTIALS,
  })
}
function witnessKey(p) {
  return Buffer.from(readFileSync(join(p.witness, 'authority-witness.key'), 'utf8').trim(), 'hex')
}
function prepare(g, grant = fixture.grant) { g.addGrant(grant); g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap}) }
function submit(g, n) {
  return g.submit({principal: fixture.principal, channel: fixture.channel, originalId: `orig-${n}`, commandId: `cmd-${n}`, content: 'x', run: `run-${n}`})
}
function reserve(g, run, i, extra = {}) {
  return g.reserveEffect({id: `eff-${i}`, run, step: `step-${i}`, rev: 1, businessKey: `bk-${i}`, executor: 'executor-1',
    actionHash: fixture.effect.actionHash, grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10, ...extra})
}
const receiptFor = () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}})
function settled(g, i, run) {
  reserve(g, run, i)
  g.dispatch(`eff-${i}`, receiptFor)
  return g.reconcile(`eff-${i}`, () => ({result: 'present', digest: fixture.effect.actionHash}))
}
async function probe(name, fn) {
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.message || error)} }
}
function child(p, operation, fault) {
  return spawnSync(process.execPath, ['apps/owner/main.ts', operation, '--database', p.database, '--witness', p.witness,
    '--workspace', fixture.workspace, '--owner-key', fixture.ownerKey, '--profile', fixture.profile,
    '--wall', String(fixture.clock.wall), '--fault', fault, '--fixture', 'fixtures/W05.json'], {encoding: 'utf8', cwd: repo})
}

// F1: forward recovery of a pending transition accepts arbitrary database content
// whose authoritySeq is previousSeq + 1 and whose accumulator and journal are self-consistent.
await probe('F1-forward-recovery-accepts-tampered-database', () => {
  const p = place(); let g = open(p); prepare(g)
  submit(g, 'x'); reserve(g, 'run-x', 1)
  const sends = []
  g.dispatch('eff-1', (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} })
  const heldBefore = g.effect('eff-1').state
  g.close()
  const crashed = child(p, 'submit', 'after-database-commit')
  const pending = witnessUtil.readWitness(p.witness).phase
  // Database-only tamper: Store registers the real accumulator function, so the accumulator stays self-consistent.
  const s = new storeModule.Store({database: p.database, accumulatorKey: witnessKey(p)})
  s.run("UPDATE effect SET state = 'reserved' WHERE id = 'eff-1'")
  s.close()
  g = open(p)
  const continuity = g.continuity()
  const stateAfter = g.effect('eff-1').state
  const d = g.dispatch('eff-1', (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} })
  g.close()
  return {heldBefore, childExit: crashed.status, witnessPhaseAfterCrash: pending, continuityAfterTamper: continuity.state,
    effectStateAfterTamper: stateAfter, secondDispatch: d, externalSends: sends}
})

// F1-control: the same tamper without a pending witness is detected.
await probe('F1-control-tamper-with-final-witness', () => {
  const p = place(); let g = open(p); prepare(g)
  submit(g, 'x'); reserve(g, 'run-x', 1)
  g.dispatch('eff-1', () => ({acknowledged: false}))
  g.close()
  const s = new storeModule.Store({database: p.database, accumulatorKey: witnessKey(p)})
  s.run("UPDATE effect SET state = 'reserved' WHERE id = 'eff-1'")
  s.close()
  g = open(p)
  const out = {continuity: g.continuity().state, reason: g.continuity().reason}
  g.close(); return out
})

// F2: the compensation permit is not bounded by the original grant expiry.
await probe('F2-compensation-permit-beyond-grant-expiry', () => {
  const p = place(); const now = fixture.clock.wall
  const g = open(p, {wall: now}); prepare(g, {...fixture.grant, expires: now + 500})
  submit(g, 'x'); settled(g, 1, 'run-x')
  g.enrollApprover('approver-1')
  g.approveCompensation({id: 'approval-1', effect: 'eff-1', approver: 'approver-1', credential: witnessUtil.APPROVER_CREDENTIALS['approver-1']})
  let permit
  const r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, (e) => { permit = e.permitUntil; return {acknowledged: false} })
  g.close()
  return {compensate: r, grantExpires: now + 500, permitUntil: permit, exceedsByMs: permit === undefined ? null : permit - (now + 500)}
})

// F3: the caller can enroll an arbitrary approver identity and approve with it.
await probe('F3-caller-minted-approver', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 'x'); settled(g, 1, 'run-x')
  const enrolled = g.enrollApprover('made-up-approver')
  const approved = g.approveCompensation({id: 'approval-1', effect: 'eff-1', approver: 'made-up-approver', credential: witnessUtil.APPROVER_CREDENTIALS['approver-1']})
  let sends = 0
  const r = g.compensate('eff-1', {approval: 'approval-1', compensationId: 'comp-1'}, () => { sends++; return {acknowledged: false} })
  g.close()
  return {enrolled, approved, compensate: r, sends}
})

// F4: backups strip grantRow but keep the W04 grant book inside policyCheckpoint,
// and strip grant bindings from reserved effects.
await probe('F4-backup-grant-content', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 'x'); const reserved = reserve(g, 'run-x', 1)
  g.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  const target = join(p.root, 'backup.sqlite')
  g.backup(target)
  g.close()
  const db = new DatabaseSync(target, {readOnly: true})
  const cp = db.prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get()
  const parsed = cp ? JSON.parse(cp.checkpoint) : null
  const out = {
    reserveResult: reserved,
    grantRowsInBackup: db.prepare('SELECT count(*) AS n FROM grantRow').get().n,
    effectsInBackup: db.prepare('SELECT id, state, grantRef FROM effect').all().map((r) => ({...r})),
    scheduleGrantRefs: db.prepare('SELECT grantRef FROM schedule').all().map((r) => r.grantRef),
    w04RevokedInBackup: parsed ? (parsed.grants.revoked ?? null) : null,
    w04CheckpointKeys: parsed ? Object.keys(parsed) : [],
    w04GrantsKeys: parsed ? Object.keys(parsed.grants) : [],
    policyCheckpointPresent: Boolean(cp),
    w04GrantsInBackup: parsed ? parsed.grants.grants.length : 0,
    w04GrantIdsInBackup: parsed ? parsed.grants.grants.map((x) => x.id) : [],
  }
  db.close(); return out
})

// F5: W04 revocations made while reconciliation is required are not persisted.
await probe('F5-policy-revocation-in-quarantine', () => {
  const p = place(); let g = open(p)
  const pg = g.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  const workspaces = JSON.parse(pg.checkpoint()).epochs.map(([w]) => w)
  g.close()
  witnessUtil.removeWitness(p.witness)
  g = open(p)
  const pg2 = g.createPolicyGate({fixture: structuredClone(policyFixture), clock: {wall: new Date(fixture.clock.wall).toISOString(), monotonicMs: 1000}})
  const before = JSON.parse(pg2.checkpoint()).epochs
  const revoked = pg2.revokeEpoch(workspaces[0])
  const stored = new DatabaseSync(p.database, {readOnly: true}).prepare("SELECT checkpoint FROM policyCheckpoint WHERE id = 'w04'").get()
  const out = {continuity: g.continuity().state, revokedTo: revoked, epochsBefore: before,
    persistedEpochs: stored ? JSON.parse(stored.checkpoint).epochs : null}
  g.close(); return out
})

// F6: sent effects with a recorded receipt stay 'sent' and count toward the bound of 16.
await probe('F6-received-effects-fill-outstanding-bound', () => {
  const p = place(); const g = open(p); prepare(g); g.addBudget({id: 'big', cap: 1000000})
  submit(g, 'x')
  for (let i = 0; i < 17; i++) reserve(g, 'run-x', i, {budget: 'big'})
  const outcomes = []
  for (let i = 0; i < 17; i++) outcomes.push(g.dispatch(`eff-${i}`, receiptFor).outcome)
  const out = {last3: outcomes.slice(14), state0: g.effect('eff-0').state}
  g.close(); return out
})

// F7: R01 variants.
await probe('F7-second-owner-variants', () => {
  const p = place(); const g1 = open(p); prepare(g1); submit(g1, 'x'); reserve(g1, 'run-x', 1)
  const copyDir = join(p.root, 'copy'); mkdirSync(copyDir); const copyDb = join(copyDir, 'owner.sqlite')
  g1.backup(copyDb)
  const witnessCopy = join(p.root, 'protected-copy')
  mkdirSync(witnessCopy)
  for (const f of witnessUtil.witnessFiles(p.witness).filter((f) => !f.endsWith('-shm'))) copyFileSync(join(p.witness, f), join(witnessCopy, f))
  let sharedWitness; try { const g = open(p, {database: copyDb}); sharedWitness = g.continuity().state; g.close() } catch (e) { sharedWitness = 'refused: ' + e.message }
  let copiedWitness; try { const g = open(p, {database: copyDb, witness: witnessCopy}); copiedWitness = g.continuity(); g.close() } catch (e) { copiedWitness = 'refused: ' + e.message }
  g1.close()
  const g3 = open(p); const original = g3.continuity().state; g3.close()
  return {sharedWitnessWhileFirstRuns: sharedWitness, copiedWitnessDirectory: copiedWitness, originalAfter: original}
})

// F8: startup cost grows with history (full accumulator recompute and journal verification).
await probe('F8-reopen-time', () => {
  const p = place(); let g = open(p)
  for (let i = 0; i < 1500; i++) { submit(g, `s${i}`); g.stop(`run-s${i}`, 'drain') }
  g.close()
  const t = performance.now(); g = open(p); const ms = performance.now() - t
  const events = g.counts().events; g.close()
  return {runs: 1500, events, reopenMs: +ms.toFixed(1)}
})

console.log(JSON.stringify(results, null, 2))
