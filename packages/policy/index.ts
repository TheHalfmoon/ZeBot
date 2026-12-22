import {CapabilityCeiling, GrantBook, parseTime, type Grant} from './grants.ts'
import {hideSecrets, Keyring} from './keyring.ts'
import {ConnectionRegistry, isDecimal, isId, SessionTable, type CallerIdentity, type IdentityRequest, type VerifiedConnection} from './session.ts'
import {canonicalZone, resolveLocalTime} from './timezone.ts'

export {CapabilityCeiling, GrantBook} from './grants.ts'
export {hideSecrets, Keyring, isKeyReference} from './keyring.ts'
export {SessionTable, ConnectionRegistry} from './session.ts'
export {resolveLocalTime, localInstants, canonicalZone} from './timezone.ts'

type ErrorCode = 'DENIED' | 'EXPIRED' | 'STALE' | 'INVALID' | 'CONFLICT'

export interface PolicyRequest extends IdentityRequest {
  grantId?: unknown
  capability?: unknown
  operation?: unknown
  scope?: unknown
  targetPrincipal?: unknown
}

type Decision<T = unknown> =
  | ({ok: true, identity: CallerIdentity} & T)
  | {ok: false, error: {code: ErrorCode}}

export interface TransportRequest {
  kind: 'retrieve' | 'dispatch' | 'message' | 'occurrence'
  scope: string
  principal: string
}

type Transport = (request: TransportRequest) => unknown

interface Clock {
  wall: string
  monotonicMs: number
}

interface ScheduleInput {
  occurrenceId: string
  workspace?: string
  schedule: string
  zone: string
  localTime: string
  fold: number
  dueAt: string
  deadline: string
  epoch: string
  ownerKey: string
  missedPolicy: string
}

interface Occurrence extends ScheduleInput {
  workspace: string
  armedBy: string
  scope: string
  instant: string
  state: 'armed' | 'recorded' | 'missed'
}

interface Fixture {
  sessions: ConstructorParameters<typeof SessionTable>[0]
  grants: Grant[]
  nativePolicy: {allowed: {capability: string, operation: string}[]}
  keyReferences: ConstructorParameters<typeof Keyring>[0]
  clock: Clock
}

interface Options {
  fixture: Fixture
  clock?: Clock
  transport?: Transport
  checkpoint?: string
}

const deny = (code: ErrorCode = 'DENIED'): {ok: false, error: {code: ErrorCode}} => ({ok: false, error: {code}})

const REPLY_FIELDS = ['runId', 'status', 'text'] as const

