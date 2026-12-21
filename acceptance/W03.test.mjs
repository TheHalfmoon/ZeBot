import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync, existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import * as contracts from '../packages/contracts/index.ts'

const fixture = JSON.parse(readFileSync('fixtures/W03.json', 'utf8'))
const vectors = JSON.parse(readFileSync('packages/contracts/vectors.json', 'utf8'))
const encoder = new TextEncoder()

const command = (kind, body, extra = {}) => ({
  v: {major: 1, minor: 0}, kind, commandId: 'cmd-1', workspace: 'ws-1',
  expectedEpoch: '7', expectedRev: '3', expiresAt: '2026-12-21T12:00:00.000Z', traceId: 'trace-1',
  body, ...extra,
})
const bytes = (value) => typeof value === 'string' ? encoder.encode(value) : encoder.encode(JSON.stringify(value))
const decode = (value, type = 'command') => contracts.decodeMessage(bytes(value), type)
const rejects = (value, code, type = 'command') => {
  const result = decode(value, type)
  assert.equal(result.ok, false, `expected rejection of ${typeof value === 'string' ? value : JSON.stringify(value)}`)
  if (code) assert.equal(result.error.code, code)
  assert.equal('value' in result, false, 'rejection must not return a partial value')
  return result
}

test('AW03 accepts every strict command kind from the independent fixture', () => {
  for (const [kind, body] of Object.entries(fixture.bodies)) {
    const result = decode(command(kind, body, fixture.envelopeOverrides[kind] ?? {}))
    assert.equal(result.ok, true, `${kind}: ${JSON.stringify(result)}`)
    assert.equal(result.value.kind, kind)
  }
  assert.deepEqual(Object.keys(fixture.bodies).sort(), [...contracts.COMMAND_KINDS].sort())
})

test('AW03 rejects duplicate JSON keys, including escaped duplicates and nested duplicates', () => {
  const valid = JSON.stringify(command('Stop', fixture.bodies.Stop))
  rejects(valid.replace('"commandId":"cmd-1"', '"commandId":"cmd-1","commandId":"cmd-2"'), 'INVALID')
  rejects(valid.replace('"commandId":"cmd-1"', '"commandId":"cmd-1","command\\u0049d":"cmd-2"'), 'INVALID')
  rejects(valid.replace('"reason":', '"reason":"first","reason":'), 'INVALID')
  rejects('{"v":{"major":1,"minor":0,"major":1}}', 'INVALID', 'json')
  rejects('{"ext":{"__proto__":1,"__proto__":2}}', 'INVALID', 'json')
})

test('AW03 rejects ambiguous identifiers without coercion', () => {
  for (const id of fixture.ambiguousIds) {
    rejects(command('Stop', fixture.bodies.Stop, {commandId: id}), 'INVALID')
    rejects(command('Stop', fixture.bodies.Stop, {workspace: id}), 'INVALID')
    rejects(command('Stop', fixture.bodies.Stop, {traceId: id}), 'INVALID')
  }
  assert.equal(decode(command('Stop', fixture.bodies.Stop, {commandId: 'Cmd-1'})).ok, true)
  assert.equal(decode(command('Stop', fixture.bodies.Stop, {commandId: 'cmd-1'})).ok, true)
  assert.equal(decode(command('Stop', fixture.bodies.Stop, {commandId: 'a'.repeat(128)})).ok, true)
  rejects(command('Stop', fixture.bodies.Stop, {commandId: 'a'.repeat(129)}), 'INVALID')
})

