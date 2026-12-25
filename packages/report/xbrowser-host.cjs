// Finding 3 & Journey 6 — Real Electron Partitioned XBrowser Host (Hardened).
// Creates genuine isolated Chromium web surfaces using session.fromPartition()
// WITHOUT touching session.defaultSession (preserving W06 main-renderer airgap).
// Enforces sandbox:true, contextIsolation:true, nodeIntegration:false, NO preload,
// Orcel F10 all-resourceType SSRF/origin checks, explicit loopback port allowlist,
// GL11 human takeover enforcement, download quarantine, and zero-residue private cleanup.
const {BrowserWindow, session} = require('electron')
const {createHash, randomBytes, randomUUID} = require('node:crypto')
const {mkdirSync, readFileSync, rmSync, existsSync} = require('node:fs')
const {basename, join} = require('node:path')

function isBlockedIpOrHost(host) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h === '0.0.0.0' ||
    h === '::' ||
    h === '::1' ||
    h.startsWith('127.') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    h.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd') ||
    h.startsWith('::ffff:')
  ) {
    return true
  }
  return false
}

function isAllowedUrl(raw, allowedLoopbackPorts) {
  let u
  try {
    u = new URL(String(raw || '').trim())
  } catch {
    return {ok: false, reason: 'invalid_url'}
  }
  if (u.protocol === 'about:' && u.href === 'about:blank') return {ok: true, url: u.href, origin: 'about:blank'}
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return {ok: false, reason: `blocked_protocol:${u.protocol}`}
  }
  const host = u.hostname.toLowerCase()
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80))
  // Loopback HTTP is ONLY permitted for explicitly registered test/OAuth ports (never Ollama 11434/11435 or LM Studio 1234!)
  if (host === '127.0.0.1' || host === '[::1]') {
    if (allowedLoopbackPorts.has(port)) {
      return {ok: true, url: u.href, origin: u.origin}
    }
    return {ok: false, reason: `blocked_unregistered_loopback_port:${port}`}
  }
  if (u.protocol !== 'https:') {
    return {ok: false, reason: 'plaintext_non_loopback_blocked'}
  }
  if (isBlockedIpOrHost(host)) {
    return {ok: false, reason: 'blocked_private_network_target'}
  }
  return {ok: true, url: u.href, origin: u.origin}
}

function partitionSpec(kind, privateNonce) {
  const clean = String(kind || 'personal').toLowerCase().trim()
  if (clean === 'private' || clean.startsWith('private')) {
    return {
      kind: 'private',
      durable: false,
      partitionName: `xbrowser-private-${privateNonce}`,
    }
  }
  if (clean === 'work') {
    return {kind: 'work', durable: true, partitionName: 'persist:xbrowser-work'}
  }
  if (clean.startsWith('project:') || clean.startsWith('project-')) {
    const slug = clean.replace(/^project[:-]/, '').replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'default'
    return {kind: `project:${slug}`, durable: true, partitionName: `persist:xbrowser-project-${slug}`}
  }
  if (clean.startsWith('agent:') || clean.startsWith('agent-')) {
    const slug = clean.replace(/^agent[:-]/, '').replace(/[^a-z0-9_-]/g, '').slice(0, 32) || 'default'
    return {kind: `agent:${slug}`, durable: true, partitionName: `persist:xbrowser-agent-${slug}`}
  }
  return {kind: 'personal', durable: true, partitionName: 'persist:xbrowser-personal'}
}

