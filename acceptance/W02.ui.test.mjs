import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync, existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {generateKeyPairSync, sign, createHash} from 'node:crypto'
import {qualify, select, gateA, selectGateA, machineClass, developmentClass, inspectEvidence, wrapperDigest, parseStrictJson, states} from '../labs/owner-spike/ui/qualify.ts'
import {digest} from '../labs/owner-spike/index.ts'
import {historicalDigest, historicalHarnessUnchanged, historicalLockfile} from '../labs/owner-spike/ui/historical-harness.ts'
import {startOwner} from '../labs/owner-spike/ui/owner-host.ts'
import cases from '../fixtures/W02.json' with {type: 'json'}

const development = {platform: 'win32', cpu: '13th Gen Intel(R) Core(TM) i5-13420H', memoryBytes: 16 * 2 ** 30}
const harness = 'a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490'
const sha = data => createHash('sha256').update(data).digest('hex')
const files = ['machine-manifest.json', 'candidate-inventory.json', 'renderer-inventory.json', 'samples.json', 'effects.json',
  'fault-ledger.json', 'power.json', 'installed-bytes.json', 'process-tree.json', 'resources.json']

test('W02 historical harness digest is unchanged by the graphical wrapper', () => {
  // W05 adds only its workspace importer to pnpm-lock.yaml. The historical digest
  // is recomputed with that recorded addition removed, and any other change fails.
  assert.equal(historicalDigest(), harness)
  assert.equal(historicalHarnessUnchanged(), true)
  const lock = readFileSync('pnpm-lock.yaml', 'utf8')
  assert.equal(historicalLockfile(lock.replace('version: 4.1.2', 'version: 4.1.3')), null)
  assert.equal(historicalLockfile(lock + '\n'), null)
  void digest
  assert.match(wrapperDigest(), /^[a-f0-9]{64}$/)
  assert.notEqual(wrapperDigest(), digest())
})

test('W02 development qualification accepts the development laptop as a machine but rejects missing evidence', () => {
  assert.equal(machineClass(development), null)
  assert.equal(developmentClass(development), 'windows-development')
  assert.equal(developmentClass({...development, virtual: true}), null)
  assert.equal(developmentClass({platform: 'linux', cpu: 'x', memoryBytes: 8 * 2 ** 30}), null)
  assert.equal(machineClass({platform: 'win32', cpu: '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', memoryBytes: 8 * 2 ** 30}), 'windows-p1')
  assert.equal(machineClass({platform: 'darwin', cpu: 'Apple M1', memoryBytes: 8 * 2 ** 30}), 'macos-p1')
  assert.equal(machineClass({platform: 'darwin', cpu: 'Apple M1 Pro', memoryBytes: 16 * 2 ** 30}), null)
  assert.equal(machineClass({platform: 'win32', cpu: '11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz', memoryBytes: 8 * 2 ** 30, virtual: true}), null)
  const result = qualify({candidate: 'A', installed: true, physical: true, offline: true, machine: development})
  assert.equal(result.qualified, false)
  assert.equal(result.selected, null)
  assert.equal(result.state, states.developmentUnqualified)
  assert.equal(result.productionEligible, false)
  assert.ok(!result.reasons.some(reason => reason.includes('not the i5-1135G7')))
  assert.ok(result.referenceQualification.reasons.some(reason => reason.includes('not the i5-1135G7')))
  assert.equal(result.referenceQualification.releaseBlocking, true)
  assert.ok(result.reasons.includes('no evidence directory was supplied'))
  const reference = qualify({candidate: 'A', installed: true, physical: true, offline: true, machine: development, scope: 'reference'})
  assert.equal(reference.qualified, false)
  assert.ok(reference.reasons.some(reason => reason.includes('not the i5-1135G7')))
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
  assert.ok(result.reasons.includes('empty evidence: machine-manifest.json'))
})

test('W02 evidence parser rejects duplicate JSON keys', () => {
  assert.throws(() => parseStrictJson('{"decision":"fail","decision":"pass"}', 'verdict'), /duplicate key/)
  assert.deepEqual(parseStrictJson('{"a":{"b":1},"c":[{"b":2},{"b":"} \\" {"}]}', 'ok'), {a: {b: 1}, c: [{b: 2}, {b: '} " {'}]})
})

