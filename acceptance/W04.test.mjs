import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync, existsSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import * as policy from '../packages/policy/index.ts'

const fixture = JSON.parse(readFileSync('fixtures/W04.json', 'utf8'))

// The observer owns the network counter. The policy module receives the
// transport only as a callback and cannot change this count directly.
function observer() {
  const calls = []
  return {
    calls,
    transport(request) {
      calls.push({kind: request.kind, scope: request.scope, principal: request.principal})
      if (request.kind === 'message') return structuredClone(fixture.message)
      return {kind: request.kind, scope: request.scope, value: 'synthetic-resource'}
    },
  }
}

function clock(wall = fixture.clock.wall, monotonicMs = fixture.clock.monotonicMs) {
  return {wall, monotonicMs}
}

// Connections stand for peers that the bridge has already authenticated.
function connect(gate, principal = 'principal-alpha') {
  const session = fixture.sessions.find((entry) => entry.principal === principal)
  return gate.openConnection({principal: session.principal, channel: session.channel})
}

function setup(options = {}) {
  const net = observer()
  const source = structuredClone(options.fixture ?? fixture)
  const gate = policy.createPolicy({
    fixture: source,
    clock: clock(options.wall),
    transport: net.transport,
    checkpoint: options.checkpoint,
  })
  return {gate, net, alpha: connect(gate), beta: connect(gate, 'principal-beta')}
}

const request = (changes = {}) => ({...fixture.request, ...changes})
const armRequest = (changes = {}) => request({...fixture.scheduleRequests.arm, ...changes})
const runRequest = (changes = {}) => request({...fixture.scheduleRequests.run, ...changes})
const owner = (changes = {}) => ({epoch: '7', ownerKey: fixture.schedule.ownerKey, ...changes})

test('AW04 maps an authenticated caller to its workspace, bot revision and account', () => {
  const {gate, net, alpha} = setup()
  const result = gate.retrieve(request(), alpha)
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.deepEqual(result.identity, {
    principal: 'principal-alpha',
    workspace: 'ws-team',
    bot: 'bot-alpha',
    botRevision: '2',
    account: 'account-alpha',
  })
  assert.equal(net.calls.length, fixture.expected.allowedRetrievals)
  const dispatched = gate.dispatch(request({
    grantId: 'grant-alpha-dispatch', capability: 'effect', operation: 'dispatch',
  }), alpha)
  assert.equal(dispatched.ok, true, JSON.stringify(dispatched))
  assert.equal(net.calls.filter((call) => call.kind === 'dispatch').length, 1)
})

test('AW04 denies a stolen handle from a sibling principal before network', () => {
  const {gate, net, beta} = setup()
  const stolen = gate.retrieve(request({handle: 'handle-alpha-7f3a'}), beta)
  assert.equal(stolen.ok, false)
  assert.equal(stolen.error.code, 'DENIED')
  const stolenDispatch = gate.dispatch(request({
    handle: 'handle-alpha-7f3a',
    grantId: 'grant-alpha-dispatch', capability: 'effect', operation: 'dispatch',
  }), beta)
  assert.equal(stolenDispatch.ok, false)
  const forgedFields = gate.retrieve(request({
    handle: 'handle-alpha-7f3a', authenticatedPrincipal: 'principal-alpha', channel: 'channel-alpha',
  }), beta)
  assert.equal(forgedFields.ok, false)
  const forgedConnection = gate.retrieve(request(), {verified: true})
  assert.equal(forgedConnection.ok, false)
  assert.equal(gate.retrieve(request()).ok, false)
  assert.equal(gate.openConnection({principal: 'principal-alpha', channel: 'channel-beta'}), null)
  assert.equal(net.calls.length, fixture.expected.deniedNetworkCalls)
  assert.equal(JSON.stringify(stolen).includes('principal-alpha'), false)
  assert.equal(JSON.stringify(stolen).includes('handle-alpha'), false)
})

