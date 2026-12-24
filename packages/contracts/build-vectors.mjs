// Builds packages/contracts/vectors.json. Expected outcomes are stated here from contracts.md.
import {readFileSync, writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const fixture = JSON.parse(readFileSync('fixtures/W03.json', 'utf8'))
const {limits} = JSON.parse(readFileSync('packages/contracts/v1.schema.json', 'utf8'))
const command = (kind, body = fixture.bodies[kind], extra = {}) => ({
  v: {major: 1, minor: 0}, kind, commandId: 'cmd-1', workspace: 'ws-1', expectedEpoch: '7', expectedRev: '3',
  expiresAt: '2026-12-21T12:00:00.000Z', traceId: 'trace-1', body, ...(fixture.envelopeOverrides[kind] ?? {}), ...extra,
})
const text = value => typeof value === 'string' ? value : JSON.stringify(value)
const ok = {ok: true}
const bad = code => ({ok: false, code})
const cases = []
const add = (name, op, input, expect, extra = {}) => cases.push({name, op, ...(typeof input === 'object' && input !== null && 'base64' in input ? input : {input: text(input)}), expect, ...extra})

const sortKeys = value => Array.isArray(value) ? value.map(sortKeys) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sortKeys(value[key])])) : value
const digest = value => createHash('sha256').update(JSON.stringify(sortKeys({body: value.body, kind: value.kind, scope: {expectedEpoch: value.expectedEpoch, workspace: value.workspace}}))).digest('hex')

for (const kind of Object.keys(fixture.bodies)) add(`command ${kind}`, 'decode', command(kind), ok, {type: 'command'})
add('stop digest', 'decode', command('Stop'), {...ok, digest: digest(command('Stop'))}, {type: 'command'})

