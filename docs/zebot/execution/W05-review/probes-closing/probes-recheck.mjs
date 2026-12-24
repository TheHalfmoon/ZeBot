// Recheck copy of probes-final/probes-keyed.mjs. Only change: P9 reads and forges the
// witness record in authority-witness.sqlite (witness-util.mjs) instead of authority-witness.json.
// Final-review copy of probes/probes.mjs. Changes, preserving each probe's intent:
// - P9 supplies accumulatorKey (read from authority-witness.key) to new Store().
// - P7 and P17 register zebot_acc before editing the database directly. P7 uses a
//   no-op (an attacker without the witness key); P7-keyed uses the real keyed
//   accumulator (an attacker holding the adjacent key, W05-R12 territory).
// Independent W05 reviewer probes. Run from the repository root so relative
// fixture paths resolve; all databases live under the OS temp directory.
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, cpSync, rmSync, copyFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const witnessUtil = await import(new URL('./witness-util.mjs', import.meta.url).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const results = {}

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-probe-'))
  mkdirSync(join(root, 'data'))
  mkdirSync(join(root, 'protected'))
  return {root, data: join(root, 'data'), witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
function open(p, opts = {}) {
  let wall = opts.wall ?? fixture.clock.wall
  const gate = owner.openOwner({
    database: opts.database ?? p.database, witnessDirectory: opts.witness ?? p.witness,
    workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile,
    wallClock: () => (opts.clock ? opts.clock() : wall),
  })
  return gate
}
function prepare(g, grant = fixture.grant) {
  g.addGrant(grant)
  g.addBudget({id: fixture.budget.id, cap: fixture.budget.cap})
}
function submit(g, n = 1) {
  return g.submit({principal: fixture.principal, channel: fixture.channel, originalId: `orig-${n}`, commandId: `cmd-${n}`, content: 'x', run: `run-${n}`})
}
function reserve(g, run, i, extra = {}) {
  return g.reserveEffect({id: `eff-${i}`, run, step: `step-${i}`, rev: 1, businessKey: `bk-${i}`, executor: 'executor-1',
    actionHash: 'c'.repeat(64), grantRef: fixture.grant.id, budget: fixture.budget.id, amount: 10, ...extra})
}
function counter() {
  const sends = []
  return {sends, exec: (e) => { sends.push(`${e.id}:${e.attempt}`); return {acknowledged: false} }}
}
async function probe(name, fn) {
  try { results[name] = await fn() } catch (error) { results[name] = {threw: String(error && error.message || error)} }
}

// P1: stopping run A cancels an unrelated run B's reserved effect at dispatch.
await probe('P1-global-stop-generation', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); submit(g, 2)
  reserve(g, 'run-1', 1); reserve(g, 'run-2', 2)
  g.stop('run-1', 'stop A')
  const c = counter()
  const d = g.dispatch('eff-2', c.exec)
  const budget = new DatabaseSync(p.database, {readOnly: true}).prepare('SELECT held FROM budget').get()
  const out = {runB: g.run('run-2').state, dispatchB: d, effectB: g.effect('eff-2').state, sends: c.sends.length, budgetHeldAfter: budget.held}
  g.close(); return out
})

// P2: executor permit is not bounded by grant expiry.
await probe('P2-permit-beyond-grant-expiry', () => {
  const p = place()
  const now = fixture.clock.wall
  const g = open(p, {wall: now}); prepare(g, {...fixture.grant, expires: now + 500})
  submit(g, 1); reserve(g, 'run-1', 1)
  let permit
  g.dispatch('eff-1', (e) => { permit = e.permitUntil; return {acknowledged: false} })
  const out = {grantExpires: now + 500, permitUntil: permit, permitExceedsGrantByMs: permit - (now + 500)}
  g.close(); return out
})