function launchSample(id, index, duration, cold) {
  const started = Date.UTC(2026, 11, 21, 0, 0, index * 10)
  return {
    id,
    startedAt: new Date(started).toISOString(),
    readyAt: new Date(started + duration).toISOString(),
    durationMs: duration,
    focused: true,
    keystrokeAccepted: true,
    painted: true,
    ...(cold ? {rebooted: true, bootId: `boot-${index}`} : {}),
  }
}

// Synthetic evidence used only to test the evaluator. It is not a measurement.
function syntheticEvidence(dir, candidate, key, change = () => {}) {
  const series = n => Array.from({length: 30}, (_, i) => n + (i % 3))
  const rows = []
  for (let repeat = 0; repeat < 10; repeat++) {
    for (const [cut, state] of Object.entries(cases.cases)) {
      const sent = ['verified', 'rejected'].includes(state) || ['no-lookup', 'lost-result'].includes(cut)
      rows.push({host: candidate, cut, state, writers: 1, replays: 100, bridgeLost: true,
        decisions: state === 'empty' ? 0 : 1, attempts: Number(sent), spent: Number(sent || cut === 'after-consume')})
    }
  }
  const graphicalNames = ['editable input', 'cancellation without write', 'two controllers produce one accepted decision',
    'owner survives closing every window', 'reattached view', 'verified report', 'repeated approval does not create a second effect',
    'second launch refused while owner holds profile', 'Arabic and English', 'a native keystroke changes the editable input',
    'changed input is refused before any decision']
  const data = {
    'machine-manifest.json': {platform: 'win32', cpu: development.cpu, manufacturer: 'HUAWEI', model: 'MCLG-XX', os: 'Windows 11',
      storage: 'SSD', machineId: 'synthetic', memoryBytes: development.memoryBytes, physical: true, virtual: false},
    'candidate-inventory.json': {candidate, harness, wrapper: wrapperDigest(), files: [{path: 'ui/main.mjs', bytes: 10, sha256: 'a'.repeat(64)}],
      changedUpstreamFiles: 0, maintainedProtocolInterfaces: candidate === 'B' ? 1 : 0, ipcViews: candidate === 'B' ? 2 : 0},
    'renderer-inventory.json': {electron: '44.10.1', files: [{path: 'ui/view.js', bytes: 10,
      // CI does not build the disposable renderer, so use its inventory only when present.
      sha256: existsSync('dist/w02-ui/inventory.json')
        ? JSON.parse(readFileSync('dist/w02-ui/inventory.json', 'utf8')).files.find(f => f.path === 'ui/view.js').sha256
        : 'b'.repeat(64)}]},
    'samples.json': {
      coldLaunches: Array.from({length: 30}, (_, i) => launchSample(`cold-${i}`, i, 1500 + i * 7, true)),
      warmLaunches: Array.from({length: 100}, (_, i) => launchSample(`warm-${i}`, i + 40, 300 + (i % 17), false)),
      idleIntervals: Array.from({length: 3}, (_, i) => ({id: `idle-${i}`, minutes: 30, settlingMinutes: 5, openViews: 1, paired: true,
        memoryMetric: 'private-working-set', baseline: {memoryBytes: series(1000), cpuPercentOfOneCore: series(0.1)},
        candidate: {memoryBytes: series(150 * 2 ** 20), cpuPercentOfOneCore: series(0.3)}, processTree: {processes: 5}})),
      batteryRuns: Array.from({length: 3}, () => ({hours: 8, paired: true, onBattery: true, brightnessFixed: true, radioStateFixed: true,
        baselineDrainPoints: 20, candidateDrainPoints: 21})),
      latency: {acknowledgementMs: Array.from({length: 180}, (_, i) => 10 + (i % 5)), reopenMs: Array.from({length: 180}, (_, i) => 200 + (i % 9))},
    },
    'effects.json': {candidate, duplicateEffects: 0, networkRequests: 0, buildDependency: false, verifiedTotal: 9500,
      forgedTotalRejected: true, maxArtifactsPerEffect: 1},
    'fault-ledger.json': {candidate, harness, observer: {verified: true, refused: 5}, rows,
      graphical: graphicalNames.map(name => ({name, pass: true}))},
    'power.json': {designCapacityMWh: 55237, fullChargeCapacityMWh: 51103, runs: [1, 2, 3]},
    'installed-bytes.json': {candidate, offlineInstall: true, files: [{path: 'a', bytes: candidate === 'B' ? 300 : 200}, {path: 'b', bytes: 50}],
      totalBytes: candidate === 'B' ? 350 : 250},
    'process-tree.json': {processes: [{pid: 1}], survivingAfterQuit: 0, serviceProcess: candidate === 'B'},
    'resources.json': {includesDescendants: true, series: [1]},
  }
  change(data)
  mkdirSync(dir, {recursive: true})
  const manifestFiles = {}
  for (const file of files) {
    const text = JSON.stringify(data[file])
    writeFileSync(join(dir, file), text)
    manifestFiles[file] = sha(text)
  }
  const manifest = JSON.stringify({schema: 1, candidate, producer: 'implementation session', files: manifestFiles})
  writeFileSync(join(dir, 'evidence-manifest.json'), manifest)
  const verdict = JSON.stringify({independent: true, reviewer: 'synthetic test reviewer', candidate, decision: 'pass', harness,
    wrapper: wrapperDigest(), evidenceManifestSha256: sha(manifest), controlsChecked: true, physicalSessionsWitnessed: true,
    recoveryReproduced: true, rankingRecomputed: true})
  writeFileSync(join(dir, 'independent-verdict.json'), verdict)
  if (key) {
    const payload = Buffer.concat([Buffer.from(manifest), Buffer.from('\n'), Buffer.from(verdict)])
    writeFileSync(join(dir, 'independent-verdict.sig'), sign(null, payload, key.privateKey).toString('base64'))
  }
}