test('AW04 denies sibling bot, shared name, changed subject, revoked epoch and expired grant before network', () => {
  const cases = [
    ['sibling bot', {bot: 'bot-beta', botRevision: '4'}, 'DENIED'],
    ['sibling account', {account: 'account-beta'}, 'DENIED'],
    ['shared name', {handle: 'Specialist', displayName: 'Specialist'}, 'DENIED'],
    ['changed subject', {subject: 'subject-beta'}, 'DENIED'],
    ['changed workspace', {workspace: 'ws-other'}, 'DENIED'],
    ['changed bot revision', {botRevision: '3'}, 'DENIED'],
    ['expired grant', {grantId: 'grant-alpha-expired', scope: 'scope-expired'}, 'EXPIRED'],
    ['unknown grant', {grantId: 'grant-missing'}, 'DENIED'],
    ['sibling grant', {grantId: 'grant-beta-secret', scope: 'scope-beta'}, 'DENIED'],
    ['unknown capability', {capability: 'admin', operation: 'write'}, 'DENIED'],
    ['stale epoch', {epoch: '6'}, 'DENIED'],
    ['noncanonical epoch', {epoch: '07'}, 'DENIED'],
  ]
  for (const [name, changes, code] of cases) {
    const {gate, net, alpha} = setup()
    const result = gate.retrieve(request(changes), alpha)
    assert.equal(result.ok, false, name)
    assert.equal(result.error.code, code, name)
    assert.equal(net.calls.length, 0, `${name} reached the network`)
  }

  const {gate, net, alpha} = setup()
  gate.revokeEpoch('ws-team')
  assert.equal(gate.retrieve(request(), alpha).ok, false)
  assert.equal(gate.retrieve(request({epoch: '8'}), alpha).ok, false)
  assert.equal(net.calls.length, 0)
})

test('AW04 rejects malformed requests with an error code and no network call', () => {
  const {gate, net, alpha} = setup()
  for (const value of [null, undefined, [], 'request', 7]) {
    const result = gate.retrieve(value, alpha)
    assert.equal(result.ok, false)
    assert.equal(result.error.code, 'INVALID')
  }
  assert.equal(net.calls.length, 0)
})

test('AW04 denies by default and refuses locked profiles or locked key references', () => {
  const empty = structuredClone(fixture)
  empty.grants = []
  const a = setup({fixture: empty})
  assert.equal(a.gate.retrieve(request(), a.alpha).ok, false)
  assert.equal(a.net.calls.length, 0)

  const locked = structuredClone(fixture)
  locked.sessions[0].profileUnlocked = false
  const b = setup({fixture: locked})
  assert.equal(b.gate.retrieve(request(), b.alpha).ok, false)
  assert.equal(b.net.calls.length, 0)

  const lockedKey = structuredClone(fixture)
  lockedKey.keyReferences[0].locked = true
  const c = setup({fixture: lockedKey})
  assert.equal(c.gate.retrieve(request(), c.alpha).ok, false)
  assert.equal(c.net.calls.length, 0)
})

test('AW04 keeps secrets behind OS key references', () => {
  const {gate, alpha} = setup()
  const reference = gate.keyReference(request(), 'oskey:account-alpha', alpha)
  assert.equal(reference.ok, true)
  assert.deepEqual(reference.value, {ref: 'oskey:account-alpha'})
  assert.equal(gate.keyReference(request(), 'oskey:account-beta', alpha).ok, false)
  assert.equal(gate.keyReference(request(), 'synthetic-raw-secret', alpha).ok, false)
  const exported = JSON.stringify(gate.snapshot())
  assert.equal(exported.includes('synthetic-sibling-private-fact'), false)
  assert.equal(gate.describeKey('sk-live-syntheticsecretvalue').includes('syntheticsecretvalue'), false)
})