// P3: compensation dispatches after session revocation, grant revocation and stopped admission.
await probe('P3-compensation-after-revocation', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', () => ({acknowledged: true, receipt: {source: 'executor-1', receiptRef: 'r1', digest: 'e'.repeat(64), disposition: 'received'}}))
  g.reconcile('eff-1', () => ({result: 'present', digest: 'd'.repeat(64)}))
  g.revokeSession(fixture.principal)
  g.revokeGrant(fixture.grant.id)
  g.stop('run-1', 'stop')
  g.stopAdmission()
  const c = counter()
  const r = g.compensate('eff-1', {approval: 'anything', compensationId: 'comp-1'}, c.exec)
  const out = {sessionRevoked: g.sessionRevoked(fixture.principal), grantRevoked: g.grant(fixture.grant.id).revoked,
    runState: g.run('run-1').state, compensate: r, compensationSends: c.sends.length}
  g.close(); return out
})

// P4: the denied profile is caller-declared; omitting it authorizes.
await probe('P4-caller-declared-profile-and-approval', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', () => ({acknowledged: false}))
  g.reconcile('eff-1', () => ({result: 'present', digest: 'd'.repeat(64)}))
  const c = counter()
  const r = g.compensate('eff-1', {approval: fixture.principal, compensationId: 'comp-1'}, c.exec)
  const out = {approvalWasRequestingPrincipal: true, compensate: r, sends: c.sends.length}
  g.close(); return out
})

// P5: reconcile settles with an observed digest that does not match the expected hash.
await probe('P5-verification-ignores-expected-hash', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  g.dispatch('eff-1', () => ({acknowledged: false}))
  const r = g.reconcile('eff-1', () => ({result: 'present', digest: '0'.repeat(64)}))
  const row = new DatabaseSync(p.database, {readOnly: true}).prepare('SELECT expectedHash, observedHash, state FROM verification').get()
  const out = {reconcile: r, effect: g.effect('eff-1').state, verification: {...row}}
  g.close(); return out
})

// P6: a second owner opened on a copy of the database with the same witness directory
// is accepted while the first owner is live, and both send the same effect.
await probe('P6-concurrent-owner-from-copy', () => {
  const p = place(); const g1 = open(p); prepare(g1)
  submit(g1, 1); reserve(g1, 'run-1', 1)
  const copyDir = join(p.root, 'copy'); mkdirSync(copyDir)
  const copyDb = join(copyDir, 'owner.sqlite')
  g1.backup(copyDb)
  const g2 = open(p, {database: copyDb})
  const c = counter()
  const d2 = g2.dispatch('eff-1', c.exec)
  const d1 = g1.dispatch('eff-1', c.exec)
  const out = {owner2Continuity: g2.continuity().state, owner1ContinuityInMemory: g1.continuity().state,
    dispatchOwner2: d2, dispatchOwner1: d1, externalSends: c.sends}
  g1.close(); g2.close()
  const g3 = open(p); out.reopenOriginal = g3.continuity(); g3.close()
  return out
})

// P7: tampering with a middle journal event is not detected on open.
await probe('P7-journal-middle-tamper', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); submit(g, 2); submit(g, 3)
  g.close()
  const db = new DatabaseSync(p.database)
  db.function('zebot_acc', (_n, _o, _j) => 1)
  db.exec("DROP TRIGGER event_no_update; UPDATE event SET kind = 'Forged' WHERE seq = 1; CREATE TRIGGER event_no_update BEFORE UPDATE ON event BEGIN SELECT RAISE(ABORT, 'event journal is append-only'); END;")
  db.close()
  const g2 = open(p)
  const out = {continuity: g2.continuity().state, reason: g2.continuity().reason, dispatchAllowed: g2.continuity().dispatchAllowed, verifyJournal: g2.verifyJournal(),
    submitAfterTamper: submit(g2, 4).ok}
  g2.close(); return out
})