test('W02 qualification decides from verified evidence and rejects tampering and unsigned review', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ze-qualify-evidence-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const key = generateKeyPairSync('ed25519')
  const other = generateKeyPairSync('ed25519')
  const publicKey = key.publicKey.export({type: 'spki', format: 'pem'})
  const run = (name, candidate = 'B', extra = {}) => qualify({candidate, installed: true, physical: true, offline: true,
    evidence: join(dir, name), machine: development, reviewerKey: publicKey, ...extra})

  syntheticEvidence(join(dir, 'valid'), 'B', key)
  const valid = run('valid')
  assert.deepEqual(valid.reasons, [])
  assert.equal(valid.state, states.developmentQualified)
  assert.equal(valid.developmentQualified, true)
  assert.equal(valid.referenceHardwareQualified, false)
  assert.equal(valid.productionEligible, false)
  assert.equal(valid.referenceQualification.releaseBlocking, true)

  const reference = run('valid', 'B', {scope: 'reference'})
  assert.equal(reference.qualified, false)
  assert.ok(reference.reasons.some(reason => reason.includes('not the i5-1135G7')))

  const wrongKey = run('valid', 'B', {reviewerKey: other.publicKey.export({type: 'spki', format: 'pem'})})
  assert.equal(wrongKey.qualified, false)
  assert.ok(wrongKey.reasons.includes('approval integrity: independent verdict signature does not verify'))

  const noKey = qualify({candidate: 'B', installed: true, physical: true, offline: true, evidence: join(dir, 'valid'), machine: development})
  assert.equal(noKey.qualified, false)

  syntheticEvidence(join(dir, 'unsigned'), 'B', null)
  assert.ok(run('unsigned').reasons.includes('approval integrity: independent verdict signature is missing'))

  syntheticEvidence(join(dir, 'tampered'), 'B', key)
  const effects = JSON.parse(readFileSync(join(dir, 'tampered', 'effects.json'), 'utf8'))
  writeFileSync(join(dir, 'tampered', 'effects.json'), JSON.stringify({...effects, duplicateEffects: 0, verifiedTotal: 9500, note: 'edited'}))
  assert.ok(run('tampered').reasons.some(reason => reason.includes('effects.json does not match its manifest digest')))

  const casesOfRejection = {
    duplicate: [data => { data['effects.json'].duplicateEffects = 1 }, /duplicate prevention failure/],
    revoked: [data => { data['fault-ledger.json'].rows.find(row => row.cut === 'revoked').attempts = 1 }, /revocation failure/],
    forged: [data => { data['effects.json'].forgedTotalRejected = false }, /forged total/],
    candidate: [data => { data['candidate-inventory.json'].candidate = 'A' }, /candidate inventory is for A/],
    recovery: [data => { data['fault-ledger.json'].rows.find(row => row.cut === 'after-write').state = 'held' }, /safety failure: after-write/],
    cold: [data => { data['samples.json'].coldLaunches[0].rebooted = false }, /not a rebooted cold launch/],
    memory: [data => { data['samples.json'].idleIntervals[1].candidate.memoryBytes = seriesOf(250 * 2 ** 20) }, /incremental idle memory/],
    identical: [data => { for (const s of [...data['samples.json'].coldLaunches, ...data['samples.json'].warmLaunches]) {
      s.durationMs = 400; s.readyAt = new Date(Date.parse(s.startedAt) + 400).toISOString() } }, /every launch duration is identical/],
    repeated: [data => { data['samples.json'].warmLaunches[1].id = data['samples.json'].warmLaunches[0].id }, /duplicate sample id/],
    battery: [data => { data['samples.json'].batteryRuns = [] }, /missing evidence: samples.batteryRuns/],
    observer: [data => { data['fault-ledger.json'].observer.refused = 0 }, /observer controls/],
    graphical: [data => { data['fault-ledger.json'].graphical[2].pass = false }, /two controllers produce one accepted decision/],
  }
  function seriesOf(n) { return Array.from({length: 30}, () => n) }
  for (const [name, [change, pattern]] of Object.entries(casesOfRejection)) {
    syntheticEvidence(join(dir, name), 'B', key, change)
    const result = run(name)
    assert.equal(result.qualified, false, name)
    assert.ok(result.reasons.some(reason => pattern.test(reason)), `${name}: ${result.reasons.join(' | ')}`)
  }

  syntheticEvidence(join(dir, 'self'), 'B', key)
  const manifest = JSON.parse(readFileSync(join(dir, 'self', 'evidence-manifest.json'), 'utf8'))
  writeFileSync(join(dir, 'self', 'evidence-manifest.json'), JSON.stringify({...manifest, producer: 'Synthetic Test Reviewer'}))
  assert.ok(run('self').reasons.length > 0)

  syntheticEvidence(join(dir, 'A'), 'A', key)
  const a = run('A', 'A')
  assert.equal(a.developmentQualified, true)
  const both = {win32: ['A', 'B'], darwin: ['A', 'B']}
  const selection = select([a, valid], {platforms: both})
  assert.equal(selection.selected, 'A')
  assert.equal(selection.state, states.provisionallySelected)
  assert.equal(selection.referenceQualificationReleaseBlocking, true)
  const windowsOnly = select([a, valid], {platforms: {win32: ['A', 'B'], darwin: []}})
  assert.equal(windowsOnly.selected, 'A')
  assert.equal(windowsOnly.macosSupport.qualified, false)

  // A failed competitor does not prevent selection of a qualified competitor.
  const failedB = {...valid, developmentQualified: false, reasons: ['resource limit: warm launch p95']}
  const competitorFailed = select([a, failedB], {platforms: both})
  assert.equal(competitorFailed.selected, 'A')
  assert.deepEqual(competitorFailed.eligible, ['A'])
  assert.equal(competitorFailed.preservedResults.find(result => result.candidate === 'B').developmentQualified, false)
  assert.ok(competitorFailed.preservedResults.find(result => result.candidate === 'B').reasons.length > 0)
  const none = select([{...a, developmentQualified: false}, failedB], {platforms: both})
  assert.equal(none.selected, null)
})

