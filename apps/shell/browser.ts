// X06 — Isolated First-Party Browser Workspace (XBrowser).
// COPY-FIRST: Adapts Arcan V2 (F01, F03, F04) workspace/partition/space model
// and Orcel BrowserOrigin (F10) origin & navigation-version discipline.
import {randomBytes, randomUUID} from 'node:crypto'
import {isStableV4Id} from '../../packages/contracts/v4.ts'

export type BrowserPartitionKind = 'personal' | 'work' | 'project' | 'agent' | 'private'

export interface BrowserPartition {
  partitionId: string
  kind: BrowserPartitionKind
  partitionName: string
  durableHistory: boolean
  sessionRestoreAllowed: boolean
  closed: boolean
}

export interface BrowserTab {
  tabId: string
  partitionId: string
  partitionName: string
  url: string
  origin: string
  title: string
  navigationVersion: number
  agentAssignedId?: string
  groupId?: string
}

export interface BrowserSpace {
  spaceId: string
  name: string
  tabIds: string[]
  mergesPartitions: false
}

export interface QuarantinedDownload {
  downloadId: string
  tabId: string
  filename: string
  sha256: string
  origin: string
  status: 'awaiting_decision' | 'approved' | 'rejected'
  destinationPath?: string
}

export interface UntrustedWebPreferences {
  partition: string
  sandbox: true
  contextIsolation: true
  nodeIntegration: false
  webSecurity: true
  preload: undefined
  exposeReportBridge: false
  denyWindowOpen: true
}

export function buildUntrustedWebPreferences(partitionName: string): UntrustedWebPreferences {
  if (!partitionName || (!partitionName.startsWith('persist:xbrowser-') && !partitionName.startsWith('ephemeral:xbrowser-private-'))) {
    throw Error('invalid XBrowser partition name')
  }
  return Object.freeze({
    partition: partitionName,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webSecurity: true,
    preload: undefined,
    exposeReportBridge: false,
    denyWindowOpen: true,
  })
}

export function sanitizeReadingHtml(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<form\b[^<]*(?:(?!<\/form>)<[^<]*)*<\/form>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim()
}