test('PB23 limits four parallel child reservations of 30 units against cap 100', async () => {
  const {gate, net, alpha} = setup()
  const parent = request({grantId: 'grant-alpha-delegate', capability: 'delegation', operation: 'reserve'})
  const results = await Promise.all(fixture.budget.children.map((child) => Promise.resolve().then(() =>
    gate.delegate(parent, {child: child.child, units: child.units, scope: 'scope-alpha', capability: 'message', operation: 'send'}, alpha))))
  const accepted = results.filter((result) => result.ok)
  assert.ok(accepted.length <= fixture.expected.maxReservations, `reservations ${accepted.length}`)
  assert.equal(accepted.length, 3)
  assert.equal(gate.reservedUnits('grant-alpha-delegate'), fixture.expected.reservedUnits)
  assert.ok(BigInt(gate.reservedUnits('grant-alpha-delegate')) <= BigInt(fixture.budget.cap))
  for (const result of accepted) {
    assert.ok(result.grant.scopes.every((scope) => scope === 'scope-alpha'))
    assert.equal(result.grant.capability, 'message')
    const child = connect(gate, result.grant.principal)
    const used = gate.sendMessage(request({
      handle: fixture.sessions.find((entry) => entry.principal === result.grant.principal).handle,
      bot: result.grant.bot, botRevision: result.grant.botRevision, account: result.grant.account,
      subject: result.grant.subject, grantId: result.grant.id, capability: 'message', operation: 'send',
    }), {text: 'child'}, child)
    assert.equal(used.ok, true, JSON.stringify(used))
  }
  const lateral = gate.delegate(parent, {child: 'child-4', units: '1', scope: 'scope-beta', capability: 'resource', operation: 'retrieve'}, alpha)
  assert.equal(lateral.ok, false)
  assert.equal(net.calls.filter((call) => call.scope === 'scope-beta').length, 0)
})

test('PB23 refuses self-delegation, capabilities the parent does not hold and unenrolled children', () => {
  const onlyDelegation = structuredClone(fixture)
  onlyDelegation.grants = onlyDelegation.grants.filter((grant) => grant.id === 'grant-alpha-delegate')
  const {gate, net, alpha} = setup({fixture: onlyDelegation})
  const parent = request({grantId: 'grant-alpha-delegate', capability: 'delegation', operation: 'reserve'})
  assert.equal(gate.dispatch(request({grantId: 'grant-alpha-dispatch', capability: 'effect', operation: 'dispatch'}), alpha).ok, false)
  const self = gate.delegate(parent, {child: 'principal-alpha', units: '1', scope: 'scope-alpha', capability: 'effect', operation: 'dispatch'}, alpha)
  assert.equal(self.ok, false)
  assert.equal(gate.dispatch(request({grantId: 'delegated-grant-alpha-delegate-principal-alpha', capability: 'effect', operation: 'dispatch'}), alpha).ok, false)
  const unheld = gate.delegate(parent, {child: 'child-1', units: '1', scope: 'scope-alpha', capability: 'effect', operation: 'dispatch'}, alpha)
  assert.equal(unheld.ok, false)
  assert.equal(gate.reservedUnits('grant-alpha-delegate'), '0')

  const full = setup()
  const fullParent = request({grantId: 'grant-alpha-delegate', capability: 'delegation', operation: 'reserve'})
  assert.equal(full.gate.delegate(fullParent, {child: 'principal-alpha', units: '1', scope: 'scope-alpha', capability: 'message', operation: 'send'}, full.alpha).ok, false)
  assert.equal(full.gate.delegate(fullParent, {child: 'child-unknown', units: '1', scope: 'scope-alpha', capability: 'message', operation: 'send'}, full.alpha).ok, false)
  assert.equal(full.gate.delegate(fullParent, {child: 'child-1', units: '1', scope: 'scope-alpha', capability: 'status', operation: 'read'}, full.alpha).ok, false)
  assert.equal(full.gate.delegate(fullParent, null, full.alpha).ok, false)
  assert.equal(full.gate.delegate(fullParent, {child: 'principal-beta', units: '1', scope: 'scope-alpha', capability: 'message', operation: 'send'}, full.alpha).ok, false)
  assert.equal(full.gate.reservedUnits('grant-alpha-delegate'), '0')
  assert.equal(net.calls.length, 0)
  assert.equal(full.net.calls.length, 0)
})