exports.createXBrowserHost = function ({
  root,
  emit = () => {},
  recordState = () => {},
  removeSavedTab = () => {},
  hiddenByDefault = false,
  testProbesEnabled = false,
  initialAllowedLoopbackPorts = [],
}) {
  const privateNonce = randomBytes(8).toString('hex')
  const quarantineDir = join(root, 'xbrowser-quarantine')
  mkdirSync(quarantineDir, {recursive: true, mode: 0o700})

  const allowedLoopbackPorts = new Set(initialAllowedLoopbackPorts.map(Number).filter((p) => p >= 1024 && p <= 65535))
  const configuredSessions = new Set()
  const tabs = new Map()
  const activeDownloads = new Map()
  const downloadHistory = []
  let activeTabId = null

  function allowLoopbackPort(port) {
    const n = Number(port)
    if (Number.isSafeInteger(n) && n >= 1024 && n <= 65535 && ![11434, 11435, 1234].includes(n)) {
      allowedLoopbackPorts.add(n)
    }
  }

  async function scrubPrivatePartition(partitionName) {
    // Delete any private download files on disk and scrub from downloadHistory
    for (let i = downloadHistory.length - 1; i >= 0; i--) {
      const rec = downloadHistory[i]
      if (rec.partition === 'private') {
        if (rec.savePath && existsSync(rec.savePath)) {
          try { rmSync(rec.savePath, {force: true}) } catch { /* ignore */ }
        }
        downloadHistory.splice(i, 1)
      }
    }
    const ses = session.fromPartition(partitionName)
    await ses.clearStorageData().catch(() => {})
    await ses.clearCache().catch(() => {})
  }

  function ensureSession(spec) {
    const ses = session.fromPartition(spec.partitionName)
    if (configuredSessions.has(spec.partitionName)) return ses
    configuredSessions.add(spec.partitionName)

    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))
    ses.setPermissionCheckHandler(() => false)

    // Enforce SSRF & origin policy across ALL resourceTypes (mainFrame, subFrame, xhr, fetch, webSocket, script, image, etc.)
    ses.webRequest.onBeforeRequest((details, cb) => {
      const verdict = isAllowedUrl(details.url, allowedLoopbackPorts)
      if (!verdict.ok) {
        cb({cancel: true})
        return
      }
      cb({cancel: false})
    })

    ses.on('will-download', (_event, item, webContents) => {
      const downloadId = `dl-${randomUUID().slice(0, 10)}`
      const safeName = basename(item.getFilename() || 'download.bin').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)
      const savePath = join(quarantineDir, `${downloadId}-${safeName}`)
      item.setSavePath(savePath)
      const tabEntry = [...tabs.values()].find((t) => !t.win.isDestroyed() && t.win.webContents === webContents)
      const record = {
        downloadId,
        tabId: tabEntry?.tabId || null,
        partition: spec.kind,
        filename: safeName,
        url: item.getURL(),
        savePath,
        status: 'downloading',
        bytes: 0,
        sha256: null,
        quarantined: true,
        at: Date.now(),
      }
      activeDownloads.set(downloadId, {item, record})
      downloadHistory.unshift(record)
      if (downloadHistory.length > 30) downloadHistory.length = 30
      emit({xbrowserDownload: record})

      item.once('done', (_e, state) => {
        activeDownloads.delete(downloadId)
        record.status = state === 'completed' ? 'quarantined_ready' : state
        if (state === 'completed' && existsSync(savePath)) {
          const buf = readFileSync(savePath)
          record.bytes = buf.length
          record.sha256 = createHash('sha256').update(buf).digest('hex')
        }
        if (spec.durable) {
          recordState({id: downloadId, kind: 'download', partition: spec.kind, data: record})
        }
        emit({xbrowserDownload: record})
      })
    })
    return ses
  }

  function tabView(t) {
    const alive = !t.win.isDestroyed()
    const wc = alive ? t.win.webContents : null
    return {
      tabId: t.tabId,
      partition: t.spec.kind,
      partitionName: t.spec.partitionName,
      durable: t.spec.durable,
      url: alive ? (wc.getURL() || t.url) : t.url,
      title: alive ? (wc.getTitle() || t.title || t.url) : t.title,
      loading: alive ? wc.isLoading() : false,
      canGoBack: alive ? wc.navigationHistory.canGoBack() : false,
      canGoForward: alive ? wc.navigationHistory.canGoForward() : false,
      navigationVersion: t.navigationVersion,
      agentLease: t.agentLease ? {...t.agentLease} : null,
      takenOverByUser: t.takenOverByUser,
      visible: alive ? t.win.isVisible() : false,
    }
  }

  function assertLeaseIfAgent(tab, command) {
    if (command?.actor !== 'agent') return
    if (tab.takenOverByUser || !tab.agentLease) {
      throw Object.assign(Error('Agent tab lease revoked by human takeover'), {code: 'LEASE_REVOKED'})
    }
    if (command.agentId && tab.agentLease.agentId !== command.agentId) {
      throw Object.assign(Error('Agent lease belongs to another agent'), {code: 'LEASE_MISMATCH'})
    }
    if (command.expectedNavVersion !== undefined && command.expectedNavVersion !== tab.navigationVersion) {
      throw Object.assign(Error('Stale tab navigation version'), {code: 'STALE_NAVIGATION'})
    }
  }

  function list() {
    return {
      activeTabId,
      tabs: [...tabs.values()].map(tabView),
      downloads: downloadHistory.slice(0, 20),
    }
  }

  function revokeLease(tab, reason) {
    if (!tab || !tab.agentLease) return false
    const prev = tab.agentLease
    tab.agentLease = null
    tab.takenOverByUser = reason === 'human_takeover'
    emit({xbrowserTakeover: {tabId: tab.tabId, agentId: prev.agentId, reason, at: Date.now()}})
    return true
  }

  async function waitLoaded(wc, timeoutMs = 15000) {
    if (!wc || wc.isDestroyed()) return
    await new Promise((resolve) => {
      let settled = false
      const done = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        wc.removeListener('did-finish-load', done)
        wc.removeListener('did-fail-load', done)
        wc.removeListener('did-stop-loading', done)
        resolve()
      }
      const timer = setTimeout(done, timeoutMs)
      wc.once('did-finish-load', done)
      wc.once('did-fail-load', done)
      wc.once('did-stop-loading', done)
    })
  }

  async function openTab({partition = 'personal', url = 'about:blank', agentId = null, showWindow = false} = {}) {
    const check = isAllowedUrl(url, allowedLoopbackPorts)
    if (!check.ok) throw Error(`XBrowser policy blocked URL: ${check.reason}`)
    const spec = partitionSpec(partition, privateNonce)
    ensureSession(spec)

    const tabId = `tab-${randomUUID().slice(0, 10)}`
    const win = new BrowserWindow({
      title: `XBrowser · ${spec.kind}`,
      show: Boolean(showWindow) && !hiddenByDefault,
      width: 1024,
      height: 700,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: spec.partitionName,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        spellcheck: false,
        devTools: false,
      },
    })

    const wc = win.webContents
    wc.setWindowOpenHandler(() => ({action: 'deny'}))

    const tab = {
      tabId,
      spec,
      win,
      url: check.url,
      title: check.url,
      navigationVersion: 1,
      agentLease: agentId ? {agentId: String(agentId), origin: check.origin, grantedAt: Date.now()} : null,
      takenOverByUser: false,
    }
    tabs.set(tabId, tab)
    activeTabId = tabId

    wc.on('will-navigate', (event, nextUrl) => {
      const verdict = isAllowedUrl(nextUrl, allowedLoopbackPorts)
      if (!verdict.ok) {
        event.preventDefault()
        emit({xbrowserBlocked: {tabId, url: nextUrl, reason: verdict.reason}})
      }
    })

    wc.on('before-input-event', (_event, input) => {
      if (tab.agentLease && (input.type === 'keyDown' || input.type === 'mouseDown')) {
        revokeLease(tab, 'human_takeover')
      }
    })

    wc.on('did-navigate', (_event, nextUrl) => {
      tab.url = nextUrl
      tab.title = wc.getTitle() || nextUrl
      tab.navigationVersion++
      if (tab.agentLease) {
        try {
          if (new URL(nextUrl).origin !== tab.agentLease.origin) {
            revokeLease(tab, 'origin_changed')
          }
        } catch {
          revokeLease(tab, 'origin_changed')
        }
      }
      if (spec.durable && nextUrl !== 'about:blank') {
        recordState({id: tabId, kind: 'tab', partition: spec.kind, data: {tabId, partition: spec.kind, url: nextUrl, title: tab.title}})
        recordState({id: `hist-${randomUUID().slice(0, 10)}`, kind: 'history', partition: spec.kind, data: {tabId, partition: spec.kind, url: nextUrl, title: tab.title, visitedAt: Date.now()}})
      }
      emit({xbrowserUpdate: list()})
    })

    win.on('closed', () => {
      tabs.delete(tabId)
      if (spec.durable) removeSavedTab(tabId)
      else {
        const remainingPrivate = [...tabs.values()].some((t) => t.spec.partitionName === spec.partitionName)
        if (!remainingPrivate) void scrubPrivatePartition(spec.partitionName)
      }
      if (activeTabId === tabId) activeTabId = [...tabs.keys()][0] || null
      emit({xbrowserUpdate: list()})
    })

    if (check.url !== 'about:blank') {
      const p = waitLoaded(wc)
      try {
        await wc.loadURL(check.url)
      } catch {
        await p
      }
      tab.url = wc.getURL() || check.url
      tab.title = wc.getTitle() || tab.url
      if (spec.durable) {
        recordState({id: tabId, kind: 'tab', partition: spec.kind, data: {tabId, partition: spec.kind, url: tab.url, title: tab.title}})
        recordState({id: `hist-${randomUUID().slice(0, 10)}`, kind: 'history', partition: spec.kind, data: {tabId, partition: spec.kind, url: tab.url, title: tab.title, visitedAt: Date.now()}})
      }
    }

    return {tab: tabView(tab), state: list()}
  }

  async function navigate(command) {
    const tab = tabs.get(command.tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    assertLeaseIfAgent(tab, command)
    const check = isAllowedUrl(command.url, allowedLoopbackPorts)
    if (!check.ok) throw Error(`XBrowser policy blocked URL: ${check.reason}`)
    const wc = tab.win.webContents
    const p = waitLoaded(wc)
    try {
      await wc.loadURL(check.url)
    } catch {
      await p
    }
    tab.url = wc.getURL() || check.url
    tab.title = wc.getTitle() || tab.url
    return {tab: tabView(tab), state: list()}
  }

  async function back(command) {
    const tab = tabs.get(command.tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    assertLeaseIfAgent(tab, command)
    const wc = tab.win.webContents
    if (wc.navigationHistory.canGoBack()) {
      const p = waitLoaded(wc)
      wc.navigationHistory.goBack()
      await p
    }
    return {tab: tabView(tab), state: list()}
  }

  async function forward(command) {
    const tab = tabs.get(command.tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    assertLeaseIfAgent(tab, command)
    const wc = tab.win.webContents
    if (wc.navigationHistory.canGoForward()) {
      const p = waitLoaded(wc)
      wc.navigationHistory.goForward()
      await p
    }
    return {tab: tabView(tab), state: list()}
  }

  async function reload(command) {
    const tab = tabs.get(command.tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    assertLeaseIfAgent(tab, command)
    const wc = tab.win.webContents
    const p = waitLoaded(wc)
    wc.reload()
    await p
    return {tab: tabView(tab), state: list()}
  }

  function stopTab({tabId}) {
    const tab = tabs.get(tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    tab.win.webContents.stop()
    revokeLease(tab, 'user_stop_tab')
    return {stopped: true, tab: tabView(tab), state: list()}
  }

  async function closeTab({tabId}) {
    const tab = tabs.get(tabId || activeTabId)
    if (!tab) return {closed: false, state: list()}
    const spec = tab.spec
    tabs.delete(tab.tabId)
    if (spec.durable) removeSavedTab(tab.tabId)
    if (!tab.win.isDestroyed()) tab.win.destroy()
    if (!spec.durable) {
      const remainingPrivate = [...tabs.values()].some((t) => t.spec.partitionName === spec.partitionName)
      if (!remainingPrivate) await scrubPrivatePartition(spec.partitionName)
    }
    if (activeTabId === tab.tabId) activeTabId = [...tabs.keys()][0] || null
    return {closed: true, state: list()}
  }

  async function extractPage(command) {
    const tab = tabs.get(command.tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    assertLeaseIfAgent(tab, command)
    const wc = tab.win.webContents
    const data = await wc.executeJavaScript(`(() => {
      const title = document.title || location.href;
      const text = (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 8000);
      const hasCookies = Boolean(document.cookie);
      const hasBridge = typeof window.ze !== 'undefined' || typeof window.localReport !== 'undefined';
      const callbackCode = document.getElementById('oauthCallbackCode')?.dataset?.code || null;
      const callbackState = document.getElementById('oauthCallbackCode')?.dataset?.state || null;
      return { url: location.href, title, text, hasCookies, hasBridge, callbackCode, callbackState };
    })()`)
    const digest = createHash('sha256').update(data.text || '').digest('hex')
    return {
      tabId: tab.tabId,
      partition: tab.spec.kind,
      durable: tab.spec.durable,
      url: data.url,
      title: data.title,
      text: data.text,
      hasCookies: Boolean(data.hasCookies),
      hasBridge: Boolean(data.hasBridge),
      callbackCode: data.callbackCode,
      callbackState: data.callbackState,
      contentDigest: digest,
    }
  }

  async function clickSelector(command) {
    const tab = tabs.get(command.tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    assertLeaseIfAgent(tab, command)
    const wc = tab.win.webContents
    const p = waitLoaded(wc, 5000)
    const clicked = await wc.executeJavaScript(`((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.click();
      return true;
    })(${JSON.stringify(String(command.selector || ''))})`)
    if (clicked) await p
    return {clicked: Boolean(clicked), tab: tabView(tab)}
  }

  async function setStorageProbe({tabId, key, value}) {
    if (!testProbesEnabled) throw Object.assign(Error('Storage probes are disabled outside test mode'), {code: 'DENIED'})
    const tab = tabs.get(tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    return await tab.win.webContents.executeJavaScript(`((k, v) => {
      localStorage.setItem(k, v);
      document.cookie = k + '=' + encodeURIComponent(v) + '; path=/';
      return { local: localStorage.getItem(k), hasCookie: document.cookie.includes(k + '=') };
    })(${JSON.stringify(String(key))}, ${JSON.stringify(String(value))})`)
  }

  async function readStorageProbe({tabId, key}) {
    if (!testProbesEnabled) throw Object.assign(Error('Storage probes are disabled outside test mode'), {code: 'DENIED'})
    const tab = tabs.get(tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    return await tab.win.webContents.executeJavaScript(`((k) => {
      return { local: localStorage.getItem(k), hasCookie: document.cookie.includes(k + '=') };
    })(${JSON.stringify(String(key))})`)
  }

  async function capturePreview({tabId}) {
    const tab = tabs.get(tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    const img = await tab.win.webContents.capturePage()
    return {
      tabId: tab.tabId,
      empty: img.isEmpty(),
      size: img.getSize(),
    }
  }

  function delegateLease({tabId, agentId}) {
    const tab = tabs.get(tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    const url = tab.win.webContents.getURL() || tab.url
    const origin = url.startsWith('http') ? new URL(url).origin : url
    tab.agentLease = {agentId: String(agentId || 'research-agent'), origin, grantedAt: Date.now()}
    tab.takenOverByUser = false
    return {tab: tabView(tab), state: list()}
  }

  function takeover({tabId}) {
    const tab = tabs.get(tabId || activeTabId)
    if (!tab) throw Error('Unknown browser tab')
    const revoked = revokeLease(tab, 'human_takeover')
    if (!tab.win.isDestroyed()) tab.win.webContents.stop()
    return {revoked, takenOverByUser: true, tab: tabView(tab), state: list()}
  }

  function showTabWindow({tabId, show = true}) {
    const tab = tabs.get(tabId || activeTabId)
    if (!tab || tab.win.isDestroyed()) throw Error('Unknown browser tab')
    activeTabId = tab.tabId
    if (show && !hiddenByDefault) {
      tab.win.show()
      tab.win.focus()
    } else {
      tab.win.hide()
    }
    return {tab: tabView(tab), state: list()}
  }

  function stopAll() {
    let stoppedTabs = 0
    let revokedLeases = 0
    let cancelledDownloads = 0
    for (const tab of tabs.values()) {
      if (!tab.win.isDestroyed()) {
        tab.win.webContents.stop()
        stoppedTabs++
      }
      if (revokeLease(tab, 'emergency_stop_all')) revokedLeases++
    }
    for (const [id, entry] of activeDownloads.entries()) {
      try {
        entry.item.cancel()
        entry.record.status = 'cancelled'
        cancelledDownloads++
      } catch { /* ignore */ }
      activeDownloads.delete(id)
    }
    return {stoppedTabs, revokedLeases, cancelledDownloads}
  }

  async function closeAll() {
    stopAll()
    const privatePartitions = new Set()
    for (const tab of tabs.values()) {
      if (!tab.spec.durable) privatePartitions.add(tab.spec.partitionName)
      if (!tab.win.isDestroyed()) tab.win.destroy()
    }
    tabs.clear()
    activeTabId = null
    for (const part of privatePartitions) {
      await scrubPrivatePartition(part)
    }
  }

  async function run(command) {
    const action = command?.action
    if (!action || action === 'list') return list()
    if (action === 'openTab') return await openTab(command)
    if (action === 'navigate') return await navigate(command)
    if (action === 'back') return await back(command)
    if (action === 'forward') return await forward(command)
    if (action === 'reload') return await reload(command)
    if (action === 'stopTab') return stopTab(command)
    if (action === 'closeTab') return await closeTab(command)
    if (action === 'extractPage') return await extractPage(command)
    if (action === 'clickSelector') return await clickSelector(command)
    if (action === 'setStorageProbe') return await setStorageProbe(command)
    if (action === 'readStorageProbe') return await readStorageProbe(command)
    if (action === 'capturePreview') return await capturePreview(command)
    if (action === 'delegateLease') return delegateLease(command)
    if (action === 'takeover') return takeover(command)
    if (action === 'showWindow') return showTabWindow(command)
    if (action === 'selectTab') {
      if (!tabs.has(command.tabId)) throw Error('Unknown tab')
      activeTabId = command.tabId
      return list()
    }
    if (action === 'bookmark') {
      const tab = tabs.get(command.tabId || activeTabId)
      if (!tab) throw Error('Unknown tab')
      if (!tab.spec.durable) return {bookmarked: false, reason: 'private_partition_no_durable_bookmark'}
      const bm = {
        id: `bm-${randomUUID().slice(0, 10)}`,
        partition: tab.spec.kind,
        url: tab.win.isDestroyed() ? tab.url : (tab.win.webContents.getURL() || tab.url),
        title: tab.win.isDestroyed() ? tab.title : (tab.win.webContents.getTitle() || tab.title),
        createdAt: Date.now(),
      }
      recordState({id: bm.id, kind: 'bookmark', partition: tab.spec.kind, data: bm})
      return {bookmarked: true, bookmark: bm}
    }
    throw Error(`Unsupported xbrowser action: ${action}`)
  }

  return {run, list, allowLoopbackPort, stopAll, closeAll}
}