export function createXBrowserWorkspace(options: {workspaceId: string; now?: () => number}) {
  if (!isStableV4Id(options.workspaceId)) throw Error('workspaceId must be a stable ASCII ID')
  const clock = options.now ?? (() => Date.now())
  const partitions = new Map<string, BrowserPartition>()
  const tabs = new Map<string, BrowserTab>()
  const spaces = new Map<string, BrowserSpace>()
  const downloads = new Map<string, QuarantinedDownload>()
  const authSuspendedTabs = new Set<string>()
  const tabLeases = new Map<
    string,
    {
      leaseId: string
      tabId: string
      agentId: string
      authorizedOrigin: string
      navigationVersion: number
      operationClass: string
      generation: number
      expiresAt: number
      status: 'active' | 'revoked'
    }
  >()
  const tabGenerationCounter = new Map<string, number>()

  function openPartition(input: {kind: BrowserPartitionKind; scopeId?: string}): BrowserPartition {
    const partitionId = `part-${randomUUID().slice(0, 12)}`
    let partitionName: string
    if (input.kind === 'personal') partitionName = 'persist:xbrowser-personal'
    else if (input.kind === 'work') partitionName = 'persist:xbrowser-work'
    else if (input.kind === 'project') {
      const slug = input.scopeId ?? partitionId
      partitionName = `persist:xbrowser-project-${slug}`
    } else if (input.kind === 'agent') {
      const slug = input.scopeId ?? partitionId
      partitionName = `persist:xbrowser-agent-${slug}`
    } else {
      partitionName = `ephemeral:xbrowser-private-${randomBytes(8).toString('hex')}`
    }
    const isPrivate = input.kind === 'private'
    const part: BrowserPartition = {
      partitionId,
      kind: input.kind,
      partitionName,
      durableHistory: !isPrivate,
      sessionRestoreAllowed: !isPrivate,
      closed: false,
    }
    partitions.set(partitionId, part)
    return {...part}
  }

  function openTab(input: {partitionId: string; url: string; title: string; agentAssignedId?: string; groupId?: string}): BrowserTab {
    const part = partitions.get(input.partitionId)
    if (!part || part.closed) throw Error('partition unavailable')
    const parsed = new URL(input.url)
    if (!['https:', 'http:'].includes(parsed.protocol)) throw Error('only http/https URLs permitted in XBrowser')
    const tab: BrowserTab = {
      tabId: `tab-${randomUUID().slice(0, 12)}`,
      partitionId: part.partitionId,
      partitionName: part.partitionName,
      url: parsed.href,
      origin: parsed.origin,
      title: input.title.trim() || parsed.hostname,
      navigationVersion: 1,
      ...(input.agentAssignedId ? {agentAssignedId: input.agentAssignedId} : {}),
      ...(input.groupId ? {groupId: input.groupId} : {}),
    }
    tabs.set(tab.tabId, tab)
    return {...tab}
  }

  function navigateTab(tabId: string, nextUrl: string): BrowserTab {
    const tab = tabs.get(tabId)
    if (!tab) throw Error('unknown tabId')
    const parsed = new URL(nextUrl)
    if (!['https:', 'http:'].includes(parsed.protocol)) throw Error('invalid protocol')
    tab.url = parsed.href
    tab.origin = parsed.origin
    tab.navigationVersion += 1
    // X07 / GL11: any top-level navigation or origin redirect immediately revokes active tab leases!
    for (const lease of tabLeases.values()) {
      if (lease.tabId === tabId && lease.status === 'active') {
        lease.status = 'revoked'
      }
    }
    return {...tab}
  }

  function createSpace(input: {name: string; tabIds: string[]}): BrowserSpace {
    for (const id of input.tabIds) {
      if (!tabs.has(id)) throw Error(`unknown tabId in space: ${id}`)
    }
    const space: BrowserSpace = {
      spaceId: `space-${randomUUID().slice(0, 12)}`,
      name: input.name.trim(),
      tabIds: [...input.tabIds],
      mergesPartitions: false,
    }
    spaces.set(space.spaceId, space)
    return {...space, tabIds: [...space.tabIds]}
  }

  function canShareStorage(tabIdA: string, tabIdB: string): boolean {
    const a = tabs.get(tabIdA)
    const b = tabs.get(tabIdB)
    if (!a || !b) return false
    return a.partitionId === b.partitionId && a.partitionName === b.partitionName
  }

  function closePartition(partitionId: string): void {
    const part = partitions.get(partitionId)
    if (!part) return
    part.closed = true
    for (const [id, tab] of tabs.entries()) {
      if (tab.partitionId === partitionId) tabs.delete(id)
    }
    if (!part.durableHistory) {
      partitions.delete(partitionId)
    }
  }

  function exportSessionRestore(): {workspaceId: string; tabs: BrowserTab[]} {
    const restorable: BrowserTab[] = []
    for (const tab of tabs.values()) {
      const part = partitions.get(tab.partitionId)
      if (part && part.sessionRestoreAllowed && !part.closed) {
        restorable.push({...tab})
      }
    }
    return {workspaceId: options.workspaceId, tabs: restorable}
  }

  function prepareTranslation(input: {tabId: string; targetLang: 'en' | 'ar'; translator: string}) {
    const tab = tabs.get(input.tabId)
    if (!tab) throw Error('unknown tabId')
    const isExternal = !input.translator.startsWith('local:')
    return {
      tabId: tab.tabId,
      origin: tab.origin,
      targetLang: input.targetLang,
      disclosedRecipient: input.translator,
      requiresRecipientDisclosure: isExternal,
      sent: false,
    }
  }

  function quarantineDownload(input: {tabId: string; filename: string; sha256: string; origin: string}): QuarantinedDownload {
    const tab = tabs.get(input.tabId)
    if (!tab) throw Error('unknown tabId')
    if (!/^[0-9a-f]{64}$/i.test(input.sha256)) throw Error('valid SHA-256 required for download quarantine')
    const dl: QuarantinedDownload = {
      downloadId: `dl-${randomUUID().slice(0, 12)}`,
      tabId: tab.tabId,
      filename: input.filename,
      sha256: input.sha256,
      origin: input.origin,
      status: 'awaiting_decision',
    }
    downloads.set(dl.downloadId, dl)
    return {...dl}
  }

  function locatePdfRange(input: {documentId: string; startPage: number; endPage: number; totalPages: number}) {
    if (
      !Number.isSafeInteger(input.startPage) ||
      !Number.isSafeInteger(input.endPage) ||
      input.startPage < 1 ||
      input.endPage < input.startPage ||
      input.endPage > input.totalPages ||
      input.endPage - input.startPage > 50
    ) {
      throw Error('bounded PDF page range required (max 50 pages per view)')
    }
    return {
      documentId: input.documentId,
      locator: `pages:${input.startPage}-${input.endPage}`,
      bounded: true,
    }
  }

  function getTab(tabId: string): BrowserTab | null {
    const tab = tabs.get(tabId)
    return tab ? {...tab} : null
  }

  // --- X07 W42 Revocable Tab Leases & Human Takeover (GL11) ---
  function assignTabLease(input: {tabId: string; agentId: string; operationClass: string; ttlMs: number}) {
    const tab = tabs.get(input.tabId)
    if (!tab) throw Error('unknown tabId')
    for (const existing of tabLeases.values()) {
      if (existing.tabId === input.tabId && existing.status === 'active') {
        existing.status = 'revoked'
      }
    }
    const generation = (tabGenerationCounter.get(input.tabId) ?? 0) + 1
    tabGenerationCounter.set(input.tabId, generation)
    const lease = {
      leaseId: `lease-${randomUUID().slice(0, 12)}`,
      tabId: tab.tabId,
      agentId: input.agentId,
      authorizedOrigin: tab.origin,
      navigationVersion: tab.navigationVersion,
      operationClass: input.operationClass,
      generation,
      expiresAt: clock() + input.ttlMs,
      status: 'active' as const,
    }
    tabLeases.set(lease.leaseId, lease)
    return {...lease}
  }

  function isLeaseActive(leaseId: string): boolean {
    const lease = tabLeases.get(leaseId)
    if (!lease || lease.status !== 'active') return false
    const tab = tabs.get(lease.tabId)
    if (!tab) return false
    if (clock() >= lease.expiresAt || tab.origin !== lease.authorizedOrigin || tab.navigationVersion !== lease.navigationVersion) {
      lease.status = 'revoked'
      return false
    }
    return true
  }

  function enterAuthChallengeMode(tabId: string): void {
    authSuspendedTabs.add(tabId)
  }

  function exitAuthChallengeMode(tabId: string): void {
    authSuspendedTabs.delete(tabId)
  }

  function isObservationAllowed(tabId: string): boolean {
    return !authSuspendedTabs.has(tabId)
  }

  function applyHumanTakeover(input: {tabId: string; source: 'pointer_input' | 'keyboard_input' | 'blur' | 'manual_button'}) {
    let revokedLeaseId: string | null = null
    for (const lease of tabLeases.values()) {
      if (lease.tabId === input.tabId && lease.status === 'active') {
        lease.status = 'revoked'
        revokedLeaseId = lease.leaseId
      }
    }
    return {tabId: input.tabId, source: input.source, revokedLeaseId, humanExclusive: true as const}
  }

  function draftNonSecretForm(input: {tabId: string; leaseId: string; fields: Record<string, string>}) {
    if (!isLeaseActive(input.leaseId)) {
      return {ok: false as const, reason: 'lease_revoked_or_stale', autoSubmit: false as const}
    }
    if (!isObservationAllowed(input.tabId)) {
      return {ok: false as const, reason: 'auth_observation_suspended', autoSubmit: false as const}
    }
    for (const key of Object.keys(input.fields)) {
      if (/password|passcode|otp|cvv|pin|secret|token/i.test(key)) {
        return {ok: false as const, reason: 'secret_field_forbidden', autoSubmit: false as const}
      }
    }
    return {ok: true as const, draftedFields: Object.keys(input.fields), autoSubmit: false as const}
  }

  function resumeAfterTakeover(input: {
    tabId: string
    agentId: string
    freshObservationDigest: string
    operationClass: string
    ttlMs: number
  }) {
    if (!input.freshObservationDigest || !input.freshObservationDigest.trim()) {
      return {ok: false as const, reason: 'fresh_observation_required'}
    }
    const lease = assignTabLease({
      tabId: input.tabId,
      agentId: input.agentId,
      operationClass: input.operationClass,
      ttlMs: input.ttlMs,
    })
    return {ok: true as const, lease}
  }

  return {
    workspaceId: options.workspaceId,
    openPartition,
    openTab,
    navigateTab,
    createSpace,
    canShareStorage,
    closePartition,
    exportSessionRestore,
    prepareTranslation,
    quarantineDownload,
    locatePdfRange,
    getTab,
    assignTabLease,
    isLeaseActive,
    enterAuthChallengeMode,
    exitAuthChallengeMode,
    isObservationAllowed,
    applyHumanTakeover,
    draftNonSecretForm,
    resumeAfterTakeover,
  }
}