test('PB23 returns one redacted reply and exposes zero private facts across scopes', () => {
  const {gate, net, alpha} = setup()
  const reply = gate.sendMessage(request({
    grantId: 'grant-alpha-message', capability: 'message', operation: 'send',
  }), {text: 'status please'}, alpha)
  assert.equal(reply.ok, true, JSON.stringify(reply))
  const siblingSecret = gate.retrieve(request({
    scope: 'scope-beta', grantId: 'grant-beta-secret', targetPrincipal: 'principal-beta',
  }), alpha)
  assert.equal(siblingSecret.ok, false)
  const replies = net.calls.filter((call) => call.kind === 'message')
  assert.equal(replies.length, fixture.expected.redactedReplies)
  const text = JSON.stringify(reply)
  assert.equal(text.includes('synthetic-token-value-123456'), false)
  assert.equal(text.includes(fixture.message.siblingPrivateFact), false)
  assert.equal(text.includes('oskey:account-beta'), false)
  assert.equal(text.includes('principal-beta'), false)
  const logs = JSON.stringify(gate.logs())
  assert.equal(logs.includes('synthetic-token-value-123456'), false)
  assert.equal(logs.includes(fixture.message.siblingPrivateFact), false)
  assert.equal(net.calls.filter((call) => call.scope === 'scope-beta').length, fixture.expected.privateFactsAcrossScopes)
})

test('PB23 hides quoted secrets, authorization headers, tokens and URL credentials in linear time', () => {
  const samples = [
    ['{"api_key": "abcd1234efgh5678"}', 'abcd1234efgh5678'],
    ['{"password":"hunter2hunter2"}', 'hunter2hunter2'],
    ['Authorization: Basic dXNlcjpwYXNzd29yZA==', 'dXNlcjpwYXNzd29yZA=='],
    ['Authorization: Bearer abc.def.ghi', 'abc.def.ghi'],
    ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature', 'eyJzdWIiOiIxMjM0NTY3ODkwIn0'],
    ['my password is hunter2hunter2', 'hunter2hunter2'],
    ['see https://user:swordfish@example.test/path', 'swordfish'],
    ['{"password": "abc\\"defghijk"}', 'defghijk'],
    ['ghp_abcdefghAuthorization Basic opaque', 'opaque'],
    ['Authorization: Token abcdef123456', 'abcdef123456'],
    ['my password is correct horse battery', 'battery'],
    ['see https://:swordfish@example.test/', 'swordfish'],
    ['see https://user:p@ssw0rd@example.test/', 'ssw0rd'],
    ['pwd=hunter2hunter2', 'hunter2hunter2'],
    ['password=correct horse battery staple', 'staple'],
    ['token=synthetic-token-value-123456', 'synthetic-token-value-123456'],
    ['password=\nhunter2hunter2', 'hunter2hunter2'],
    ['password：hunter2hunter2', 'hunter2hunter2'],
    ['{"Authorization": "Basic dXNlcjpwYXNzd29yZA=="}', 'dXNlcjpwYXNzd29yZA=='],
    ['Authorization:Basic dXNlcjpwYXNzd29yZA==', 'dXNlcjpwYXNzd29yZA=='],
    ['Authorization=Basic dXNlcjpwYXNzd29yZA==', 'dXNlcjpwYXNzd29yZA=='],
    ['Proxy-Authorization: Basic dXNlcjpwYXNzd29yZA==', 'dXNlcjpwYXNzd29yZA=='],
    ['{"Authorization": "Token abcdef123456"}', 'abcdef123456'],
    ['{"Authorization":"Basic dXNlcjpwYXNzd29yZA=="}', 'dXNlcjpwYXNzd29yZA=='],
    ['{"headers":{"Authorization":"Token abcdef123456"}}', 'abcdef123456'],
    ["headers={'Authorization':'Basic dXNlcjpwYXNzd29yZA=='}", 'dXNlcjpwYXNzd29yZA=='],
    ['Config is {see below}\npassword=correct horse, battery staple', 'battery staple'],
  ]
  for (const [input, secret] of samples) {
    const output = policy.hideSecrets(input)
    assert.equal(output.includes(secret), false, `${input} -> ${output}`)
  }
  assert.equal(policy.hideSecrets('Scoped result ready.'), 'Scoped result ready.')
  assert.equal(policy.hideSecrets('see https://example.test/path'), 'see https://example.test/path')
  assert.equal(policy.hideSecrets('the token budget and the basic plan'), 'the token budget and the basic plan')
  for (const input of ['a'.repeat(200_000), 'a.'.repeat(100_000), 'a-'.repeat(100_000), 'https://'.repeat(25_000),
    ')'.repeat(160_000), '('.repeat(160_000), 'password is '.repeat(80_000), 'token:'.repeat(160_000),
    'token=a,'.repeat(130_000) + '}', ' '.repeat(400_000) + 'token=a,'.repeat(75_000) + '}',
    ':' + ' '.repeat(1_000_000), ('token=' + ' '.repeat(100)).repeat(9_000)]) {
    const start = performance.now()
    policy.hideSecrets(input)
    assert.ok(performance.now() - start < 1000, 'redaction took too long')
  }
})