test('AW03 rejects incompatible majors, unknown kinds, unknown fields and malformed JSON', () => {
  rejects(command('Stop', fixture.bodies.Stop, {v: {major: 2, minor: 0}}), 'UNSUPPORTED')
  rejects(command('Stop', fixture.bodies.Stop, {v: {major: 0, minor: 0}}), 'UNSUPPORTED')
  rejects(command('Stop', fixture.bodies.Stop, {v: {major: 1, minor: 1}}), 'UNSUPPORTED')
  rejects(command('Stop', fixture.bodies.Stop, {v: {major: 1, minor: 0.5}}), 'INVALID')
  rejects(command('Stop', fixture.bodies.Stop, {v: {major: 1, minor: -1}}), 'INVALID')
  rejects(command('Stop', fixture.bodies.Stop, {v: {major: '1', minor: 0}}), 'INVALID')
  rejects(command('Execute', {}), 'INVALID')
  rejects(command('Stop', fixture.bodies.Stop, {principal: 'admin'}), 'INVALID')
  rejects(command('Stop', {...fixture.bodies.Stop, extra: 1}), 'INVALID')
  const {traceId, ...missing} = command('Stop', fixture.bodies.Stop)
  rejects(missing, 'INVALID')
  const {reason, ...missingBody} = fixture.bodies.Stop
  rejects(command('Stop', missingBody), 'INVALID')
  rejects('{"v":', 'INVALID', 'json')
  rejects('{} {}', 'INVALID', 'json')
  rejects('\ufeff{}', 'INVALID', 'json')
  const invalidUtf8 = contracts.decodeMessage(Uint8Array.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xc3, 0x28, 0x22, 0x7d]), 'json')
  assert.equal(invalidUtf8.ok, false)
  assert.equal(invalidUtf8.error.code, 'INVALID')
  rejects('{"a":"\\ud800"}', 'INVALID', 'json')
})

test('AW03 rejects lossy uint64 values and noncanonical integers', () => {
  for (const value of fixture.lossyIntegers) rejects(command('Stop', fixture.bodies.Stop, {expectedEpoch: value}), 'INVALID')
  rejects(command('Stop', fixture.bodies.Stop, {expectedRev: 3}), 'INVALID')
  rejects(command('Stop', fixture.bodies.Stop, {expectedEpoch: 9007199254740993}), 'INVALID')
  assert.equal(decode(command('Stop', fixture.bodies.Stop, {expectedEpoch: '9223372036854775807'})).ok, true)
  rejects(command('Stop', fixture.bodies.Stop, {expectedEpoch: '9223372036854775808'}), 'INVALID')
  rejects('{"ext":{"n":9007199254740993}}', 'INVALID', 'json')
  rejects('{"ext":{"n":18446744073709551615}}', 'INVALID', 'json')
  rejects('{"ext":{"n":1.5}}', 'INVALID', 'json')
  rejects('{"ext":{"n":1e3}}', 'INVALID', 'json')
  rejects('{"ext":{"n":-0}}', 'INVALID', 'json')
  assert.equal(contracts.parseUint64('18446744073709551615'), 18446744073709551615n)
  assert.equal(contracts.parseUint64('18446744073709551616'), null)
  assert.equal(contracts.parseUint64('01'), null)
  assert.equal(contracts.parseSigned64('9223372036854775808'), null)
})

test('AW03 enforces frame, nesting and list limits and length framing', () => {
  const depth = contracts.MAX_NESTING
  const list = contracts.MAX_LIST
  rejects('['.repeat(depth + 1) + ']'.repeat(depth + 1), 'INVALID', 'json')
  assert.equal(decode('['.repeat(depth) + ']'.repeat(depth), 'json').ok, true)
  rejects(JSON.stringify(Array.from({length: list + 1}, () => 0)), 'INVALID', 'json')
  assert.equal(decode(JSON.stringify(Array.from({length: list}, () => 0)), 'json').ok, true)
  rejects('{"ext":{"s":"' + 'a'.repeat(contracts.MAX_FRAME) + '"}}', 'INVALID', 'json')
  const payload = bytes(command('Stop', fixture.bodies.Stop))
  const frame = contracts.encodeFrame(payload)
  assert.equal(frame.readUInt32BE(0), payload.length)
  assert.deepEqual(Buffer.from(contracts.decodeFrame(frame)), Buffer.from(payload))
  const oversized = Buffer.alloc(4)
  oversized.writeUInt32BE(contracts.MAX_FRAME + 1)
  assert.equal(contracts.readFrame(oversized).ok, false)
  assert.equal(contracts.readFrame(frame.subarray(0, frame.length - 1)).ok, false)
  assert.equal(contracts.decodeMessage(frame, 'command', {framed: true}).ok, true)
})

