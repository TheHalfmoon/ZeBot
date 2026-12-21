import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync, writeFileSync, mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {qualify, machineClass, inspectEvidence, wrapperDigest} from '../labs/owner-spike/ui/qualify.ts'
import {digest} from '../labs/owner-spike/index.ts'
import {startOwner} from '../labs/owner-spike/ui/owner-host.ts'

const development = {platform: 'win32', cpu: '13th Gen Intel(R) Core(TM) i5-13420H', memoryBytes: 16 * 2 ** 30}

test('W02 historical harness digest is unchanged by the graphical wrapper', () => {
  assert.equal(digest(), 'a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490')
  assert.match(wrapperDigest(), /^[a-f0-9]{64}$/)
  assert.notEqual(wrapperDigest(), digest())
})

test('W02 qualification rejects the development laptop and missing physical evidence', () => {
  assert.equal(machineClass(development), null)
  assert.equal(machineClass({platform: 'win32', cpu: '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', memoryBytes: 8 * 2 ** 30}), 'windows-p1')
  assert.equal(machineClass({platform: 'darwin', cpu: 'Apple M1', memoryBytes: 8 * 2 ** 30}), 'macos-p1')
  assert.equal(machineClass({platform: 'darwin', cpu: 'Apple M1 Pro', memoryBytes: 16 * 2 ** 30}), null)
  assert.equal(machineClass({platform: 'win32', cpu: '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', memoryBytes: 8 * 2 ** 30, virtual: true}), null)
  const result = qualify({candidate: 'A', installed: true, physical: true, offline: true, machine: development})
  assert.equal(result.qualified, false)
  assert.equal(result.selected, null)
  assert.ok(result.reasons.some(reason => reason.includes('not the i5-1135G7')))
  assert.ok(result.reasons.includes('no evidence directory was supplied'))
})

test('W02 qualification rejects rejected candidates, missing flags and incomplete evidence', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ze-qualify-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  for (const file of ['machine-manifest.json', 'candidate-inventory.json', 'renderer-inventory.json', 'effects.json',
    'fault-ledger.json', 'power.json', 'installed-bytes.json', 'process-tree.json', 'resources.json']) {
    writeFileSync(join(dir, file), '{}')
  }
  writeFileSync(join(dir, 'samples.json'), JSON.stringify({coldLaunches: [1], warmLaunches: [], idleIntervals: [], batteryRuns: []}))
  writeFileSync(join(dir, 'independent-verdict.json'), JSON.stringify({independent: false, reviewer: ''}))
  const missing = inspectEvidence(dir)
  for (const item of ['samples.coldLaunches', 'samples.warmLaunches', 'samples.idleIntervals', 'samples.batteryRuns', 'independent-verdict.signature']) {
    assert.ok(missing.includes(item), item)
  }
  const reference = {platform: 'darwin', cpu: 'Apple M1', memoryBytes: 8 * 2 ** 30}
  const result = qualify({candidate: 'C', installed: false, physical: false, offline: false, evidence: dir, machine: reference})
  assert.equal(result.qualified, false)
  assert.ok(result.reasons.includes('only candidates A and B remain eligible'))
  assert.ok(result.reasons.includes('--physical is required'))
  assert.ok(result.reasons.some(reason => reason.startsWith('missing evidence:')))
})

for (const candidate of ['A', 'B']) {
  test(`W02 graphical owner ${candidate} cancels a pending decision without writing`, async t => {
    const dir = mkdtempSync(join(tmpdir(), 'ze-ui-owner-'))
    t.after(() => rmSync(dir, {recursive: true, force: true, maxRetries: 5}))
    mkdirSync(join(dir, 'target'))
    const owner = await startOwner(dir, candidate)
    assert.equal(owner.busy, false)
    try {
      const command = 'Calculate the net after discount and save the report here.'
      assert.equal((await owner.handle({action: 'submit', language: 'en', text: command})).lastResult, 'submitted')
      const approved = await owner.handle({action: 'approve', language: 'en', text: command})
      assert.equal(approved.state, 'pending')
      const cancelled = await owner.handle({action: 'cancel'})
      assert.equal(cancelled.state, 'cancelled')
      const run = await owner.handle({action: 'run'})
      assert.equal(run.artifacts, 0)
      assert.equal(run.reportVerified, false)
      const second = await startOwner(dir, candidate)
      assert.equal(second.busy, true)
    } finally {
      await owner.close()
    }
  })
}