const stop = JSON.stringify(command('Stop'))
add('duplicate top-level key', 'decode', stop.replace('"commandId":"cmd-1"', '"commandId":"cmd-1","commandId":"cmd-2"'), bad('INVALID'), {type: 'command'})
add('escaped duplicate key', 'decode', stop.replace('"commandId":"cmd-1"', '"commandId":"cmd-1","command\\u0049d":"cmd-2"'), bad('INVALID'), {type: 'command'})
add('nested duplicate key', 'decode', stop.replace('"reason":', '"reason":"x","reason":'), bad('INVALID'), {type: 'command'})
add('duplicate key in extension', 'decode', '{"ext":{"a":1,"a":1}}', bad('INVALID'), {type: 'json'})
for (const id of ['', ' cmd-1', 'cmd/1', 'cmd.1', 'ｃｍｄ', 'cmd-١', 'a'.repeat(129)]) add(`ambiguous commandId ${JSON.stringify(id)}`, 'decode', command('Stop', undefined, {commandId: id}), bad('INVALID'), {type: 'command'})
add('numeric commandId', 'decode', command('Stop', undefined, {commandId: 12}), bad('INVALID'), {type: 'command'})
add('case-sensitive identifier', 'decode', command('Stop', undefined, {commandId: 'CMD-1'}), ok, {type: 'command'})
add('unknown major', 'decode', command('Stop', undefined, {v: {major: 2, minor: 0}}), bad('UNSUPPORTED'), {type: 'command'})
add('major zero', 'decode', command('Stop', undefined, {v: {major: 0, minor: 0}}), bad('UNSUPPORTED'), {type: 'command'})
add('unsupported minor of major 1', 'decode', command('Stop', undefined, {v: {major: 1, minor: 3}}), bad('UNSUPPORTED'), {type: 'command'})
add('fractional minor', 'decode', command('Stop', undefined, {v: {major: 1, minor: 0.5}}), bad('INVALID'), {type: 'command'})
add('inspect with unknown projection', 'decode', command('Inspect', {...fixture.bodies.Inspect, projection: 'anything'}), bad('INVALID'), {type: 'command'})
add('hello without feature lists', 'decode', {versions: [{major: 1, minor: 0}], maxFrame: 65536, lastCursor: null}, ok, {type: 'hello'})
add('string major', 'decode', command('Stop', undefined, {v: {major: '1', minor: 0}}), bad('INVALID'), {type: 'command'})
add('unknown kind', 'decode', command('Execute', {}), bad('INVALID'), {type: 'command'})
add('unknown envelope field', 'decode', command('Stop', undefined, {principal: 'admin'}), bad('INVALID'), {type: 'command'})
add('unknown body field', 'decode', command('Stop', {...fixture.bodies.Stop, extra: true}), bad('INVALID'), {type: 'command'})
add('missing body field', 'decode', command('Stop', {run: 'run-1', controller: 'controller-1'}), bad('INVALID'), {type: 'command'})
add('extension preserved', 'decode', command('Stop', undefined, {ext: {'future-field': 'x'}}), ok, {type: 'command'})
add('ambiguous extension key', 'decode', command('Stop', undefined, {ext: {'future field': 'x'}}), bad('INVALID'), {type: 'command'})
for (const value of ['01', '-1', '+1', '1.0', '9223372036854775808', '18446744073709551615']) add(`noncanonical epoch ${value}`, 'decode', command('Stop', undefined, {expectedEpoch: value}), bad('INVALID'), {type: 'command'})
add('numeric epoch', 'decode', command('Stop', undefined, {expectedEpoch: 7}), bad('INVALID'), {type: 'command'})
add('maximum signed-64 epoch', 'decode', command('Stop', undefined, {expectedEpoch: '9223372036854775807'}), ok, {type: 'command'})
add('lossy uint64 number', 'decode', '{"ext":{"n":9007199254740993}}', bad('INVALID'), {type: 'json'})
add('uint64 maximum as number', 'decode', '{"ext":{"n":18446744073709551615}}', bad('INVALID'), {type: 'json'})
add('fraction', 'decode', '{"ext":{"n":1.5}}', bad('INVALID'), {type: 'json'})
add('exponent', 'decode', '{"ext":{"n":1e3}}', bad('INVALID'), {type: 'json'})
add('negative zero', 'decode', '{"ext":{"n":-0}}', bad('INVALID'), {type: 'json'})
add('safe integer', 'decode', '{"ext":{"n":9007199254740991}}', ok, {type: 'json'})
add(`nesting ${limits.maxNesting}`, 'decode', '['.repeat(limits.maxNesting) + ']'.repeat(limits.maxNesting), ok, {type: 'json'})
add(`nesting ${limits.maxNesting + 1}`, 'decode', '['.repeat(limits.maxNesting + 1) + ']'.repeat(limits.maxNesting + 1), bad('INVALID'), {type: 'json'})
add(`list ${limits.maxList}`, 'decode', JSON.stringify(Array(limits.maxList).fill(0)), ok, {type: 'json'})
add(`list ${limits.maxList + 1}`, 'decode', JSON.stringify(Array(limits.maxList + 1).fill(0)), bad('INVALID'), {type: 'json'})
add('invalid UTF-8', 'decode', {base64: Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x22, 0xc3, 0x28, 0x22, 0x7d]).toString('base64')}, bad('INVALID'), {type: 'json'})
add('byte order mark', 'decode', '\ufeff{}', bad('INVALID'), {type: 'json'})
add('unpaired surrogate', 'decode', '{"a":"\\ud800"}', bad('INVALID'), {type: 'json'})
add('trailing content', 'decode', '{} {}', bad('INVALID'), {type: 'json'})
add('invalid calendar day', 'decode', command('Stop', undefined, {expiresAt: '2026-02-30T12:00:00.000Z'}), bad('INVALID'), {type: 'command'})
add('timestamp without milliseconds', 'decode', command('Stop', undefined, {expiresAt: '2026-12-21T12:00:00Z'}), bad('INVALID'), {type: 'command'})
add('lookup carries result fields', 'decode', command('Lookup', {...fixture.bodies.Lookup, disposition: 'verified'}), bad('INVALID'), {type: 'command'})
add('window end before start', 'decode', command('PrepareArm', {...fixture.bodies.PrepareArm, window: {start: '2026-12-22T07:00:00.000Z', end: '2026-12-22T06:00:00.000Z'}}), bad('INVALID'), {type: 'command'})
const inspectLimit = Number(JSON.parse(readFileSync('packages/contracts/v1.schema.json', 'utf8')).commands.Inspect.limit.max)
add(`inspect limit above ${inspectLimit}`, 'decode', command('Inspect', {...fixture.bodies.Inspect, limit: String(inspectLimit + 1)}), bad('INVALID'), {type: 'command'})
add(`hello frame above ${limits.maxFrame}`, 'decode', {...fixture.clientHello, maxFrame: limits.maxFrame + 1}, bad('INVALID'), {type: 'hello'})

add('reply with result', 'decode', fixture.reply, ok, {type: 'reply'})
add('reply with error', 'decode', fixture.errorReply, ok, {type: 'reply'})
add('reply with result and error', 'decode', {...fixture.reply, error: fixture.errorReply.error}, bad('INVALID'), {type: 'reply'})
add('reply with unknown error code', 'decode', {...fixture.errorReply, error: {...fixture.errorReply.error, code: 'OTHER'}}, bad('INVALID'), {type: 'reply'})
add('event', 'decode', fixture.event, ok, {type: 'event'})
add('event with unknown type', 'decode', {...fixture.event, type: 'Invented'}, bad('INVALID'), {type: 'event'})
add('hello', 'decode', fixture.clientHello, ok, {type: 'hello'})
add('negotiate current client', 'negotiate', {client: fixture.clientHello, server: fixture.serverHello}, {...ok, access: 'full'})
add('negotiate old client without optional features', 'negotiate', {client: fixture.oldClientHello, server: fixture.serverHello}, {...ok, access: 'status-only'})
add('negotiate incompatible major', 'negotiate', {client: {...fixture.clientHello, versions: [{major: 2, minor: 0}]}, server: fixture.serverHello}, bad('UNSUPPORTED'))
add('negotiate unknown required feature', 'negotiate', {client: {...fixture.clientHello, requiredFeatures: ['unknown-feature']}, server: fixture.serverHello}, bad('UNSUPPORTED'))
add('negotiate server requires write', 'negotiate', {client: fixture.oldClientHello, server: {...fixture.serverHello, requiredFeatures: ['write']}}, bad('UNSUPPORTED'))
add('negotiate hello without feature lists', 'negotiate', {client: {versions: [{major: 1, minor: 0}], maxFrame: 65536, lastCursor: null}, server: fixture.serverHello}, {...ok, access: 'status-only'})
add('negotiate unsupported minor', 'negotiate', {client: {...fixture.clientHello, versions: [{major: 1, minor: 1}]}, server: {...fixture.serverHello, versions: [{major: 1, minor: 1}]}}, bad('UNSUPPORTED'))
add('negotiate fractional minor', 'negotiate', {client: {...fixture.clientHello, versions: [{major: 1, minor: 0.5}]}, server: fixture.serverHello}, bad('INVALID'))