const gateBase = {installed: true, physical: true, offline: true, machine: development, scope: 'gate-a'}

test('W02 Gate A requires correctness, source identity, performance assessment and independent review', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ze-gate-a-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const key = generateKeyPairSync('ed25519')
  for (const candidate of ['A', 'B']) syntheticEvidence(join(dir, candidate), candidate, key)
  const manifest = candidate => sha(readFileSync(join(dir, candidate, 'evidence-manifest.json')))
  writeFileSync(join(dir, 'parity.json'), JSON.stringify({order: 'W02', strict: true, unavailable: [],
    localBlobMatches: ['C11', 'C12', 'C13', 'C14', 'C15', 'C16', 'C17', 'C18', 'C68', 'C73', 'C74', 'C75', 'C76', 'AD']}))
  const category = {n: 100, p95: 500}
  writeFileSync(join(dir, 'performance.json'), JSON.stringify({formalBudgetsOutstanding: ['warm launch p95 <= 600 ms'],
    candidates: Object.fromEntries(['A', 'B'].map(candidate => [candidate, {categories: {'first-installation': category, 'first-profile': category, 'returning-user': category},
      backgroundOwnerReopenPassed: true, typingResponsive: true}]))}))
  const review = {independent: true, reviewer: 'synthetic separate reviewer', decision: 'pass', candidatesReviewed: ['A', 'B'], harness,
    evidenceManifests: {A: manifest('A'), B: manifest('B')}, unresolvedCriticalFindings: [], report: 'synthetic review used only by this test'}
  writeFileSync(join(dir, 'review.json'), JSON.stringify(review))
  const options = candidate => ({...gateBase, candidate, evidence: join(dir, candidate), sourceParity: join(dir, 'parity.json'),
    performance: join(dir, 'performance.json'), review: join(dir, 'review.json')})

  const a = gateA(options('A'))
  const b = gateA(options('B'))
  assert.deepEqual(a.reasons, [])
  assert.equal(a.passed, true)
  assert.equal(a.gateB.qualified, false)
  assert.equal(a.gateC.releaseBlocking, true)
  const comparison = {A: {complexity: 0, installedBytes: 250, launchP95Ms: 500}, B: {complexity: 1, installedBytes: 350, launchP95Ms: 900}}
  assert.equal(selectGateA([a, b], comparison, ['A', 'B']).selected, 'A')

  const failedB = {...b, passed: false, reasons: ['incomplete evidence']}
  const selection = selectGateA([a, failedB], comparison, ['A', 'B'])
  assert.equal(selection.selected, 'A')
  assert.equal(selection.preservedResults.find(result => result.candidate === 'B').passed, false)
  assert.equal(selectGateA([a, b], comparison, ['A']).selected, null)

  assert.ok(gateA({...options('A'), review: undefined}).reasons.includes('missing evidence: independent review of critical correctness'))
  writeFileSync(join(dir, 'self-review.json'), JSON.stringify({...review, reviewer: 'implementation session'}))
  assert.ok(gateA({...options('A'), review: join(dir, 'self-review.json')}).reasons.includes('independent review was written by the evidence producer'))
  writeFileSync(join(dir, 'open-review.json'), JSON.stringify({...review, unresolvedCriticalFindings: ['duplicate effect']}))
  assert.equal(gateA({...options('A'), review: join(dir, 'open-review.json')}).passed, false)
  writeFileSync(join(dir, 'stale-review.json'), JSON.stringify({...review, evidenceManifests: {A: 'f'.repeat(64), B: manifest('B')}}))
  assert.ok(gateA({...options('A'), review: join(dir, 'stale-review.json')}).reasons.includes('independent review does not bind the candidate evidence manifest'))

  syntheticEvidence(join(dir, 'unsafe'), 'A', key, data => { data['effects.json'].duplicateEffects = 2 })
  writeFileSync(join(dir, 'unsafe-review.json'), JSON.stringify({...review, evidenceManifests: {A: sha(readFileSync(join(dir, 'unsafe', 'evidence-manifest.json')))}}))
  const unsafe = gateA({...options('A'), evidence: join(dir, 'unsafe'), review: join(dir, 'unsafe-review.json')})
  assert.equal(unsafe.passed, false)
  assert.equal(unsafe.rejectedForSafety, true)
  assert.equal(selectGateA([unsafe, b], comparison, ['A', 'B']).selected, 'B')

  writeFileSync(join(dir, 'partial-parity.json'), JSON.stringify({order: 'W02', strict: true, unavailable: ['C18'], localBlobMatches: ['C11']}))
  assert.equal(gateA({...options('A'), sourceParity: join(dir, 'partial-parity.json')}).passed, false)

  // A critical finding that concerns only the competitor does not fail this candidate.
  writeFileSync(join(dir, 'scoped-review.json'), JSON.stringify({...review, unresolvedCriticalFindings: [{id: 'X', candidates: ['B'], detail: 'synthetic finding for B'}]}))
  assert.equal(gateA({...options('A'), review: join(dir, 'scoped-review.json')}).passed, true)
  assert.equal(gateA({...options('B'), review: join(dir, 'scoped-review.json')}).passed, false)
  writeFileSync(join(dir, 'unscoped-review.json'), JSON.stringify({...review, unresolvedCriticalFindings: ['synthetic finding without a candidate']}))
  assert.equal(gateA({...options('A'), review: join(dir, 'unscoped-review.json')}).passed, false)
  writeFileSync(join(dir, 'candidate-decision.json'), JSON.stringify({...review, candidateDecisions: {A: 'pass', B: 'fail'}}))
  assert.equal(gateA({...options('A'), review: join(dir, 'candidate-decision.json')}).passed, true)
  assert.equal(gateA({...options('B'), review: join(dir, 'candidate-decision.json')}).passed, false)

  // The command-line selection keeps working when the competitor's comparison inputs are missing.
  const cliRoot = join(dir, 'cli')
  for (const candidate of ['A', 'B']) syntheticEvidence(join(cliRoot, candidate, 'win32'), candidate, key)
  writeFileSync(join(dir, 'cli-review.json'), JSON.stringify({...review, evidenceManifests: Object.fromEntries(['A', 'B'].map(candidate =>
    [candidate, sha(readFileSync(join(cliRoot, candidate, 'win32', 'evidence-manifest.json')))]))}))
  rmSync(join(cliRoot, 'B', 'win32', 'installed-bytes.json'))
  rmSync(join(cliRoot, 'B', 'win32', 'candidate-inventory.json'))
  const cli = spawnSync(process.execPath, ['labs/owner-spike/ui/qualify.ts', '--scope', 'gate-a', '--evidence-root', cliRoot,
    '--performance', join(dir, 'performance.json'), '--source-parity', join(dir, 'parity.json'), '--review', join(dir, 'cli-review.json'), '--select'],
    {encoding: 'utf8'})
  assert.equal(cli.status, 0, cli.stderr + cli.stdout)
  const output = JSON.parse(cli.stdout)
  assert.equal(output.selection.selected, 'A')
  const preservedB = output.selection.preservedResults.find(result => result.candidate === 'B')
  assert.equal(preservedB.passed, false)
  assert.ok(preservedB.reasons.some(reason => reason.includes('installed-bytes.json')))

  // Findings with an unknown candidate scope apply to every candidate.
  for (const scope of [['a'], ['Candidate A'], ['C'], ['B', 'unknown']]) {
    writeFileSync(join(dir, 'unknown-scope.json'), JSON.stringify({...review, unresolvedCriticalFindings: [{id: 'Y', candidates: scope}]}))
    assert.equal(gateA({...options('A'), review: join(dir, 'unknown-scope.json')}).passed, false, JSON.stringify(scope))
  }
  writeFileSync(join(dir, 'bad-decision.json'), JSON.stringify({...review, candidateDecisions: {A: 'approved'}}))
  assert.equal(gateA({...options('A'), review: join(dir, 'bad-decision.json')}).passed, false)
  writeFileSync(join(dir, 'overall-fail.json'), JSON.stringify({...review, decision: 'fail', candidateDecisions: {A: 'pass'}}))
  assert.equal(gateA({...options('A'), review: join(dir, 'overall-fail.json')}).passed, false)

  // Null entries in a competitor's fault ledger fail that competitor without crashing selection.
  const nullRoot = join(dir, 'null-cli')
  for (const candidate of ['A', 'B']) {
    syntheticEvidence(join(nullRoot, candidate, 'win32'), candidate, key, data => {
      if (candidate === 'B') { data['fault-ledger.json'].rows.push(null); data['fault-ledger.json'].graphical.push(null) }
    })
  }
  writeFileSync(join(dir, 'null-review.json'), JSON.stringify({...review, evidenceManifests: Object.fromEntries(['A', 'B'].map(candidate =>
    [candidate, sha(readFileSync(join(nullRoot, candidate, 'win32', 'evidence-manifest.json')))]))}))
  const nullCli = spawnSync(process.execPath, ['labs/owner-spike/ui/qualify.ts', '--scope', 'gate-a', '--evidence-root', nullRoot,
    '--performance', join(dir, 'performance.json'), '--source-parity', join(dir, 'parity.json'), '--review', join(dir, 'null-review.json'), '--select'],
    {encoding: 'utf8'})
  assert.equal(nullCli.status, 0, nullCli.stderr + nullCli.stdout)
  const nullOutput = JSON.parse(nullCli.stdout)
  assert.equal(nullOutput.selection.selected, 'A')
  assert.equal(nullOutput.selection.preservedResults.find(result => result.candidate === 'B').passed, false)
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