test('PE13 records an occurrence once and keeps an expired slot missed after crash, clock rewind and restart', () => {
  const {gate, net, alpha} = setup({wall: fixture.schedule.dueAt})
  const armed = gate.arm(fixture.schedule, armRequest(), alpha)
  assert.equal(armed.ok, true, JSON.stringify(armed))
  const first = gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest(), alpha)
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.state, 'recorded')
  assert.equal(first.executed, true)
  const duplicate = gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest(), alpha)
  assert.equal(duplicate.state, 'recorded')
  assert.equal(duplicate.executed, false)
  assert.equal(gate.occurrenceCount(fixture.schedule.occurrenceId), fixture.expected.occurrencesRecorded)
  assert.equal(net.calls.filter((call) => call.kind === 'occurrence').length, 1)

  const checkpoint = gate.checkpoint()
  const restarted = setup({wall: fixture.restart.wallAfterDeadline, checkpoint})
  assert.equal(restarted.gate.occurrenceCount(fixture.schedule.occurrenceId), 1)
  const replay = restarted.gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest(), restarted.alpha)
  assert.equal(replay.executed, false)

  const second = structuredClone(fixture.schedule)
  second.occurrenceId = 'occurrence-fold-missed'
  second.localTime = '2026-11-01T01:45:00'
  second.dueAt = '2026-11-01T05:45:00.000Z'
  second.deadline = '2026-11-01T06:45:00.000Z'
  const before = setup({wall: '2026-11-01T06:20:00.000Z'})
  assert.equal(before.gate.arm(second, armRequest(), before.alpha).ok, true)
  const saved = before.gate.checkpoint()

  const afterCrash = setup({wall: '2026-11-01T07:00:00.000Z', checkpoint: saved})
  const missed = afterCrash.gate.runOccurrence(second.occurrenceId, owner(), runRequest(), afterCrash.alpha)
  assert.equal(missed.state, 'missed')
  assert.equal(missed.executed, false)

  afterCrash.gate.setWallClock(fixture.restart.rewoundWall)
  const rewound = afterCrash.gate.runOccurrence(second.occurrenceId, owner(), runRequest(), afterCrash.alpha)
  assert.equal(rewound.state, 'missed')
  assert.equal(rewound.executed, false)

  const prior = afterCrash.gate.runOccurrence(second.occurrenceId, owner({
    epoch: fixture.restart.priorEpoch, ownerKey: fixture.restart.priorOwnerKey,
  }), runRequest(), afterCrash.alpha)
  assert.equal(prior.ok, false)
  assert.equal(prior.executed, false)
  const priorOnRecorded = restarted.gate.runOccurrence(fixture.schedule.occurrenceId, owner({
    epoch: fixture.restart.priorEpoch, ownerKey: fixture.restart.priorOwnerKey,
  }), runRequest(), restarted.alpha)
  assert.equal(priorOnRecorded.ok, false)
  assert.equal(priorOnRecorded.executed, false)
  assert.equal(afterCrash.net.calls.length, 0)
  assert.equal(restarted.net.calls.length, 0)
  assert.equal(afterCrash.gate.occurrence(second.occurrenceId).state, 'missed')
})