const state = fixture.state
const context = fixture.context
const admit = (name, value, expect, ctx = context) => add(name, 'admit', value, expect, {state, context: ctx})
admit('admit decide at current revision', command('Decide'), ok)
admit('reject stale revision', command('Decide', undefined, {expectedRev: '2'}), bad('STALE'))
admit('reject future revision', command('Decide', undefined, {expectedRev: '4'}), bad('STALE'))
admit('reject stale epoch', command('Stop', undefined, {expectedEpoch: '6'}), bad('STALE'))
admit('reject mutation without revision', command('Decide', undefined, {expectedRev: null}), bad('INVALID'))
admit('stop ignores stale revision', command('Stop', undefined, {expectedRev: '1'}), ok)
admit('submit starts at revision zero', command('Submit'), ok)
admit('submit at another revision', command('Submit', undefined, {expectedRev: '3'}), bad('STALE'))
admit('read with null revision', command('Inspect'), ok)
admit('expired command', command('Decide', undefined, {expiresAt: context.now}), bad('EXPIRED'))
admit('other workspace', command('Decide', undefined, {workspace: 'ws-2'}), bad('DENIED'))
admit('old client reads status', command('Inspect'), ok, {...context, access: 'status-only'})
admit('old client reads arming status', command('ArmStatus'), ok, {...context, access: 'status-only'})
admit('old client cannot decide', command('Decide'), bad('DENIED'), {...context, access: 'status-only'})
admit('old client cannot stop', command('Stop'), bad('DENIED'), {...context, access: 'status-only'})
admit('revoked read permission', command('Inspect'), bad('DENIED'), {...context, readPermission: false})
admit('string read permission', command('Inspect'), bad('DENIED'), {...context, readPermission: 'true'})
admit('old client cannot inspect events', command('Inspect', {...fixture.bodies.Inspect, projection: 'events'}), bad('DENIED'), {...context, access: 'status-only'})
admit('missing session access', command('Inspect'), bad('DENIED'), {principal: context.principal, now: context.now, readPermission: true})
admit('unknown session access', command('Inspect'), bad('DENIED'), {...context, access: 'everything'})
admit('verify without revision', command('Verify', undefined, {expectedRev: null}), bad('INVALID'))
admit('verify at current revision', command('Verify'), ok)
admit('stop without revision', command('Stop', undefined, {expectedRev: null}), bad('INVALID'))
admit('takeover ignores stale revision', command('TakeOver', undefined, {expectedRev: '1'}), ok)

const frame = (payload) => {
  const body = Buffer.from(payload)
  const header = Buffer.alloc(4)
  header.writeUInt32BE(body.length)
  return {base64: Buffer.concat([header, body]).toString('base64')}
}
add('framed command', 'frame', frame(stop), ok)
const oversized = Buffer.alloc(4)
oversized.writeUInt32BE(limits.maxFrame + 1)
add('oversized frame length', 'frame', {base64: oversized.toString('base64')}, bad('INVALID'))
add('truncated frame', 'frame', {base64: Buffer.from([0x00, 0x00, 0x00, 0x05, 0x7b]).toString('base64')}, bad('INVALID'))

add('canonical key order', 'canonical', '{"b":1,"a":[true,null,"x\\"\\n"],"\\u20ac":"é","\\r":2,"1":3}', {...ok, canonical: '{"\\r":2,"1":3,"a":[true,null,"x\\"\\n"],"b":1,"€":"é"}'})
add('canonical UTF-16 order', 'canonical', '{"\\ufb33":1,"\\ud83d\\ude00":2}', {...ok, canonical: '{"😀":2,"דּ":1}'})
add('canonical control escapes', 'canonical', '{"k":"\\u0001\\b\\f\\t\\/"}', {...ok, canonical: '{"k":"\\u0001\\b\\f\\t/"}'})

writeFileSync('packages/contracts/vectors.json', JSON.stringify({
  description: 'Shared W03 vectors for the TypeScript, Rust and Go decoders. Expected outcomes follow docs/zebot/master-plan-v2/contracts.md.',
  cases,
}, null, 2) + '\n')
console.log(`${cases.length} vectors`)
