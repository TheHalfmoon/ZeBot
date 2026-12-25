// Cross-platform (Linux CI + Windows) V4 Vertical Runtime Integration Tests.
// Exercises actual SQLite persistence, restart recovery, PDF extraction,
// real loopback OAuth2+PKCE handoff + pending task resume + revocation,
// NL Agent Studio draft -> activation, Group Chat recipient boundaries,
// Deep Research citation verification & selective scope edit, Autopilot
// execution & host-asleep deferral, Device Center, Zain Build, and Wallet Sandbox.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync, writeFileSync, existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4Runtime} from '../apps/shell/v4-runtime.mjs'
import {openChat} from '../apps/shell/chat.mjs'
import {createSimpleTestPdf, extractPdfText} from '../packages/report/pdf-reader.mjs'
import {documents} from '../packages/report/documents.mjs'

function makeRoot() {
  return mkdtempSync(join(tmpdir(), 'xbot-v4-rt-'))
}

test('Journey 2, 4, 7, 8, 10, 12, 14, 15: unified V4 runtime persists and recovers cleanly across restart', async (t) => {
  const root = makeRoot()
  const store = openChat(root)
  let rt = openV4Runtime({root, chatStore: store})
  t.after(() => {
    try { rt.close() } catch { /* ignore */ }
    try { store.close() } catch { /* ignore */ }
    rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100})
  })

  // Mode persistence (Finding 2)
  const modeRes = rt.run({op: 'v4', action: 'mode.set', mode: 'Council'})
  assert.equal(modeRes.mode, 'Council')

  // Journey 2: NL Agent Studio inactive draft -> edit -> activate into real openChat(root) bot
  const draftRes = rt.run({op: 'v4', action: 'agent.draft', goal: 'Create a bilingual procurement reviewer that never spends money'})
  assert.equal(draftRes.draft.enabled, false)
  assert.equal(draftRes.draft.status, 'draft')
  const actRes = rt.run({
    op: 'v4',
    action: 'agent.activate',
    id: draftRes.draft.id,
    name: 'Atlas Reviewer',
    instructions: 'Always verify unit totals and reply concisely.',
    provider: 'ollama-local',
    model: 'qwen2.5-coder:1.5b',
  })
  assert.ok(actRes.botId)
  assert.ok(store.run().bots.some((b) => b.name === 'Atlas Reviewer' && b.model === 'qwen2.5-coder:1.5b'))

  // Journey 4: Persistent group room with pause & replace
  const roomRes = rt.run({
    op: 'v4',
    action: 'room.create',
    title: 'Architecture Board',
    seats: [
      {botId: 'bot-a', name: 'Alpha', provider: 'ollama-local', model: ''},
      {botId: 'bot-b', name: 'Beta', provider: 'ollama-local', model: ''},
    ],
  })
  const paused = rt.run({op: 'v4', action: 'room.pauseSeat', roomId: roomRes.room.roomId, botId: 'bot-b', paused: true})
  assert.equal(paused.room.seats.find((s) => s.botId === 'bot-b').paused, true)
  const replaced = rt.run({
    op: 'v4',
    action: 'room.replaceSeat',
    roomId: roomRes.room.roomId,
    oldBotId: 'bot-b',
    newSeat: {botId: 'bot-c', name: 'Gamma', provider: 'ollama-local', model: ''},
  })
  assert.ok(replaced.room.seats.some((s) => s.name === 'Gamma'))

  // Journey 7: Deep Research source capture, cited report, selective scope edit
  const s1 = rt.run({op: 'v4', action: 'research.addSource', sourceId: 'src-alpha', title: 'Local Architecture Spec', urlOrPath: 'https://example.test/arch', excerpt: 'XBot runs a single authoritative W05 workspace owner with SQLite persistence.'})
  const s2 = rt.run({op: 'v4', action: 'research.addSource', sourceId: 'src-beta', title: 'Legacy Cloud Notes', urlOrPath: 'https://example.test/legacy', excerpt: 'Legacy cloud routing is deferred under NB12.'})
  const rep = await rt.runAsync({op: 'v4', action: 'research.generate', question: 'How does XBot store state?', scopeText: 'Architecture and cloud notes'})
  assert.equal(rep.report.claims.length, 2)
  assert.equal(rep.report.citationsResolved, true)
  const edited = rt.run({op: 'v4', action: 'research.editScope', reportId: rep.report.reportId, scopeText: 'Architecture only', excludeSourceIds: ['src-beta']})
  assert.equal(edited.invalidated.length, 1)
  assert.equal(edited.preserved.length, 1)

  // Journey 8: Autopilot disabled by default -> explicit enable -> executes -> host-asleep delay
  const sched = rt.run({op: 'v4', action: 'autopilot.create', title: 'Local Status', prompt: 'Check status', targetDeviceId: 'local-host', intervalMs: 5000})
  assert.equal(sched.schedule.enabled, false)
  const armed = rt.run({op: 'v4', action: 'autopilot.enable', scheduleId: sched.schedule.scheduleId, enabled: true, runImmediately: true})
  assert.equal(armed.executed.length, 1)
  assert.equal(armed.executed[0].status, 'completed')
  // Duplicate prevention in same time bucket
  const dup = rt.run({op: 'v4', action: 'autopilot.tick'})
  assert.equal(dup.executed.length, 0)
  // Unavailable designated device visibly delays
  rt.run({op: 'v4', action: 'devices.setAwake', deviceId: 'sim-tablet-01', awake: false})
  const sleepSched = rt.run({op: 'v4', action: 'autopilot.create', title: 'Tablet Sync', prompt: 'Ping tablet', targetDeviceId: 'sim-tablet-01', intervalMs: 5000})
  const sleepRun = rt.run({op: 'v4', action: 'autopilot.enable', scheduleId: sleepSched.schedule.scheduleId, enabled: true, runImmediately: true})
  assert.equal(sleepRun.executed[0].status, 'delayed_host_asleep')

  // Journey 10: Memory create, correct, secret rejection, private-scope enforcement, erase + tombstone
  assert.throws(() => rt.run({op: 'v4', action: 'privacy.addFact', scope: 'agent_private_notes', audience: 'shared', content: 'Must reject shared private notes'}))
  assert.throws(() => rt.run({op: 'v4', action: 'privacy.addFact', scope: 'shared_team_facts', audience: 'shared', content: 'API key sk-1234567890abcdef1234567890abcdef'}))
  const fact = rt.run({op: 'v4', action: 'privacy.addFact', scope: 'agent_private_notes', audience: actRes.botId, content: 'Codename Falcon-9'})
  const corrected = rt.run({op: 'v4', action: 'privacy.correctFact', factId: fact.fact.factId, content: 'Codename Falcon-12'})
  assert.equal(corrected.version, 2)
  const tempFact = rt.run({op: 'v4', action: 'privacy.addFact', scope: 'shared_team_facts', audience: 'shared', content: 'Temporary note to erase'})
  const erased = rt.run({op: 'v4', action: 'privacy.eraseFact', factId: tempFact.fact.factId})
  assert.equal(erased.erased, true)
  assert.ok(erased.tombstoneGeneration >= 2)
  assert.ok(!erased.state.privacyFacts.some((f) => f.factId === tempFact.fact.factId))

  // Boundary-safe @mention matching in Group Chat (@Alice must NOT wake seat Al)
  const boundaryRoom = rt.run({
    op: 'v4',
    action: 'room.create',
    title: 'Mention Boundary Room',
    seats: [
      {botId: 'b-al', name: 'Al', provider: 'ollama-local', model: ''},
      {botId: 'b-alice', name: 'Alice', provider: 'ollama-local', model: ''},
    ],
  })
  const bSend = await rt.runAsync({
    op: 'v4',
    action: 'room.send',
    roomId: boundaryRoom.room.roomId,
    text: '@Alice private briefing only',
    visibility: 'private-side',
  })
  assert.deepEqual(bSend.wokenIds, ['b-alice'])

  // Journey 12: Device Center consent required -> local host diagnostic receipt
  assert.throws(() => rt.run({op: 'v4', action: 'devices.assign', deviceId: 'local-host', capability: 'local_diagnostics', taskLabel: 'Denied without consent'}))
  rt.run({op: 'v4', action: 'devices.consent', deviceId: 'local-host', consented: true})
  const devRun = rt.run({op: 'v4', action: 'devices.assign', deviceId: 'local-host', capability: 'local_diagnostics', taskLabel: 'Read local diagnostics'})
  assert.equal(devRun.task.status, 'completed')
  assert.equal(devRun.task.receipt.simulated, false)

  // Journey 14: Zain Build scoped handoff & out-of-scope quarantine
  const buildInert = rt.run({op: 'v4', action: 'build.handoff', requestText: 'Fix parser', allowedPaths: ['src/a.ts']})
  assert.equal(buildInert.result.negotiation.ok, true)
  const buildQuarantine = rt.run({op: 'v4', action: 'build.handoff', requestText: 'Fix parser', allowedPaths: ['src/a.ts'], simulateInstalled: true, returnedFiles: ['src/a.ts', 'etc/secret.txt']})
  assert.equal(buildQuarantine.result.verification.quarantined, true)
  assert.deepEqual(buildQuarantine.result.verification.outOfScopeFiles, ['etc/secret.txt'])

  // Journey 15: Wallet Sandbox preview -> equal-total swap rejected -> legitimate confirm -> refund
  const wPrev = rt.run({op: 'v4', action: 'wallet.preview', merchantRef: 'sandbox-books', items: [{itemId: 'book-1', quantity: 1, unitPriceMinor: 4500}]})
  assert.equal(wPrev.ok, true)
  const swapped = rt.run({
    op: 'v4',
    action: 'wallet.confirm',
    previewId: wPrev.preview.previewId,
    previewDigest: wPrev.preview.previewDigest,
    currentBasket: {...wPrev.basket, items: [{itemId: 'DIFFERENT-ITEM', quantity: 1, unitPriceMinor: 4500}]},
    triggerSource: 'interactive_user',
  })
  assert.equal(swapped.ok, false)
  assert.equal(swapped.reason, 'basket_digest_mismatch')
  const confirmed = rt.run({
    op: 'v4',
    action: 'wallet.confirm',
    previewId: wPrev.preview.previewId,
    previewDigest: wPrev.preview.previewDigest,
    currentBasket: wPrev.basket,
    triggerSource: 'interactive_user',
  })
  assert.equal(confirmed.ok, true)
  assert.ok(confirmed.receiptId)
  const refunded = rt.run({op: 'v4', action: 'wallet.void', txnId: wPrev.txnId})
  assert.equal(refunded.ok, true)

  // Also settle 880.00 SAR (two 440.00 SAR baskets) and create a pending 50.00 SAR preview BEFORE restart
  // to verify daily cap (1000.00 SAR = 100000 minor) hydration and preview confirmation survive full restart.
  for (let i = 0; i < 2; i++) {
    const wCap = rt.run({op: 'v4', action: 'wallet.preview', merchantRef: 'sandbox-books', items: [{itemId: `cap-${i}`, quantity: 2, unitPriceMinor: 22000}]})
    assert.equal(wCap.ok, true)
    const wCapDone = rt.run({op: 'v4', action: 'wallet.confirm', previewId: wCap.preview.previewId, previewDigest: wCap.preview.previewDigest, currentBasket: wCap.basket, triggerSource: 'interactive_user'})
    assert.equal(wCapDone.ok, true)
  }
  const wPending = rt.run({op: 'v4', action: 'wallet.preview', merchantRef: 'sandbox-books', items: [{itemId: 'post-restart-ok', quantity: 1, unitPriceMinor: 5000}]})
  assert.equal(wPending.ok, true)

  // Restart full runtime and verify SQLite persistence
  rt.close()
  rt = openV4Runtime({root, chatStore: store})
  const restored = rt.run({op: 'v4', action: 'state'})
  assert.equal(restored.mode, 'Council')
  assert.ok(restored.roleDrafts.some((d) => d.name === 'Atlas Reviewer' && d.status === 'active'))
  assert.ok(restored.rooms.some((r) => r.title === 'Architecture Board'))
  assert.ok(restored.researchReports.length >= 1)
  assert.ok(restored.schedules.length >= 2)
  assert.ok(restored.privacyFacts.some((f) => f.content === 'Codename Falcon-12'))
  assert.ok(restored.walletTxns.some((w) => w.status === 'refunded_reconciled'))

  // Post-restart: hydrated pending preview confirms cleanly (930.00 SAR spent), and exceeding 1000.00 SAR daily cap is blocked!
  const postConfirm = rt.run({op: 'v4', action: 'wallet.confirm', previewId: wPending.preview.previewId, previewDigest: wPending.preview.previewDigest, currentBasket: wPending.basket, triggerSource: 'interactive_user'})
  assert.equal(postConfirm.ok, true)
  const overCap = rt.run({op: 'v4', action: 'wallet.preview', merchantRef: 'sandbox-books', items: [{itemId: 'too-big', quantity: 1, unitPriceMinor: 10000}]})
  assert.equal(overCap.ok, false)
  assert.equal(overCap.reason, 'cap_exceeded')
})