test('AW03 rejects stale revisions and epochs and leaves state unchanged', () => {
  const state = structuredClone(fixture.state)
  const before = JSON.stringify(state)
  const context = {...fixture.context}
  const stale = contracts.admit(bytes(command('Decide', fixture.bodies.Decide, {expectedRev: '2'})), state, context)
  assert.equal(stale.ok, false)
  assert.equal(stale.error.code, 'STALE')
  assert.equal(stale.error.currentRev, '3')
  const future = contracts.admit(bytes(command('Decide', fixture.bodies.Decide, {expectedRev: '4'})), state, context)
  assert.equal(future.error.code, 'STALE')
  const epoch = contracts.admit(bytes(command('Stop', fixture.bodies.Stop, {expectedEpoch: '6'})), state, context)
  assert.equal(epoch.error.code, 'STALE')
  const nullRev = contracts.admit(bytes(command('Decide', fixture.bodies.Decide, {expectedRev: null})), state, context)
  assert.equal(nullRev.error.code, 'INVALID')
  const submit = contracts.admit(bytes(command('Submit', fixture.bodies.Submit, {expectedRev: '3'})), state, context)
  assert.equal(submit.error.code, 'STALE')
  assert.equal(JSON.stringify(state), before, 'rejected commands must not update state')
  assert.equal(contracts.admit(bytes(command('Decide', fixture.bodies.Decide)), state, context).ok, true)
  assert.equal(contracts.admit(bytes(command('Stop', fixture.bodies.Stop, {expectedRev: '1'})), state, context).ok, true)
  assert.equal(contracts.admit(bytes(command('Revoke', fixture.bodies.Revoke, {expectedRev: '0'})), state, context).ok, true)
  assert.equal(contracts.admit(bytes(command('TakeOver', fixture.bodies.TakeOver, {expectedRev: null})), state, context).error.code, 'INVALID')
  assert.equal(contracts.admit(bytes(command('Verify', fixture.bodies.Verify, {expectedRev: null})), state, context).error.code, 'INVALID')
  assert.equal(contracts.admit(bytes(command('Verify', fixture.bodies.Verify)), state, context).ok, true)
  assert.equal(contracts.admit(bytes(command('Inspect', fixture.bodies.Inspect)), state, {...context, access: 'unknown'}).error.code, 'DENIED')
  assert.equal(contracts.admit(bytes(command('Inspect', fixture.bodies.Inspect)), state, {...context, access: undefined}).error.code, 'DENIED')
  assert.equal(contracts.admit(bytes(command('Inspect', fixture.bodies.Inspect)), state, {...context, readPermission: 'true'}).error.code, 'DENIED')
  assert.equal(JSON.stringify(state), before)
  assert.equal(contracts.admit(bytes(command('Submit', fixture.bodies.Submit, {expectedRev: '0'})), state, context).ok, true)
  assert.equal(contracts.admit(bytes(command('Inspect', fixture.bodies.Inspect, {expectedRev: null})), state, context).ok, true)
  const expired = contracts.admit(bytes(command('Decide', fixture.bodies.Decide, {expiresAt: context.now})), state, context)
  assert.equal(expired.error.code, 'EXPIRED')
  assert.equal(JSON.stringify(state), before)
})

test('AW03 returns the committed reply for identical retries and conflicts on changed content', () => {
  const ledger = new contracts.CommandReceiptLedger()
  const state = structuredClone(fixture.state)
  const first = contracts.admit(bytes(command('Decide', fixture.bodies.Decide)), state, fixture.context, ledger)
  assert.equal(first.ok, true)
  const reply = {...fixture.reply}
  ledger.commit(fixture.context.principal, first.command, reply)
  const retry = contracts.admit(bytes(command('Decide', fixture.bodies.Decide, {traceId: 'trace-retry'})), state, fixture.context, ledger)
  assert.equal(retry.ok, true)
  assert.equal(retry.duplicate, true)
  assert.deepEqual(retry.reply, reply)
  const changed = contracts.admit(bytes(command('Decide', {...fixture.bodies.Decide, decision: 'deny'})), state, fixture.context, ledger)
  assert.equal(changed.ok, false)
  assert.equal(changed.error.code, 'CONFLICT')
  const denied = contracts.admit(bytes(command('Decide', fixture.bodies.Decide)), state, {...fixture.context, readPermission: false}, ledger)
  assert.equal(denied.ok, false)
  assert.equal(denied.error.code, 'DENIED')
  const other = contracts.admit(bytes(command('Decide', fixture.bodies.Decide)), state, {...fixture.context, principal: 'principal-2'}, ledger)
  assert.equal(other.ok, true)
  assert.equal(other.duplicate, undefined)
  assert.equal(ledger.size, 1)
})

