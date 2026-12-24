// Grants are deny-by-default. A request is allowed only when an active grant,
// the native capability ceiling and every bound identity field agree.

import {isDecimal, isId, type SessionRecord} from './session.ts'

export interface Grant {
  id: string
  principal: string
  subject: string
  workspace: string
  bot: string
  botRevision: string
  account: string
  capability: string
  operation: string
  scope: string
  version: string
  epoch: string
  startsAt: string
  expiresAt: string
  state: 'proposed' | 'active' | 'consumed' | 'expired' | 'revoked'
  budget?: string
  parent?: string
  source?: string
  delegatedTo?: string
  children?: string[]
}

export interface CapabilityRule {
  capability: string
  operation: string
}

export interface GrantRequest {
  grantId?: unknown
  capability?: unknown
  operation?: unknown
  scope?: unknown
  subject?: unknown
  targetPrincipal?: unknown
}

export type GrantCheck =
  | {ok: true, grant: Grant}
  | {ok: false, code: 'DENIED' | 'EXPIRED' | 'STALE'}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

export function parseTime(value: unknown): number | null {
  if (typeof value !== 'string' || !TIME.test(value)) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) return null
  return parsed
}

// The native policy ceiling lists the capability and operation pairs that any
// grant may use. Pairs outside the list are refused even when a grant names them.
export class CapabilityCeiling {
  private readonly allowed = new Set<string>()

  constructor(rules: CapabilityRule[] = []) {
    for (const rule of rules) this.allowed.add(`${rule.capability}\u0000${rule.operation}`)
  }

  permits(capability: unknown, operation: unknown): boolean {
    return typeof capability === 'string' && typeof operation === 'string' &&
      this.allowed.has(`${capability}\u0000${operation}`)
  }
}

export class GrantBook {
  private readonly grants = new Map<string, Grant>()
  private readonly reserved = new Map<string, bigint>()
  private readonly children = new Map<string, Set<string>>()

  constructor(grants: Grant[] = []) {
    for (const grant of grants) {
      if (!isId(grant.id) || this.grants.has(grant.id)) throw Error('invalid or duplicate grant')
      this.grants.set(grant.id, {...grant})
    }
  }

  get(id: string): Grant | undefined {
    return this.grants.get(id)
  }

  check(request: GrantRequest, session: SessionRecord, now: number, currentEpoch: string,
    ceiling: CapabilityCeiling): GrantCheck {
    if (!isId(request.grantId)) return {ok: false, code: 'DENIED'}
    const grant = this.grants.get(request.grantId)
    if (!grant) return {ok: false, code: 'DENIED'}
    if (!ceiling.permits(request.capability, request.operation)) return {ok: false, code: 'DENIED'}
    if (grant.capability !== request.capability || grant.operation !== request.operation ||
      grant.scope !== request.scope) return {ok: false, code: 'DENIED'}
    if (request.targetPrincipal !== undefined && request.targetPrincipal !== session.principal) return {ok: false, code: 'DENIED'}
    const holder = grant.delegatedTo ?? grant.principal
    if (holder !== session.principal || grant.subject !== session.subject || request.subject !== grant.subject ||
      grant.workspace !== session.workspace || grant.bot !== session.bot ||
      grant.botRevision !== session.botRevision || grant.account !== session.account) return {ok: false, code: 'DENIED'}
    if (grant.state === 'revoked' || grant.state === 'proposed' || grant.state === 'consumed') return {ok: false, code: 'DENIED'}
    if (grant.epoch !== currentEpoch) return {ok: false, code: 'STALE'}
    const start = parseTime(grant.startsAt)
    const end = parseTime(grant.expiresAt)
    if (start === null || end === null || end <= start) return {ok: false, code: 'DENIED'}
    if (grant.state === 'expired' || now >= end) return {ok: false, code: 'EXPIRED'}
    if (now < start) return {ok: false, code: 'DENIED'}
    if (grant.parent !== undefined) {
      const parent = this.grants.get(grant.parent)
      if (!parent || parent.state !== 'active' || parent.epoch !== currentEpoch) return {ok: false, code: 'DENIED'}
      const parentEnd = parseTime(parent.expiresAt)
      if (parentEnd === null || now >= parentEnd) return {ok: false, code: 'EXPIRED'}
    }
    if (grant.source !== undefined) {
      const source = this.grants.get(grant.source)
      if (!source || source.state !== 'active' || source.epoch !== currentEpoch) return {ok: false, code: 'DENIED'}
      const sourceEnd = parseTime(source.expiresAt)
      if (sourceEnd === null || now >= sourceEnd) return {ok: false, code: 'EXPIRED'}
    }
    return {ok: true, grant}
  }

  private live(grant: Grant, now: number, currentEpoch: string): boolean {
    const start = parseTime(grant.startsAt)
    const end = parseTime(grant.expiresAt)
    return grant.state === 'active' && grant.epoch === currentEpoch && start !== null && end !== null &&
      now >= start && now < end && grant.parent === undefined
  }