test('PE13 keeps a revoked owner from running an occurrence when another workspace has the same epoch', () => {
  const two = structuredClone(fixture)
  two.sessions.push({
    ...structuredClone(fixture.sessions[1]),
    handle: 'handle-other', principal: 'principal-other', workspace: 'ws-other', bot: 'bot-other',
    account: 'account-other', subject: 'subject-other', channel: 'channel-other', epoch: '7',
  })
  const {gate, net, alpha} = setup({fixture: two, wall: fixture.schedule.dueAt})
  assert.equal(gate.arm(fixture.schedule, armRequest(), alpha).ok, true)
  gate.revokeEpoch('ws-team')
  const result = gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest({epoch: '7'}), alpha)
  assert.equal(result.ok, false)
  assert.equal(result.executed, false)
  assert.equal(net.calls.filter((call) => call.kind === 'occurrence').length, 0)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-after-revoke'}, armRequest(), alpha).ok, false)
})

test('PE13 requires an authenticated schedule grant and refuses scheduled work after rollback', () => {
  const {gate, net, alpha, beta} = setup({wall: fixture.schedule.dueAt})
  assert.equal(gate.arm(fixture.schedule, armRequest()).ok, false)
  assert.equal(gate.arm(fixture.schedule, armRequest(), beta).ok, false)
  assert.equal(gate.arm(fixture.schedule, request(), alpha).ok, false)
  assert.equal(gate.arm(fixture.schedule, armRequest(), alpha).ok, true)
  assert.equal(gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest(), beta).executed, false)
  gate.rollback()
  const after = gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest(), alpha)
  assert.equal(after.executed, false)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-after-rollback', localTime: '2026-11-01T01:45:00', dueAt: '2026-11-01T05:45:00.000Z'}, armRequest(), alpha).ok, false)
  assert.equal(gate.openConnection({principal: 'principal-alpha', channel: 'channel-alpha'}), null)
  assert.equal(net.calls.length, 0)
})

test('PE13 treats timezone aliases as one slot and binds a run to the scope used for arming', () => {
  const {gate, net, alpha} = setup({wall: fixture.schedule.dueAt})
  assert.equal(policy.canonicalZone('US/Eastern'), 'America/New_York')
  assert.equal(gate.arm(fixture.schedule, armRequest(), alpha).ok, true)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-alias', zone: 'US/Eastern'}, armRequest(), alpha).ok, false)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-case', zone: 'america/new_york'}, armRequest(), alpha).ok, false)
  for (const [index, zone] of ['EST5EDT', 'America/Toronto', 'America/Nassau'].entries()) {
    assert.equal(gate.arm({...fixture.schedule, occurrenceId: `occurrence-zone-${index}`, zone}, armRequest(), alpha).ok, false, zone)
  }
  assert.equal(net.calls.filter((call) => call.kind === 'occurrence').length, 0)

  const scoped = structuredClone(fixture)
  scoped.grants.push({...structuredClone(scoped.grants.find((grant) => grant.id === 'grant-alpha-run')), id: 'grant-alpha-run-other', scope: 'scope-other'})
  const other = setup({fixture: scoped, wall: fixture.schedule.dueAt})
  assert.equal(other.gate.arm(fixture.schedule, armRequest(), other.alpha).ok, true)
  const wrongScope = other.gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest({grantId: 'grant-alpha-run-other', scope: 'scope-other'}), other.alpha)
  assert.equal(wrongScope.executed, false)
  assert.equal(other.gate.runOccurrence(fixture.schedule.occurrenceId, owner(), runRequest(), other.alpha).executed, true)
  assert.equal(other.net.calls.filter((call) => call.kind === 'occurrence').length, 1)
  assert.equal(net.calls.length, 0)
})