test('AW03 negotiates the highest common version and restricts old clients to status reads', () => {
  const server = fixture.serverHello
  const current = contracts.negotiate(fixture.clientHello, server)
  assert.equal(current.ok, true)
  assert.deepEqual(current.version, {major: 1, minor: 0})
  assert.equal(current.access, 'full')
  const old = contracts.negotiate(fixture.oldClientHello, server)
  assert.equal(old.ok, true)
  assert.equal(old.access, 'status-only')
  const state = structuredClone(fixture.state)
  const context = {...fixture.context, access: old.access}
  assert.equal(contracts.admit(bytes(command('Inspect', fixture.bodies.Inspect, {expectedRev: null})), state, context).ok, true)
  assert.equal(contracts.admit(bytes(command('Inspect', {...fixture.bodies.Inspect, projection: 'events'}, {expectedRev: null})), state, context).error.code, 'DENIED')
  assert.equal(contracts.admit(bytes(command('Inspect', {...fixture.bodies.Inspect, projection: 'snapshot'}, {expectedRev: null})), state, context).error.code, 'DENIED')
  assert.equal(contracts.admit(bytes(command('ArmStatus', fixture.bodies.ArmStatus, {expectedRev: null})), state, context).ok, true)
  for (const kind of ['Submit', 'Decide', 'Stop', 'Subscribe', 'Lookup']) {
    const denied = contracts.admit(bytes(command(kind, fixture.bodies[kind], fixture.envelopeOverrides[kind] ?? {})), state, context)
    assert.equal(denied.ok, false, kind)
    assert.equal(denied.error.code, 'DENIED', kind)
  }
  rejects(command('Inspect', {...fixture.bodies.Inspect, projection: 'anything'}), 'INVALID')
  const {optionalFeatures, requiredFeatures, ...olderHello} = fixture.oldClientHello
  assert.equal(decode(olderHello, 'hello').ok, true)
  assert.equal(contracts.negotiate(olderHello, fixture.serverHello).access, 'status-only')
  assert.equal(contracts.negotiate({...fixture.clientHello, versions: [{major: 1, minor: 0.5}]}, fixture.serverHello).ok, false)
  const incompatible = contracts.negotiate({...fixture.clientHello, versions: [{major: 2, minor: 0}]}, server)
  assert.equal(incompatible.ok, false)
  assert.equal(incompatible.error.code, 'UNSUPPORTED')
  const required = contracts.negotiate({...fixture.clientHello, requiredFeatures: ['unknown-feature']}, server)
  assert.equal(required.error.code, 'UNSUPPORTED')
  const serverRequired = contracts.negotiate(fixture.oldClientHello, {...server, requiredFeatures: ['write']})
  assert.equal(serverRequired.error.code, 'UNSUPPORTED')
  const unsupportedMinor = contracts.negotiate({...fixture.clientHello, versions: [{major: 1, minor: 0}, {major: 1, minor: 1}]}, {...server, versions: [{major: 1, minor: 0}, {major: 1, minor: 1}]})
  assert.deepEqual(unsupportedMinor.version, {major: 1, minor: 0})
  assert.deepEqual(contracts.SUPPORTED_VERSIONS, [{major: 1, minor: 0}])
  const rollback = contracts.rollbackVersion(current, [{major: 1, minor: 0}], [{major: 1, minor: 0}])
  assert.equal(rollback.ok, false)
  assert.equal(rollback.error.code, 'UNSUPPORTED')
  const synthetic = contracts.rollbackVersion({ok: true, version: {major: 1, minor: 1}, access: 'full', features: ['write'], maxFrame: 1048576},
    [...contracts.SUPPORTED_VERSIONS, {major: 1, minor: 1}], [...contracts.SUPPORTED_VERSIONS, {major: 1, minor: 1}])
  assert.equal(synthetic.ok, true)
  assert.deepEqual(synthetic.version, {major: 1, minor: 0})
  assert.equal(synthetic.access, 'status-only')
  assert.equal(contracts.rollbackVersion(current, [{major: 1, minor: 0.5}], [{major: 1, minor: 0.5}]).error.code, 'INVALID')
  assert.equal(contracts.decodeMessage(bytes(fixture.clientHello), 'hello').ok, true)
  assert.equal(contracts.decodeMessage(bytes({...fixture.clientHello, maxFrame: contracts.MAX_FRAME + 1}), 'hello').ok, false)
})

