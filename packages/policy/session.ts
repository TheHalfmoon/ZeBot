// Caller identity comes from the authenticated session. Handles, display names
// and fields supplied in a request never establish identity on their own.

export interface SessionRecord {
  handle: string
  principal: string
  displayName: string
  workspace: string
  bot: string
  botRevision: string
  account: string
  subject: string
  osAccount: string
  applicationKeyRef: string
  profileUnlocked: boolean
  epoch: string
  generation: string
  channel: string
}

export interface CallerIdentity {
  principal: string
  workspace: string
  bot: string
  botRevision: string
  account: string
}

export interface IdentityRequest {
  handle?: unknown
  authenticatedPrincipal?: unknown
  channel?: unknown
  workspace?: unknown
  bot?: unknown
  botRevision?: unknown
  account?: unknown
  subject?: unknown
  epoch?: unknown
  displayName?: unknown
}

const ID = /^[A-Za-z0-9_-]{1,128}$/
const DECIMAL = /^(0|[1-9][0-9]{0,18})$/

export function isId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value)
}

export function isDecimal(value: unknown): value is string {
  return typeof value === 'string' && DECIMAL.test(value) && BigInt(value) <= 9223372036854775807n
}

// A verified connection is created by the bridge after it authenticates the
// peer. Only objects issued here are accepted, so fields inside a request
// cannot claim another principal or channel.
export interface VerifiedConnection {
  readonly verified: true
}

export class ConnectionRegistry {
  private readonly issued = new WeakMap<object, {principal: string, channel: string, issuedAt: number}>()
  static readonly IDLE_LIMIT_MS = 15 * 60 * 1000
  private readonly now: () => number

  constructor(now: () => number = () => 0) {
    this.now = now
  }

  issue(principal: unknown, channel: unknown): VerifiedConnection | null {
    if (!isId(principal) || !isId(channel)) return null
    const connection = Object.freeze({verified: true as const})
    this.issued.set(connection, {principal, channel, issuedAt: this.now()})
    return connection
  }

  lookup(connection: unknown): {principal: string, channel: string} | undefined {
    if (connection === null || typeof connection !== 'object') return undefined
    const entry = this.issued.get(connection)
    if (!entry) return undefined
    const time = this.now()
    if (time - entry.issuedAt >= ConnectionRegistry.IDLE_LIMIT_MS) {
      this.issued.delete(connection)
      return undefined
    }
    entry.issuedAt = time
    return {principal: entry.principal, channel: entry.channel}
  }

  close(connection: unknown): void {
    if (connection !== null && typeof connection === 'object') this.issued.delete(connection)
  }
}

export class SessionTable {
  private readonly byHandle = new Map<string, SessionRecord>()
  private readonly revokedGenerations = new Set<string>()
  bridgeEnabled = true

  constructor(records: SessionRecord[] = []) {
    for (const record of records) {
      if (!isId(record.handle) || this.byHandle.has(record.handle)) throw Error('invalid or duplicate session handle')
      this.byHandle.set(record.handle, {...record})
    }
  }

  private generationKey(record: SessionRecord): string {
    return `${record.principal}\u0000${record.generation}`
  }

  find(principal: string): SessionRecord[] {
    return [...this.byHandle.values()].filter((session) => session.principal === principal).map((session) => ({...session}))
  }

  get bridgeOpen(): boolean {
    return this.bridgeEnabled
  }

  resolve(request: IdentityRequest, connection: {principal: string, channel: string} | undefined,
    currentEpoch: (workspace: string) => string | undefined,
    keyUnlocked: (ref: string) => boolean): {ok: true, session: SessionRecord, identity: CallerIdentity} | {ok: false} {
    if (!this.bridgeEnabled || !connection) return {ok: false}
    if (request === null || typeof request !== 'object' || Array.isArray(request)) return {ok: false}
    if (!isId(request.handle)) return {ok: false}
    const session = this.byHandle.get(request.handle)
    if (!session) return {ok: false}
    if (session.principal !== connection.principal || session.channel !== connection.channel) return {ok: false}
    if (this.revokedGenerations.has(this.generationKey(session))) return {ok: false}
    if (session.profileUnlocked !== true || !keyUnlocked(session.applicationKeyRef)) return {ok: false}
    if (request.workspace !== session.workspace || request.bot !== session.bot ||
      request.botRevision !== session.botRevision || request.account !== session.account ||
      request.subject !== session.subject) return {ok: false}
    if (!isDecimal(request.botRevision) || !isDecimal(request.epoch)) return {ok: false}
    const epoch = currentEpoch(session.workspace)
    if (epoch === undefined || request.epoch !== epoch || session.epoch !== epoch) return {ok: false}
    return {
      ok: true,
      session,
      identity: {
        principal: session.principal,
        workspace: session.workspace,
        bot: session.bot,
        botRevision: session.botRevision,
        account: session.account,
      },
    }
  }

  revokeNewGenerations(): number {
    let count = 0
    for (const session of this.byHandle.values()) {
      const key = this.generationKey(session)
      if (!this.revokedGenerations.has(key)) {
        this.revokedGenerations.add(key)
        count++
      }
    }
    this.bridgeEnabled = false
    return count
  }

  exportState() {
    return {revokedGenerations: [...this.revokedGenerations], bridgeEnabled: this.bridgeEnabled}
  }

  importState(state: {revokedGenerations?: string[], bridgeEnabled?: boolean}) {
    for (const key of state.revokedGenerations ?? []) this.revokedGenerations.add(key)
    if (state.bridgeEnabled === false) this.bridgeEnabled = false
  }
}
