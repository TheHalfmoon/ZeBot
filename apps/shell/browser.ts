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

export function createXBrowserWorkspace(options: {workspaceId: string}) {
  if (!isStableV4Id(options.workspaceId)) throw Error('workspaceId must be a stable ASCII ID')
  const partitions = new Map<string, BrowserPartition>()
  const tabs = new Map<string, BrowserTab>()
  const spaces = new Map<string, BrowserSpace>()
  const downloads = new Map<string, QuarantinedDownload>()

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
  }
}
