import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createXBrowserWorkspace,
  buildUntrustedWebPreferences,
  sanitizeReadingHtml,
} from '../apps/shell/browser.ts'

test('V4-X06 isolates named partitions, keeps private ephemeral, enforces spaces non-principal and sandbox policy', () => {
  const browser = createXBrowserWorkspace({workspaceId: 'ws-browser'})
  const personal = browser.openPartition({kind: 'personal'})
  const work = browser.openPartition({kind: 'work'})
  const priv = browser.openPartition({kind: 'private'})

  assert.equal(personal.partitionName, 'persist:xbrowser-personal')
  assert.equal(work.partitionName, 'persist:xbrowser-work')
  assert.ok(priv.partitionName.startsWith('ephemeral:xbrowser-private-'))
  assert.equal(priv.durableHistory, false)

  const t1 = browser.openTab({partitionId: personal.partitionId, url: 'https://example.org/personal', title: 'Personal'})
  const t2 = browser.openTab({partitionId: work.partitionId, url: 'https://corp.example/work', title: 'Work'})
  const t3 = browser.openTab({partitionId: priv.partitionId, url: 'https://bank.example/login', title: 'Private'})

  // Put personal + work tabs into one Space: Space is visual grouping only, NEVER merges partitions.
  const space = browser.createSpace({name: 'Morning Research', tabIds: [t1.tabId, t2.tabId]})
  assert.equal(space.mergesPartitions, false)
  assert.equal(browser.canShareStorage(t1.tabId, t2.tabId), false)

  // Closing private partition leaves zero durable history or restore entries.
  browser.closePartition(priv.partitionId)
  const snapshot = browser.exportSessionRestore()
  assert.equal(snapshot.tabs.some((t) => t.tabId === t3.tabId), false)
  assert.equal(JSON.stringify(snapshot).includes('bank.example'), false)

  // Reading mode strips scripts, iframes, forms, and inline event handlers.
  const clean = sanitizeReadingHtml('<article><h1>Title</h1><script>alert(1)</script><iframe src="x"></iframe><p onclick="steal()">Safe text</p><form><input></form></article>')
  assert.equal(clean.includes('<script'), false)
  assert.equal(clean.includes('<iframe'), false)
  assert.equal(clean.includes('onclick'), false)
  assert.equal(clean.includes('<form'), false)
  assert.ok(clean.includes('Safe text'))

  // Translation preview discloses external recipient before transfer; download requires explicit approval.
  const trPreview = browser.prepareTranslation({tabId: t1.tabId, targetLang: 'ar', translator: 'external-provider-a'})
  assert.equal(trPreview.requiresRecipientDisclosure, true)
  assert.equal(trPreview.disclosedRecipient, 'external-provider-a')

  const dl = browser.quarantineDownload({tabId: t2.tabId, filename: 'report.pdf', sha256: 'c'.repeat(64), origin: 'https://corp.example'})
  assert.equal(dl.status, 'awaiting_decision')

  // Negative control: untrusted WebContents never receives Node, preload, or app bridge.
  const prefs = buildUntrustedWebPreferences(work.partitionName)
  assert.equal(prefs.sandbox, true)
  assert.equal(prefs.contextIsolation, true)
  assert.equal(prefs.nodeIntegration, false)
  assert.equal(prefs.preload, undefined)
  assert.equal(prefs.exposeReportBridge, false)
})