  // The authority a principal may pass on: an active grant it holds directly
  // for the same capability, operation and scope.
  sourceAuthority(parent: Grant, capability: unknown, operation: unknown, now: number, currentEpoch: string): Grant | undefined {
    for (const grant of this.grants.values()) {
      if (grant.principal === parent.principal && grant.delegatedTo === undefined &&
        grant.workspace === parent.workspace && grant.subject === parent.subject &&
        grant.bot === parent.bot && grant.botRevision === parent.botRevision && grant.account === parent.account &&
        grant.scope === parent.scope && grant.capability === capability && grant.operation === operation &&
        this.live(grant, now, currentEpoch)) return grant
    }
    return undefined
  }

  // Reservation is synchronous, so concurrent child requests cannot both
  // observe the same remaining budget.
  reserve(parent: Grant, child: {child: unknown, units: unknown, scope: unknown, capability: unknown, operation: unknown},
    ceiling: CapabilityCeiling, now: number, currentEpoch: string,
    childSession: SessionRecord | undefined): {ok: true, grant: Grant} | {ok: false, code: 'DENIED'} {
    if (parent.capability !== 'delegation' || parent.operation !== 'reserve' || !isDecimal(parent.budget)) return {ok: false, code: 'DENIED'}
    if (!isId(child.child) || !isDecimal(child.units) || BigInt(child.units) === 0n) return {ok: false, code: 'DENIED'}
    if (child.child === parent.principal) return {ok: false, code: 'DENIED'}
    if (!Array.isArray(parent.children) || !parent.children.includes(child.child)) return {ok: false, code: 'DENIED'}
    if (!childSession || childSession.principal !== child.child || childSession.workspace !== parent.workspace ||
      childSession.epoch !== currentEpoch || childSession.profileUnlocked !== true) return {ok: false, code: 'DENIED'}
    if (child.scope !== parent.scope || !ceiling.permits(child.capability, child.operation)) return {ok: false, code: 'DENIED'}
    if (child.capability === 'delegation') return {ok: false, code: 'DENIED'}
    const source = this.sourceAuthority(parent, child.capability, child.operation, now, currentEpoch)
    if (!source) return {ok: false, code: 'DENIED'}
    const used = this.children.get(parent.id) ?? new Set<string>()
    if (used.has(child.child) || used.size >= 16) return {ok: false, code: 'DENIED'}
    let active = 0
    for (const grant of this.grants.values()) {
      if (grant.parent === parent.id && grant.state === 'active' && (parseTime(grant.expiresAt) ?? 0) > now) active++
    }
    if (active >= 4) return {ok: false, code: 'DENIED'}
    const total = (this.reserved.get(parent.id) ?? 0n) + BigInt(child.units)
    if (total > BigInt(parent.budget)) return {ok: false, code: 'DENIED'}
    const id = `delegated-${parent.id}-${child.child}`
    const expiry = Math.min(parseTime(parent.expiresAt)!, parseTime(source.expiresAt)!)
    const grant: Grant = {
      id,
      principal: childSession.principal,
      subject: childSession.subject,
      workspace: childSession.workspace,
      bot: childSession.bot,
      botRevision: childSession.botRevision,
      account: childSession.account,
      capability: child.capability as string,
      operation: child.operation as string,
      scope: parent.scope,
      version: parent.version,
      epoch: parent.epoch,
      startsAt: new Date(Math.max(now, parseTime(parent.startsAt) ?? now, parseTime(source.startsAt) ?? now)).toISOString(),
      expiresAt: new Date(expiry).toISOString(),
      source: source.id,
      state: 'active',
      budget: child.units,
      parent: parent.id,
      delegatedTo: child.child,
    }
    this.grants.set(id, grant)
    this.reserved.set(parent.id, total)
    used.add(child.child)
    this.children.set(parent.id, used)
    return {ok: true, grant: {...grant}}
  }

  reservedUnits(parentId: string): string {
    return (this.reserved.get(parentId) ?? 0n).toString()
  }

  revokeForEpoch(workspace: string, epoch: string): void {
    for (const grant of this.grants.values()) {
      if (grant.workspace === workspace && grant.epoch !== epoch) grant.state = 'revoked'
    }
  }

  exportState() {
    return {
      grants: [...this.grants.values()],
      reserved: [...this.reserved.entries()].map(([id, units]) => [id, units.toString()]),
      children: [...this.children.entries()].map(([id, set]) => [id, [...set]]),
    }
  }

  importState(state: ReturnType<GrantBook['exportState']>) {
    this.grants.clear()
    for (const grant of state.grants) this.grants.set(grant.id, {...grant})
    this.reserved.clear()
    for (const [id, units] of state.reserved) this.reserved.set(id as string, BigInt(units as string))
    this.children.clear()
    for (const [id, set] of state.children) this.children.set(id as string, new Set(set as string[]))
  }
}