test('AW03 validates replies and events and applies events strictly by sequence', () => {
  assert.equal(decode(fixture.reply, 'reply').ok, true)
  assert.equal(decode(fixture.errorReply, 'reply').ok, true)
  rejects({...fixture.reply, error: fixture.errorReply.error}, 'INVALID', 'reply')
  const {result, ...neither} = fixture.reply
  rejects(neither, 'INVALID', 'reply')
  rejects({...fixture.errorReply, error: {...fixture.errorReply.error, code: 'OTHER'}}, 'INVALID', 'reply')
  assert.equal(decode(fixture.event, 'event').ok, true)
  rejects({...fixture.event, type: 'Invented'}, 'INVALID', 'event')
  const stream = new contracts.EventStream('ws-1', 0n)
  const event = (seq, digest = fixture.event.digest, eventId = `evt-${seq}`) => ({...fixture.event, seq: String(seq), eventId, digest})
  assert.equal(stream.apply(event(1)), 'applied')
  assert.equal(stream.apply(event(1)), 'duplicate')
  assert.equal(stream.apply(event(1, 'f'.repeat(64))), 'quarantined')
  assert.equal(stream.apply(event(3)), 'gap')
  assert.equal(stream.apply(event(2)), 'applied')
  assert.equal(stream.next, 3n)
  assert.equal(stream.apply({...event(3), workspace: 'ws-2'}), 'rejected')
})

test('AW03 computes canonical RFC 8785 digests', () => {
  const value = command('Stop', fixture.bodies.Stop)
  const canonical = contracts.canonicalJson({kind: value.kind, scope: {workspace: value.workspace, expectedEpoch: value.expectedEpoch}, body: value.body})
  assert.equal(contracts.commandDigest(value), createHash('sha256').update(canonical, 'utf8').digest('hex'))
  assert.equal(contracts.canonicalJson({b: 1, a: [true, null, 'x"\n'], '\u20ac': 'é', '\r': 2, '1': 3}), '{"\\r":2,"1":3,"a":[true,null,"x\\"\\n"],"b":1,"€":"é"}')
  assert.equal(contracts.canonicalJson({'\ufb33': 1, '\ud83d\ude00': 2}), '{"😀":2,"דּ":1}')
})

test('AW03 shared vectors agree with the TypeScript decoder', () => {
  assert.ok(vectors.cases.length >= 40)
  for (const item of vectors.cases) {
    const input = item.base64 !== undefined ? Buffer.from(item.base64, 'base64') : encoder.encode(item.input)
    let result
    if (item.op === 'negotiate') result = contracts.negotiate(JSON.parse(item.input).client, JSON.parse(item.input).server)
    else if (item.op === 'admit') result = contracts.admit(input, structuredClone(item.state), item.context)
    else if (item.op === 'frame') result = contracts.readFrame(input)
    else if (item.op === 'canonical') result = contracts.decodeMessage(input, 'json').ok ? {ok: true, canonical: contracts.canonicalJson(contracts.decodeMessage(input, 'json').value)} : {ok: false, error: {code: 'INVALID'}}
    else result = contracts.decodeMessage(input, item.type)
    assert.equal(result.ok, item.expect.ok, item.name)
    if (!item.expect.ok) assert.equal(result.error.code, item.expect.code, item.name)
    if (item.expect.access) assert.equal(result.access, item.expect.access, item.name)
    if (item.expect.canonical !== undefined) assert.equal(result.canonical, item.expect.canonical, item.name)
    if (item.expect.digest) assert.equal(contracts.commandDigest(result.value), item.expect.digest, item.name)
  }
})

test('AW03 generated decoders have no drift and the schema matches the implementation', () => {
  const output = execFileSync(process.execPath, ['packages/contracts/codegen.ts', '--check'], {encoding: 'utf8'})
  assert.match(output, /no drift/)
  const schema = JSON.parse(readFileSync('packages/contracts/v1.schema.json', 'utf8'))
  assert.deepEqual(Object.keys(schema.commands).sort(), [...contracts.COMMAND_KINDS].sort())
  for (const file of ['native/codec/src/lib.rs', 'native/binding/codec.go', 'packages/contracts/vectors.json', 'native/codec/Cargo.lock', 'native/binding/go.sum']) assert.ok(existsSync(file), file)
  const manifest = JSON.parse(readFileSync('packages/contracts/package.json', 'utf8'))
  assert.equal(manifest.name, '@zebot/contracts')
  assert.equal(manifest.private, true)
  assert.deepEqual(manifest.dependencies ?? {}, {})
})