// P7-keyed: same tamper with the real keyed accumulator, so only the hash chain can catch it.
await probe('P7-keyed-journal-middle-tamper', async () => {
  const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); submit(g, 2); submit(g, 3)
  g.close()
  const key = Buffer.from(readFileSync(join(p.witness, 'authority-witness.key'), 'utf8').trim(), 'hex')
  const s = new store.Store({database: p.database, accumulatorKey: key})
  s.db.exec("DROP TRIGGER event_no_update; UPDATE event SET kind = 'Forged' WHERE seq = 1; CREATE TRIGGER event_no_update BEFORE UPDATE ON event BEGIN SELECT RAISE(ABORT, 'event journal is append-only'); END;")
  const accumulatorConsistent = s.accumulatorMatches()
  s.close()
  const g2 = open(p)
  const out = {accumulatorConsistent, continuity: g2.continuity().state, reason: g2.continuity().reason, verifyJournal: g2.verifyJournal()}
  g2.close(); return out
})

// P8: whole restore of database and witness directory (documented W46 limitation).
await probe('P8-restore-db-and-witness-together', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  g.close()
  const saved = join(p.root, 'saved'); mkdirSync(saved)
  copyFileSync(p.database, join(saved, 'owner.sqlite'))
  for (const s of ['-wal', '-shm']) if (existsSync(p.database + s)) copyFileSync(p.database + s, join(saved, 'owner.sqlite' + s))
  cpSync(p.witness, join(saved, 'protected'), {recursive: true})
  const c = counter()
  let g2 = open(p); g2.dispatch('eff-1', c.exec); g2.close()
  rmSync(p.database + '-wal', {force: true}); rmSync(p.database + '-shm', {force: true})
  copyFileSync(join(saved, 'owner.sqlite'), p.database)
  for (const s of ['-wal', '-shm']) if (existsSync(join(saved, 'owner.sqlite' + s))) copyFileSync(join(saved, 'owner.sqlite' + s), p.database + s)
  rmSync(p.witness, {recursive: true, force: true}); cpSync(join(saved, 'protected'), p.witness, {recursive: true})
  const g3 = open(p)
  const out = {continuity: g3.continuity().state, effectState: g3.effect('eff-1').state}
  g3.dispatch('eff-1', c.exec)
  out.externalSends = c.sends
  g3.close(); return out
})

// P9: forged witness using the key stored beside it.
await probe('P9-forge-witness-with-adjacent-key', async () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  const c = counter(); g.dispatch('eff-1', c.exec)
  g.backup(join(p.root, 'old.sqlite'))
  g.close()
  // Reopen to learn the digest an old snapshot would produce; then forge.
  const {createHmac} = await import('node:crypto')
  const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
  copyFileSync(join(p.root, 'old.sqlite'), p.database)
  rmSync(p.database + '-wal', {force: true}); rmSync(p.database + '-shm', {force: true})
  const key = Buffer.from(readFileSync(join(p.witness, 'authority-witness.key'), 'utf8').trim(), 'hex')
  const s = new store.Store({database: p.database, accumulatorKey: key})
  const ws = s.get('SELECT * FROM workspace')
  const digest = s.authorityDigest(); s.close()
  const cur = witnessUtil.readWitness(p.witness)
  const record = {...cur, phase: 'final', authoritySeq: Number(ws.authoritySeq), dbSeq: Number(ws.seq), digest, highestTime: Number(ws.highWaterTime)}
  witnessUtil.writeWitnessContent(p.witness, JSON.stringify({record, mac: createHmac('sha256', key).update(store.canonical(record)).digest('hex')}))
  const g2 = open(p)
  const out = {continuity: g2.continuity().state, effectState: g2.effect('eff-1').state}
  g2.close(); return out
})

// P10: receipts are accepted for never-dispatched effects and arbitrary attempts; dispatch
// reports "received" when the executor receipt is rejected.
await probe('P10-receipt-validation', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1); reserve(g, 'run-1', 2)
  const early = g.recordReceipt({effect: 'eff-1', attempt: 9, source: 'anyone', receiptRef: 'x', digest: 'not-a-digest', disposition: 'ok'})
  const d = g.dispatch('eff-2', () => ({acknowledged: true, receipt: {source: 'bad source!', receiptRef: 'r', digest: 'e'.repeat(64), disposition: 'received'}}))
  const out = {receiptForReservedEffectAttempt9: early, effect1State: g.effect('eff-1').state,
    dispatchWithInvalidReceipt: d, storedReceiptsEff2: g.lookupReceipt('eff-2').found, effect2State: g.effect('eff-2').state}
  g.close(); return out
})