test('Journey 5: Conversational OAuth2+PKCE loopback handoff auto-resumes pending read and enforces revocation', async (t) => {
  const root = makeRoot()
  let rt = openV4Runtime({root})
  t.after(() => {
    try { rt.close() } catch { /* ignore */ }
    rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100})
  })

  const begin = await rt.runAsync({
    op: 'v4',
    action: 'connect.begin',
    utterance: 'Connect my LinkedIn account and list upcoming items',
    pendingTask: 'List upcoming items',
    useTestProvider: true,
  })
  assert.equal(begin.serviceId, 'linkedin')
  assert.ok(begin.authorizeUrl.startsWith('http://127.0.0.1:'))

  // Simulate user visiting official authorize page and submitting POST /approve with CSRF token
  const authPage = await (await fetch(begin.authorizeUrl)).text()
  const codeMatch = /name="code"\s+value="([^"]+)"/.exec(authPage)
  const stateMatch = /name="state"\s+value="([^"]+)"/.exec(authPage)
  const csrfMatch = /name="csrf"\s+value="([^"]+)"/.exec(authPage)
  assert.ok(codeMatch && stateMatch && csrfMatch)
  const baseUrl = new URL(begin.authorizeUrl).origin
  const approveRes = await fetch(`${baseUrl}/approve`, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({code: codeMatch[1], state: stateMatch[1], csrf: csrfMatch[1]}).toString(),
  })
  assert.equal(approveRes.status, 200)

  // Complete handoff -> token stored in vault (not plaintext SQLite) + pending read auto-resumed
  const complete = await rt.runAsync({
    op: 'v4',
    action: 'connect.complete',
    pendingId: begin.pendingId,
    code: codeMatch[1],
    state: stateMatch[1],
  })
  assert.equal(complete.connection.status, 'active')
  assert.ok(complete.connection.vaultRef.startsWith('oskey:'))
  assert.equal(complete.resumedResult.status, 'resumed_and_completed')
  assert.equal(complete.resumedResult.items.length, 2)

  // Authorized read works, then revoke blocks further reads
  const readOk = await rt.runAsync({op: 'v4', action: 'connect.testRead', connectionId: complete.connection.connectionId})
  assert.equal(readOk.ok, true)
  const rev = await rt.runAsync({op: 'v4', action: 'connect.revoke', connectionId: complete.connection.connectionId})
  assert.equal(rev.revoked, true)
  const readAfterRevoke = await rt.runAsync({op: 'v4', action: 'connect.testRead', connectionId: complete.connection.connectionId})
  assert.equal(readAfterRevoke.ok, false)
  assert.equal(readAfterRevoke.error, 'revoked')

  // Active connection whose ephemeral token is gone after restart honestly surfaces reauth_required
  const begin2 = await rt.runAsync({op: 'v4', action: 'connect.begin', utterance: 'Connect my LinkedIn account', useTestProvider: true})
  const authPage2 = await (await fetch(begin2.authorizeUrl)).text()
  const c2 = /name="code"\s+value="([^"]+)"/.exec(authPage2)
  const s2 = /name="state"\s+value="([^"]+)"/.exec(authPage2)
  const x2 = /name="csrf"\s+value="([^"]+)"/.exec(authPage2)
  await fetch(`${new URL(begin2.authorizeUrl).origin}/approve`, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({code: c2[1], state: s2[1], csrf: x2[1]}).toString(),
  })
  const comp2 = await rt.runAsync({op: 'v4', action: 'connect.complete', pendingId: begin2.pendingId, code: c2[1], state: s2[1]})
  assert.equal(comp2.connection.status, 'active')
  rt.close()
  rt = openV4Runtime({root})
  const afterRestart = rt.run({op: 'v4', action: 'state'})
  const reloadedConn = afterRestart.connections.find((c) => c.connectionId === comp2.connection.connectionId)
  assert.equal(reloadedConn.status, 'reauth_required')
})

test('Journey 11: Deterministic PDF & multi-format document extraction with page citations', (t) => {
  const root = makeRoot()
  t.after(() => rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100}))
  const pdfBuf = createSimpleTestPdf([
    ['Quarterly Budget Report', 'Project Code: 482910', 'Total Budget: SAR 9500'],
    ['Appendix Notes', 'Verified by local workspace owner'],
  ])
  const pdfPath = join(root, 'budget.pdf')
  writeFileSync(pdfPath, pdfBuf)
  const extracted = extractPdfText(pdfBuf)
  assert.equal(extracted.pageCount, 2)
  assert.ok(extracted.text.includes('Project Code: 482910'))
  assert.ok(extracted.text.includes('[Page 2]'))

  const loaded = documents([pdfPath])
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].name, 'budget.pdf')
  assert.ok(loaded[0].text.includes('Total Budget: SAR 9500'))
})