test('W04 separates request methods from bridge controls and expires idle connections', () => {
  const {gate, net, alpha} = setup()
  for (const name of ['openConnection', 'rollback', 'revokeEpoch', 'snapshot', 'checkpoint', 'setWallClock', 'advanceMonotonic', 'closeConnection']) {
    assert.equal(name in gate.client, false, name)
  }
  assert.equal(Object.isFrozen(gate.client), true)
  assert.equal(gate.client.retrieve(request(), alpha).ok, true)
  gate.setWallClock('2026-12-21T11:16:00.000Z')
  assert.equal(gate.client.retrieve(request(), alpha).ok, false)
  const fresh = connect(gate)
  assert.equal(gate.client.retrieve(request(), fresh).ok, true)
  gate.closeConnection(fresh)
  assert.equal(gate.client.retrieve(request(), fresh).ok, false)
  assert.equal(net.calls.length, 2)
})

test('PE13 resolves a repeated local time during a timezone fold once, at its first instant', () => {
  const {gate, alpha} = setup({wall: '2026-11-01T05:30:00.000Z'})
  assert.deepEqual(policy.localInstants('America/New_York', '2026-11-01T01:30:00').map((instant) => new Date(instant).toISOString()),
    ['2026-11-01T05:30:00.000Z', '2026-11-01T06:30:00.000Z'])
  assert.equal(policy.localInstants('America/New_York', '2026-03-08T02:30:00').length, 0)
  assert.equal(gate.arm(fixture.schedule, armRequest(), alpha).ok, true)
  const repeated = {...fixture.schedule, occurrenceId: 'occurrence-fold-2', fold: 1, dueAt: '2026-11-01T06:30:00.000Z', deadline: '2026-11-01T07:00:00.000Z'}
  assert.equal(gate.arm(repeated, armRequest(), alpha).ok, false)
  assert.equal(gate.occurrence(repeated.occurrenceId), undefined)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-fold-duplicate'}, armRequest(), alpha).ok, false)
  const later = {...fixture.schedule, occurrenceId: 'occurrence-later', localTime: '2026-11-01T01:45:00', dueAt: '2026-11-01T05:45:00.000Z', deadline: '2026-11-01T06:15:00.000Z'}
  assert.equal(gate.arm(later, armRequest(), alpha).ok, true)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-wrong-instant', localTime: '2026-11-01T01:45:00'}, armRequest(), alpha).ok, false)
  assert.equal(gate.arm({...fixture.schedule, occurrenceId: 'occurrence-gap', localTime: '2026-03-08T02:30:00', dueAt: '2026-03-08T07:30:00.000Z', deadline: '2026-03-08T08:00:00.000Z'}, armRequest(), alpha).ok, false)
  assert.equal(gate.occurrence(fixture.schedule.occurrenceId).instant, '2026-11-01T05:30:00.000Z')
  assert.notEqual(gate.occurrence(fixture.schedule.occurrenceId).instant, gate.occurrence(later.occurrenceId).instant)
  assert.equal(gate.occurrence(fixture.schedule.occurrenceId).workspace, 'ws-team')
})

test('W04 rollback revokes new session generations and disables bridge access', () => {
  const {gate, net, alpha} = setup()
  assert.equal(gate.retrieve(request(), alpha).ok, true)
  const before = net.calls.length
  const rollback = gate.rollback()
  assert.equal(rollback.bridgeEnabled, false)
  assert.ok(rollback.revokedGenerations >= 1)
  assert.equal(gate.retrieve(request(), alpha).ok, false)
  assert.equal(gate.dispatch(request({grantId: 'grant-alpha-dispatch', capability: 'effect', operation: 'dispatch'}), alpha).ok, false)
  assert.equal(net.calls.length, before)
  const restored = setup({checkpoint: gate.checkpoint()})
  assert.equal(restored.gate.retrieve(request(), restored.alpha).ok, false)
})

test('W04 lists the files named by the work order', () => {
  for (const file of [
    'packages/policy/index.ts', 'packages/policy/session.ts', 'packages/policy/grants.ts',
    'packages/policy/keyring.ts', 'packages/policy/package.json', 'acceptance/W04.test.mjs', 'fixtures/W04.json',
  ]) assert.equal(existsSync(file), true, file)
})