// P11: 16 unresolved holds block all further dispatch in the workspace.
await probe('P11-outstanding-bound', () => {
  const p = place(); const g = open(p); prepare(g); g.addBudget({id: 'big', cap: 1000000})
  submit(g, 1)
  for (let i = 0; i < 17; i++) reserve(g, 'run-1', i, {budget: 'big'})
  const c = counter()
  const outcomes = []
  for (let i = 0; i < 17; i++) outcomes.push(g.dispatch(`eff-${i}`, c.exec).outcome)
  const out = {outcomes17: outcomes.slice(14), sends: c.sends.length}
  g.close(); return out
})

// P12: revocation and dispatch-time cancellation leave budget reservations held.
await probe('P12-budget-leak', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  g.revokeGrant(fixture.grant.id)
  const db = new DatabaseSync(p.database, {readOnly: true})
  const out = {effect: g.effect('eff-1').state, budget: {...db.prepare('SELECT held, spent, cap FROM budget').get()},
    reservation: {...db.prepare('SELECT status FROM reservation').get()}}
  db.close(); g.close(); return out
})

// P13: occurrence owner key is whatever was armed, not the workspace owner key.
await probe('P13-occurrence-owner-key', () => {
  const p = place(); const g = open(p, {wall: fixture.schedule.dueAt})
  g.armOccurrence({...fixture.schedule, ownerKey: 'some-other-key'})
  const r = g.runOccurrence(fixture.schedule.schedule, fixture.schedule.slot, {epoch: 7, ownerKey: 'some-other-key'})
  const out = {workspaceOwnerKey: fixture.ownerKey, ranWithForeignKey: r}
  g.close(); return out
})

// P14: there is no API to leave reconciliation-required.
await probe('P14-quarantine-exit', () => {
  const p = place(); const g = open(p); const keys = Object.keys(g).filter((k) => /reconcil|continu|resume|forward|clear|unquar/i.test(k)); g.close()
  return {apiKeys: keys}
})

// P15: settle at reconcile time for a cancelled, never-sent effect.
await probe('P15-settle-cancelled-never-sent', () => {
  const p = place(); const g = open(p); prepare(g)
  submit(g, 1); reserve(g, 'run-1', 1)
  g.stop('run-1', 'stop')
  const r = g.reconcile('eff-1', () => ({result: 'present', digest: 'd'.repeat(64)}))
  const out = {reconcile: r, state: g.effect('eff-1').state, attempt: g.effect('eff-1').attempt}
  g.close(); return out
})

// P16: dispatch / backup with destination equal to the live database.
await probe('P16-backup-onto-live-db', () => {
  const p = place(); const g = open(p); prepare(g); submit(g, 1)
  let res
  try { res = g.backup(p.database) } catch (e) { res = {threw: e.message} }
  let after
  try { after = g.counts() } catch (e) { after = {threw: e.message} }
  try { g.close() } catch {}
  return {backup: res, countsAfter: after}
})

// P17: restoring a snapshot from another workspace.
await probe('P17-restore-foreign-snapshot', () => {
  const a = place(); const ga = open(a); ga.backup(join(a.root, 'a.sqlite')); ga.close()
  const foreign = join(a.root, 'foreign.sqlite')
  const db = new DatabaseSync(join(a.root, 'a.sqlite')); db.function('zebot_acc', (_n, _o, _j) => 1); db.exec("UPDATE workspace SET id = 'ws-other'"); db.close()
  copyFileSync(join(a.root, 'a.sqlite'), foreign)
  const b = place(); const gb = open(b); gb.stopAdmission()
  let r; try { r = gb.restoreSnapshot(foreign) } catch (e) { r = {threw: e.message} }
  let after; try { after = gb.continuity() } catch (e) { after = {threw: e.message} }
  let sub; try { sub = submit(gb, 9) } catch (e) { sub = {threw: e.message} }
  try { gb.close() } catch {}
  return {restore: r, continuity: after, submitAfter: sub}
})

console.log(JSON.stringify(results, null, 2))
