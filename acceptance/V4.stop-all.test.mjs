// Finding 1 — Authoritative End-to-End Stop All Acceptance Test.
// Verifies queued, running model, background, browser, child, scheduled,
// device, restart persistence, and unknown external outcome classification.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openV4Runtime} from '../apps/shell/v4-runtime.mjs'
import {openChat} from '../apps/shell/chat.mjs'

function makeRoot() {
  return mkdtempSync(join(tmpdir(), 'xbot-stopall-'))
}

test('Finding 1: authoritative Stop All cancels eligible ops, preserves unknown external outcomes, and survives restart', async (t) => {
  const root = makeRoot()
  const store = openChat(root)
  let runtime = openV4Runtime({root, chatStore: store})
  t.after(() => {
    try { runtime.close() } catch { /* ignore */ }
    try { store.close() } catch { /* ignore */ }
    rmSync(root, {recursive: true, force: true, maxRetries: 10, retryDelay: 100})
  })

  // Seed operations across every required category
  const queued = runtime.registerOperation({kind: 'queued', label: 'Queued prompt batch', status: 'queued'})
  const runningModel = runtime.registerOperation({kind: 'model', label: 'Streaming local LLM turn', status: 'running'})
  const background = runtime.registerOperation({kind: 'background', label: 'Background team synthesis', status: 'running'})
  const browserOp = runtime.registerOperation({kind: 'browser', label: 'Agent tab browse', status: 'running'})
  const childOp = runtime.registerOperation({kind: 'child', parentId: background.opId, label: 'Child verification step', status: 'running'})
  const alreadyDone = runtime.registerOperation({kind: 'model', label: 'Finished earlier step', status: 'completed'})
  const dispatchedExt = runtime.registerOperation({kind: 'external_dispatched', label: 'Dispatched connector call awaiting receipt', status: 'dispatched_unconfirmed'})

  // Create and explicitly arm a scheduled local assignment
  const sched = runtime.run({
    op: 'v4',
    action: 'autopilot.create',
    title: 'Morning synthetic digest',
    prompt: 'Summarize local workspace status',
    timeZone: 'UTC',
    civilTime: '09:00',
    targetDeviceId: 'local-host',
    intervalMs: 60_000,
  })
  assert.equal(sched.schedule.enabled, false)
  runtime.run({op: 'v4', action: 'autopilot.enable', scheduleId: sched.schedule.scheduleId, enabled: true})

  // Enroll a permitted device operation (explicit consent required)
  runtime.run({op: 'v4', action: 'devices.consent', deviceId: 'local-host', consented: true})
  const devTask = runtime.run({
    op: 'v4',
    action: 'devices.assign',
    deviceId: 'local-host',
    taskLabel: 'Read local host diagnostics',
    capability: 'local_diagnostics',
    keepPending: true,
  })
  assert.ok(devTask.task.taskId)

  let localAbortFired = false
  let teamAbortFired = false
  let mcpCancelFired = false
  const receipt = await runtime.stopAll({
    reason: 'user_emergency_stop',
    abortChat: () => { localAbortFired = true; return {aborted: true} },
    abortTeam: () => { teamAbortFired = true; return {aborted: true} },
    cancelMcp: () => { mcpCancelFired = true; return {cancelled: true} },
    browserReceipt: {stoppedTabs: 2, revokedLeases: 1, cancelledDownloads: 1},
  })

  assert.equal(localAbortFired, true)
  assert.equal(teamAbortFired, true)
  assert.equal(mcpCancelFired, true)
  assert.equal(receipt.ok, true)
  assert.ok(receipt.stopGeneration >= 1)
  assert.ok(receipt.cancelled.some((x) => x.opId === queued.opId))
  assert.ok(receipt.cancelled.some((x) => x.opId === runningModel.opId))
  assert.ok(receipt.cancelled.some((x) => x.opId === background.opId))
  assert.ok(receipt.cancelled.some((x) => x.opId === browserOp.opId))
  assert.ok(receipt.cancelled.some((x) => x.opId === childOp.opId))
  assert.ok(receipt.cancelled.some((x) => x.kind === 'schedule'))
  assert.ok(receipt.cancelled.some((x) => x.kind === 'device'))
  assert.ok(receipt.alreadyCompleted.some((x) => x.opId === alreadyDone.opId))
  assert.ok(receipt.outcomeUnknown.some((x) => x.opId === dispatchedExt.opId))
  assert.equal(receipt.browser.stoppedTabs, 2)
  assert.equal(receipt.browser.revokedLeases, 1)

  // Verify restart persistence of monotonic stop generation and schedule inhibition
  const priorGen = receipt.stopGeneration
  runtime.close()
  runtime = openV4Runtime({root, chatStore: store})
  const afterRestart = runtime.run({op: 'v4', action: 'state'})
  assert.equal(afterRestart.stopGeneration, priorGen)
  assert.equal(afterRestart.lastStopReceipt.stopGeneration, priorGen)
  assert.equal(afterRestart.lastStopReceipt.outcomeUnknown.length, 1)
  const reloadedSched = afterRestart.schedules.find((s) => s.scheduleId === sched.schedule.scheduleId)
  assert.equal(reloadedSched.enabled, false, 'Armed schedule must remain stopped across restart')
})