export function createPolicy(options: Options) {
  const fixture = options.fixture
  const sessions = new SessionTable(fixture.sessions)
  const connections = new ConnectionRegistry(() => now())
  const grants = new GrantBook(fixture.grants)
  const ceiling = new CapabilityCeiling(fixture.nativePolicy?.allowed ?? [])
  const keyring = new Keyring(fixture.keyReferences)
  const transport: Transport = options.transport ?? (() => undefined)
  const epochs = new Map<string, bigint>()
  for (const session of fixture.sessions ?? []) {
    const current = epochs.get(session.workspace)
    const epoch = BigInt(session.epoch)
    if (current === undefined || epoch > current) epochs.set(session.workspace, epoch)
  }
  const occurrences = new Map<string, Occurrence>()
  const slots = new Map<string, string>()
  const audit: {event: string, decision: 'allow' | 'deny', code?: string}[] = []

  let wall = parseTime((options.clock ?? fixture.clock).wall)
  if (wall === null) throw Error('invalid clock')
  let monotonic = (options.clock ?? fixture.clock).monotonicMs
  let monotonicBase = monotonic
  let wallBase = wall
  let highWater = wall

  // Expiry uses the latest time observed. A wall clock moved backwards, or a
  // restart with an earlier clock, cannot make an expired authority valid again.
  function now(): number {
    const elapsed = Math.max(0, monotonic - monotonicBase)
    const effective = Math.max(wall!, wallBase + elapsed, highWater)
    if (effective > highWater) highWater = effective
    return effective
  }

  function observeWall(value: string) {
    const parsed = parseTime(value)
    if (parsed === null) throw Error('invalid clock')
    wall = parsed
    if (parsed > highWater) highWater = parsed
  }

  function record(event: string, decision: 'allow' | 'deny', code?: string) {
    audit.push(code === undefined ? {event, decision} : {event, decision, code})
  }

  function epochOf(workspace: string): string | undefined {
    return epochs.get(workspace)?.toString()
  }

  function authorize(event: string, request: PolicyRequest, connection: unknown):
    {ok: true, identity: CallerIdentity, grant: Grant, sessionPrincipal: string, sessionWorkspace: string} | {ok: false, error: {code: ErrorCode}} {
    if (request === null || typeof request !== 'object' || Array.isArray(request)) {
      record(event, 'deny', 'INVALID')
      return deny('INVALID')
    }
    const resolved = sessions.resolve(request, connections.lookup(connection), epochOf, (ref) => keyring.isUnlocked(ref))
    if (!resolved.ok) {
      record(event, 'deny', 'DENIED')
      return deny()
    }
    const epoch = epochOf(resolved.session.workspace)!
    const checked = grants.check(request, resolved.session, now(), epoch, ceiling)
    if (!checked.ok) {
      record(event, 'deny', checked.code)
      return deny(checked.code)
    }
    return {
      ok: true, identity: resolved.identity, grant: checked.grant,
      sessionPrincipal: resolved.session.principal, sessionWorkspace: resolved.session.workspace,
    }
  }

  function call(kind: TransportRequest['kind'], grant: Grant, principal: string): unknown {
    return transport({kind, scope: grant.scope, principal})
  }

  function projectReply(value: unknown) {
    const reply: Record<string, string> = {}
    if (value && typeof value === 'object') {
      for (const field of REPLY_FIELDS) {
        const item = (value as Record<string, unknown>)[field]
        if (typeof item === 'string') reply[field] = hideSecrets(item)
      }
    }
    return reply
  }

  const api = {
    // Called by the bridge after it has verified the peer. The returned object
    // is the only accepted proof of the authenticated principal and channel.
    openConnection(peer: {principal: unknown, channel: unknown} | null | undefined): VerifiedConnection | null {
      if (!sessions.bridgeOpen || !peer || typeof peer !== 'object') return null
      if (!sessions.find(String(peer.principal)).some((session) => session.channel === peer.channel)) return null
      return connections.issue(peer.principal, peer.channel)
    },

    retrieve(request: PolicyRequest, connection?: unknown): Decision<{result: unknown}> {
      const allowed = authorize('retrieve', request, connection)
      if (!allowed.ok) return allowed
      const result = call('retrieve', allowed.grant, allowed.sessionPrincipal)
      record('retrieve', 'allow')
      return {ok: true, identity: allowed.identity, result}
    },

    dispatch(request: PolicyRequest, connection?: unknown): Decision<{result: unknown}> {
      const allowed = authorize('dispatch', request, connection)
      if (!allowed.ok) return allowed
      const result = call('dispatch', allowed.grant, allowed.sessionPrincipal)
      record('dispatch', 'allow')
      return {ok: true, identity: allowed.identity, result}
    },

    sendMessage(request: PolicyRequest, _message: {text: string}, connection?: unknown): Decision<{reply: Record<string, string>}> {
      const allowed = authorize('message', request, connection)
      if (!allowed.ok) return allowed
      const reply = projectReply(call('message', allowed.grant, allowed.sessionPrincipal))
      record('message', 'allow')
      return {ok: true, identity: allowed.identity, reply}
    },

    delegate(request: PolicyRequest, child: {child: unknown, units: unknown, scope: unknown, capability: unknown, operation: unknown}, connection?: unknown):
      Decision<{grant: Grant & {scopes: string[]}}> {
      const allowed = authorize('delegate', request, connection)
      if (!allowed.ok) return allowed
      if (child === null || typeof child !== 'object') {
        record('delegate', 'deny', 'INVALID')
        return deny('INVALID')
      }
      const childSession = typeof child.child === 'string'
        ? sessions.find(child.child).find((session) => session.workspace === allowed.sessionWorkspace)
        : undefined
      const reserved = grants.reserve(allowed.grant, child, ceiling, now(), epochOf(allowed.sessionWorkspace)!, childSession)
      if (!reserved.ok) {
        record('delegate', 'deny', reserved.code)
        return deny(reserved.code)
      }
      record('delegate', 'allow')
      return {ok: true, identity: allowed.identity, grant: {...reserved.grant, scopes: [reserved.grant.scope]}}
    },

    reservedUnits(parentId: string): string {
      return grants.reservedUnits(parentId)
    },

    keyReference(request: PolicyRequest, ref: unknown, connection?: unknown): {ok: true, value: {ref: string}} | {ok: false, error: {code: ErrorCode}} {
      const allowed = authorize('keyReference', request, connection)
      if (!allowed.ok) return allowed
      const found = keyring.lookup(ref, allowed.sessionPrincipal)
      record('keyReference', found.ok ? 'allow' : 'deny', found.ok ? undefined : 'DENIED')
      return found
    },

    describeKey(text: string): string {
      return hideSecrets(String(text))
    },

    revokeEpoch(workspace: string): string | undefined {
      const current = epochs.get(workspace)
      if (current === undefined) return undefined
      const next = current + 1n
      epochs.set(workspace, next)
      grants.revokeForEpoch(workspace, next.toString())
      record('revokeEpoch', 'allow')
      return next.toString()
    },

    arm(input: ScheduleInput, request: PolicyRequest, connection?: unknown): {ok: true} | {ok: false, error: {code: ErrorCode}} {
      const allowed = authorize('arm', request, connection)
      if (!allowed.ok) return allowed
      if (allowed.grant.capability !== 'schedule' || allowed.grant.operation !== 'arm') return deny()
      if (input === null || typeof input !== 'object') return deny('INVALID')
      if (!isId(input.occurrenceId) || !isId(input.schedule) || !isId(input.ownerKey) || !isDecimal(input.epoch) ||
        typeof input.zone !== 'string' || typeof input.localTime !== 'string' || (input.fold !== 0 && input.fold !== 1)) {
        return deny('INVALID')
      }
      if (input.workspace !== undefined && input.workspace !== allowed.sessionWorkspace) return deny()
      if (input.epoch !== epochOf(allowed.sessionWorkspace)) return deny('STALE')
      const due = parseTime(input.dueAt)
      const deadline = parseTime(input.deadline)
      if (due === null || deadline === null || deadline <= due) return deny('INVALID')
      const zone = canonicalZone(input.zone)
      if (zone === null) return deny('INVALID')
      const resolved = resolveLocalTime(zone, input.localTime, input.fold)
      if (resolved === null || resolved !== due) return deny('INVALID')
      if (occurrences.has(input.occurrenceId)) return deny('CONFLICT')
      // The slot is the schedule and the original civil time. The zone is left
      // out so that a zone edit cannot create a second copy of a consumed slot.
      // A repeated local time during a fold is resolved once, at its first instant.
      if (input.fold !== 0) return deny('INVALID')
      const slot = [allowed.sessionWorkspace, input.schedule, input.localTime].join('\u0000')
      if (slots.has(slot)) return deny('CONFLICT')
      occurrences.set(input.occurrenceId, {
        ...input, zone, workspace: allowed.sessionWorkspace, armedBy: allowed.sessionPrincipal, scope: allowed.grant.scope,
        instant: new Date(resolved).toISOString(), state: 'armed',
      })
      slots.set(slot, input.occurrenceId)
      record('arm', 'allow')
      return {ok: true}
    },

    runOccurrence(occurrenceId: string, owner: {epoch: string, ownerKey: string}, request: PolicyRequest, connection?: unknown):
      {ok: boolean, state: string, executed: boolean, error?: {code: ErrorCode}} {
      const allowed = authorize('occurrence', request, connection)
      if (!allowed.ok) return {ok: false, state: 'denied', executed: false, error: allowed.error}
      if (allowed.grant.capability !== 'schedule' || allowed.grant.operation !== 'run') {
        return {ok: false, state: 'denied', executed: false, error: {code: 'DENIED'}}
      }
      const occurrence = occurrences.get(occurrenceId)
      if (!occurrence) return {ok: false, state: 'unknown', executed: false, error: {code: 'DENIED'}}
      if (owner === null || typeof owner !== 'object' || occurrence.workspace !== allowed.sessionWorkspace ||
        occurrence.armedBy !== allowed.sessionPrincipal || occurrence.scope !== allowed.grant.scope || !isDecimal(owner.epoch) ||
        owner.epoch !== occurrence.epoch || owner.ownerKey !== occurrence.ownerKey ||
        owner.epoch !== epochOf(occurrence.workspace)) {
        record('occurrence', 'deny', 'STALE')
        return {ok: false, state: occurrence.state, executed: false, error: {code: 'STALE'}}
      }
      if (occurrence.state === 'recorded') return {ok: true, state: 'recorded', executed: false}
      if (occurrence.state === 'missed') return {ok: true, state: 'missed', executed: false}
      const time = now()
      if (time >= parseTime(occurrence.deadline)!) {
        occurrence.state = 'missed'
        record('occurrence', 'deny', 'EXPIRED')
        return {ok: true, state: 'missed', executed: false}
      }
      if (time < parseTime(occurrence.dueAt)!) return {ok: false, state: 'armed', executed: false, error: {code: 'DENIED'}}
      occurrence.state = 'recorded'
      transport({kind: 'occurrence', scope: occurrence.schedule, principal: occurrence.ownerKey})
      record('occurrence', 'allow')
      return {ok: true, state: 'recorded', executed: true}
    },

    occurrenceCount(occurrenceId: string): number {
      return occurrences.get(occurrenceId)?.state === 'recorded' ? 1 : 0
    },

    occurrence(occurrenceId: string): Occurrence | undefined {
      const occurrence = occurrences.get(occurrenceId)
      return occurrence ? {...occurrence} : undefined
    },

    setWallClock(value: string): void {
      observeWall(value)
    },

    advanceMonotonic(ms: number): void {
      if (Number.isFinite(ms) && ms >= 0) monotonic += ms
    },

    rollback(): {bridgeEnabled: boolean, revokedGenerations: number} {
      const revokedGenerations = sessions.revokeNewGenerations()
      record('rollback', 'allow')
      return {bridgeEnabled: sessions.bridgeEnabled, revokedGenerations}
    },

    logs() {
      return audit.map((entry) => ({...entry}))
    },

    snapshot() {
      return {
        keys: keyring.list(),
        epochs: [...epochs.entries()].map(([workspace, epoch]) => [workspace, epoch.toString()]),
        occurrences: [...occurrences.values()].map((occurrence) => ({...occurrence})),
      }
    },

    checkpoint(): string {
      return JSON.stringify({
        sessions: sessions.exportState(),
        grants: grants.exportState(),
        epochs: [...epochs.entries()].map(([workspace, epoch]) => [workspace, epoch.toString()]),
        occurrences: [...occurrences.values()],
        slots: [...slots.entries()],
        highWater,
        bridgeEnabled: sessions.bridgeEnabled,
      })
    },
  }

  // Request-facing methods only. Code that handles untrusted callers receives
  // this object, which cannot open connections or change administrative state.
  const client = Object.freeze({
    retrieve: api.retrieve,
    dispatch: api.dispatch,
    sendMessage: api.sendMessage,
    delegate: api.delegate,
    keyReference: api.keyReference,
    arm: api.arm,
    runOccurrence: api.runOccurrence,
  })
  const gate = Object.assign(api, {client, closeConnection: (connection: unknown) => connections.close(connection)})

  if (options.checkpoint !== undefined) {
    const saved = JSON.parse(options.checkpoint)
    sessions.importState(saved.sessions ?? {})
    grants.importState(saved.grants)
    epochs.clear()
    for (const [workspace, epoch] of saved.epochs) epochs.set(workspace, BigInt(epoch))
    for (const occurrence of saved.occurrences) occurrences.set(occurrence.occurrenceId, {...occurrence})
    for (const [slot, id] of saved.slots) slots.set(slot, id)
    if (typeof saved.highWater === 'number' && saved.highWater > highWater) highWater = saved.highWater
  }

  return gate
}

export type PolicyGate = ReturnType<typeof createPolicy>

/** Factory used by the generated composition in apps/owner/features.generated.ts. */
export function factory() {
  return createPolicy
}
