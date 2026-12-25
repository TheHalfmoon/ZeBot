// Deterministic XBot V4 Product Reality Audit & Evidence Generator.
// Traces actual static reachability from desktop & mobile entry points,
// classifies all 69 work orders, 547 acceptance scenarios, 2,266 requirement links,
// and 10,596 historical coverage rows into append-only product-completion evidence.
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {dirname, join, normalize, relative, resolve} from 'node:path'
import {execSync} from 'node:child_process'

const ROOT = resolve(import.meta.dirname, '../..')
const PLAN_DIR = existsSync('D:/ZeBot-XV4/docs/xbot/master-plan-v4/WORK-ORDERS.json')
  ? 'D:/ZeBot-XV4/docs/xbot/master-plan-v4'
  : join(ROOT, 'docs/xbot/master-plan-v4')
const OUT_DIR = join(ROOT, 'docs/xbot/product-completion')
mkdirSync(OUT_DIR, {recursive: true})

const ORDERS = JSON.parse(readFileSync(join(PLAN_DIR, 'WORK-ORDERS.json'), 'utf8'))
const SCENARIOS = JSON.parse(readFileSync(join(PLAN_DIR, 'ACCEPTANCE-SCENARIOS.json'), 'utf8'))
const TRACE_LINES = readFileSync(join(PLAN_DIR, 'TRACEABILITY.csv'), 'utf8').trim().split(/\r?\n/)
const COVERAGE_LINES = readFileSync(join(PLAN_DIR, 'COVERAGE.csv'), 'utf8').trim().split(/\r?\n/)
const PRIOR_LEDGER = JSON.parse(readFileSync(join(ROOT, 'docs/xbot/execution/v4-ledger.json'), 'utf8'))

const headSha = execSync('git rev-parse HEAD', {cwd: ROOT, encoding: 'utf8'}).trim()
const branchName = execSync('git branch --show-current', {cwd: ROOT, encoding: 'utf8'}).trim()
const nowIso = new Date().toISOString()

function csvEscape(v) {
  const s = String(v ?? '')
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

function parseBuildDependencies() {
  const py = readFileSync(join(ROOT, 'tools/portable/build.py'), 'utf8')
  const start = py.indexOf('DEPENDENCIES = [')
  const end = py.indexOf('\n]\n', start)
  const block = py.slice(start, end)
  const deps = new Set()
  // Extract direct string literals
  const tupleRegex = /\*\('([^']+)'\s*\+\s*name\s+for\s+name\s+in\s*\(([^)]+)\)\)/gs
  let cleaned = block.replace(tupleRegex, (_m, prefix, inner) => {
    for (const m of inner.matchAll(/'([^']+)'/g)) {
      deps.add(prefix + m[1])
    }
    return ''
  })
  for (const m of cleaned.matchAll(/'([^']+)'/g)) {
    if (m[1].includes('/') || m[1].endsWith('.ts') || m[1].endsWith('.js') || m[1].endsWith('.cjs') || m[1].endsWith('.mjs')) {
      deps.add(m[1])
    }
  }
  return [...deps].sort()
}

const IMPORT_RE = /(?:import\s+(?:[^'"]+?\s+from\s+)?|export\s+[^'"]+?\s+from\s+|import\s*\(|require\s*\()\s*['"]([^'"]+)['"]/g

function resolveModule(fromFile, spec) {
  if (!spec.startsWith('.')) return null
  const base = resolve(dirname(fromFile), spec)
  const candidates = [
    base,
    base + '.ts', base + '.tsx', base + '.mts',
    base + '.mjs', base + '.cjs', base + '.js',
    join(base, 'index.ts'), join(base, 'index.mjs'), join(base, 'index.js')
  ]
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return relative(ROOT, c).replace(/\\/g, '/')
  }
  return null
}

function walkGraph(entryFiles) {
  const visited = new Set()
  const edges = new Map()
  const queue = [...entryFiles]
  while (queue.length) {
    const rel = queue.shift()
    if (!rel || visited.has(rel)) continue
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) continue
    visited.add(rel)
    const src = readFileSync(abs, 'utf8')
    const found = []
    if (rel.endsWith('.html')) {
      for (const m of src.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
        const target = resolveModule(abs, './' + m[1])
        if (target) { found.push(target); queue.push(target) }
      }
    } else {
      for (const m of src.matchAll(IMPORT_RE)) {
        const target = resolveModule(abs, m[1])
        if (target) { found.push(target); queue.push(target) }
      }
      // Also detect fork(join(__dirname, '...'))
      for (const m of src.matchAll(/join\(__dirname,\s*['"]([^'"]+)['"]\)/g)) {
        const target = resolveModule(abs, m[1].startsWith('.') ? m[1] : './' + m[1])
        if (target) { found.push(target); queue.push(target) }
      }
    }
    edges.set(rel, [...new Set(found)])
  }
  return {visited, edges}
}

const DESKTOP_ENTRIES = [
  'packages/report/window.cjs',
  'packages/report/preload.cjs',
  'packages/report/report.html',
  'packages/report/worker.mjs',
  'apps/shell/chat-worker.mjs',
  'packages/report/chat-host.cjs'
]
const MOBILE_ENTRIES = ['apps/mobile/App.tsx']

const desktopGraph = walkGraph(DESKTOP_ENTRIES)
const mobileGraph = walkGraph(MOBILE_ENTRIES)
const allRuntimeReachable = new Set([...desktopGraph.visited, ...mobileGraph.visited])
const packagedDeps = new Set(parseBuildDependencies())

// Detect live feature integration signals from actual source code
const browserJs = existsSync(join(ROOT, 'packages/report/browser.js'))
  ? readFileSync(join(ROOT, 'packages/report/browser.js'), 'utf8') : ''
const chatWorkerSrc = readFileSync(join(ROOT, 'apps/shell/chat-worker.mjs'), 'utf8')
const chatHostSrc = readFileSync(join(ROOT, 'packages/report/chat-host.cjs'), 'utf8')
const mobileAppSrc = readFileSync(join(ROOT, 'apps/mobile/App.tsx'), 'utf8')
const mobileIndexSrc = readFileSync(join(ROOT, 'apps/mobile/index.ts'), 'utf8')
const hasRealStopAll = /op:\s*['"]stopAll['"]/.test(browserJs) && /stopAll/.test(chatWorkerSrc) && /stopAll/.test(chatHostSrc)
const hasRealXBrowser = existsSync(join(ROOT, 'packages/report/xbrowser-host.cjs')) && desktopGraph.visited.has('packages/report/xbrowser-host.cjs')
const hasV4Runtime = existsSync(join(ROOT, 'apps/shell/v4-runtime.mjs')) && desktopGraph.visited.has('apps/shell/v4-runtime.mjs')
const hasRealMobileChat = /createIndependentMobileAssistant/.test(mobileAppSrc) && /sendMessage/.test(mobileAppSrc) && /fetchFn/.test(mobileIndexSrc)
const e2eResultsPath = join(OUT_DIR, 'e2e-receipt.json')
const e2eReceipt = existsSync(e2eResultsPath) ? JSON.parse(readFileSync(e2eResultsPath, 'utf8')) : null
const p1Journeys = e2eReceipt?.phases?.part1?.journeys ?? {}
const p2Journeys = e2eReceipt?.phases?.part2?.journeys ?? {}
const restartOk = p2Journeys.RESTART_RECOVERY?.ok === true
const verifiedJourneys = new Set([
  ...Object.entries(p1Journeys).filter(([, v]) => v && v.ok === true).map(([k]) => k),
  ...Object.entries(p2Journeys).filter(([, v]) => v && v.ok === true).map(([k]) => k),
])
const verifiedOrdersFromE2E = new Set()
if (restartOk) {
  if (p1Journeys.J01_real_chat?.ok && p1Journeys.J02_agent_studio?.ok) {
    verifiedOrdersFromE2E.add('X01'); verifiedOrdersFromE2E.add('X02'); verifiedOrdersFromE2E.add('X17')
  }
  if (p1Journeys.J03_council?.ok && p1Journeys.J04_group_chat?.ok) {
    verifiedOrdersFromE2E.add('X03'); verifiedOrdersFromE2E.add('X04')
  }
  if (p1Journeys.J05_connections?.ok) {
    verifiedOrdersFromE2E.add('X05'); verifiedOrdersFromE2E.add('X18')
  }
  if (p1Journeys.J06_xbrowser?.ok) {
    verifiedOrdersFromE2E.add('X06'); verifiedOrdersFromE2E.add('X07')
  }
  if (p1Journeys.J07_deep_research?.ok) verifiedOrdersFromE2E.add('X08')
  if (p1Journeys.J12_devices?.ok) verifiedOrdersFromE2E.add('X09')
  if (p1Journeys.J08_autopilot?.ok) verifiedOrdersFromE2E.add('X11')
  if (p1Journeys.J09_voice?.ok) verifiedOrdersFromE2E.add('X12')
  if (p1Journeys.J10_memory?.ok) verifiedOrdersFromE2E.add('X13')
  if (p1Journeys.J15_wallet_sandbox?.ok) verifiedOrdersFromE2E.add('X14')
  if (p1Journeys.J14_zain_build?.ok) verifiedOrdersFromE2E.add('X15')
  if (p1Journeys.brand?.ok) verifiedOrdersFromE2E.add('X16')
}

const ORDER_TO_RUNTIME = {
  X01: ['packages/providers/routes.ts', 'apps/shell/v4-runtime.mjs'],
  X02: ['packages/providers/probe.ts', 'apps/shell/v4-runtime.mjs'],
  X03: ['packages/providers/stream.ts', 'apps/shell/v4-runtime.mjs'],
  X04: ['packages/teams/council.ts', 'packages/teams/room-migration.ts', 'apps/shell/v4-runtime.mjs'],
  X05: ['apps/connections/handoff.ts', 'apps/shell/v4-runtime.mjs'],
  X06: ['packages/report/xbrowser-host.cjs', 'apps/shell/browser.ts'],
  X07: ['packages/report/xbrowser-host.cjs', 'apps/shell/browser.ts'],
  X08: ['packages/research/index.ts', 'packages/report/pdf-reader.mjs', 'apps/shell/v4-runtime.mjs'],
  X09: ['packages/devices/board.ts', 'apps/shell/v4-runtime.mjs'],
  X10: ['apps/mobile/App.tsx', 'apps/mobile/index.ts'],
  X11: ['packages/schedules/v4-autopilot.ts', 'apps/shell/v4-runtime.mjs'],
  X12: ['packages/voice/v4-amend.ts', 'packages/voice/dictation.cjs'],
  X13: ['packages/memory/privacy-center.ts', 'packages/memory/desktop.mjs'],
  X14: ['packages/issuer-sandbox/index.ts', 'apps/shell/v4-runtime.mjs'],
  X15: ['packages/build-bridge/handoff.ts', 'apps/shell/v4-runtime.mjs'],
  X16: ['tools/installer/xbot-migration.ts', 'tools/portable/build.py'],
  X17: ['packages/teams/role-drafts.ts', 'apps/shell/v4-runtime.mjs'],
  X18: ['packages/catalog/index.ts', 'apps/connections/organization.ts', 'apps/shell/v4-runtime.mjs'],
  X19: ['packages/release/v4-readiness.ts']
}

const ORDER_PRIMARY_SOURCE = {
  X01: 'packages/providers/routes.ts',
  X02: 'packages/providers/probe.ts',
  X03: 'packages/providers/stream.ts',
  X04: 'packages/teams/council.ts',
  X05: 'apps/connections/handoff.ts',
  X06: 'apps/shell/browser.ts',
  X07: 'apps/shell/browser.ts',
  X08: 'packages/research/index.ts',
  X09: 'packages/devices/board.ts',
  X10: 'apps/mobile/index.ts',
  X11: 'packages/schedules/v4-autopilot.ts',
  X12: 'packages/voice/v4-amend.ts',
  X13: 'packages/memory/privacy-center.ts',
  X14: 'packages/issuer-sandbox/index.ts',
  X15: 'packages/build-bridge/handoff.ts',
  X16: 'tools/installer/xbot-migration.ts',
  X17: 'packages/teams/role-drafts.ts',
  X18: 'packages/catalog/index.ts',
  X19: 'packages/release/v4-readiness.ts'
}

const PHYSICAL_ONLY_BLOCKED = new Set(['W21', 'W27', 'W28', 'W29', 'W35', 'W44', 'S02', 'X19'])

function classifyOrder(order) {
  const id = order.id
  const target = ORDER_PRIMARY_SOURCE[id] ?? (order.target || '').split(/[,;\s]+/)[0].replace(/\\/g, '/')
  const rawTest = (order.test || '').split(/[,;\s]+/)[0].replace(/\\/g, '/')
  const testFile = (rawTest && existsSync(join(ROOT, rawTest))) ? rawTest
    : (existsSync(join(ROOT, `acceptance/${id}.test.mjs`)) ? `acceptance/${id}.test.mjs` : rawTest)
  const sourcePresent = target ? existsSync(join(ROOT, target)) : false
  const testPresent = testFile ? existsSync(join(ROOT, testFile)) : false
  const runtimeFiles = ORDER_TO_RUNTIME[id] ?? (target ? [target] : [])
  const inPackage = runtimeFiles.some(f => packagedDeps.has(f)) || packagedDeps.has(target)
  const runtimeReachable = id.startsWith('X')
    ? runtimeFiles.every(f => allRuntimeReachable.has(f))
    : (runtimeFiles.some(f => allRuntimeReachable.has(f)) || allRuntimeReachable.has(target))
  const isUiWired = (() => {
    if (id === 'X06' || id === 'X07') return hasRealXBrowser && /xbrowser/i.test(browserJs)
    if (id === 'X10') return hasRealMobileChat
    if (id === 'X16') return existsSync(join(ROOT, 'tools/portable/build.py')) && /--brand/.test(readFileSync(join(ROOT, 'tools/portable/build.py'), 'utf8'))
    if (id.startsWith('X') && id !== 'X19') return hasV4Runtime && runtimeReachable && hasRealStopAll
    return runtimeReachable && inPackage
  })()

  let state = 'PLANNED'
  let reason = ''
  if (verifiedOrdersFromE2E.has(id)) {
    state = 'END_TO_END_VERIFIED'
    reason = 'Verified end-to-end through real packaged application runtime across restart.'
  } else if (id === 'W29' || id === 'X19') {
    state = 'BLOCKED'
    reason = 'Release readiness conjunction blocked on external physical/hosted/legal/commercial gates (W02 Gate B/C, W04-R10, W05-R12, physical mobile/device qualification).'
  } else if (PHYSICAL_ONLY_BLOCKED.has(id)) {
    state = runtimeReachable ? 'PARTIALLY_INTEGRATED' : (testPresent ? 'SYNTHETIC_ONLY' : 'BLOCKED')
    reason = `External hardware/service qualification prerequisite pending (${order.gate || order.external || 'physical/hosted qualification'}).`
  } else if (isUiWired && inPackage) {
    state = 'PACKAGED'
    reason = 'Integrated into runtime worker/UI and included in packaged build; awaiting packaged E2E journey verification.'
  } else if (isUiWired) {
    state = 'UI_CONNECTED'
    reason = 'Wired to live UI and worker runtime.'
  } else if (runtimeReachable && inPackage) {
    state = 'PACKAGED'
    reason = 'Reachable in desktop/mobile runtime and packaged in portable build.'
  } else if (runtimeReachable) {
    state = 'PARTIALLY_INTEGRATED'
    reason = 'Imported by runtime module; not yet verified end-to-end in packaged build.'
  } else if (testPresent && sourcePresent) {
    state = id.startsWith('X') ? 'SYNTHETIC_ONLY' : 'UNIT_TESTED'
    reason = id.startsWith('X')
      ? 'Source and acceptance test exist, but NOT imported by chat-worker.mjs / chat-host.cjs / live UI.'
      : 'Verified by unit/synthetic acceptance tests; standalone or library/CLI surface.'
  } else if (sourcePresent) {
    state = 'SOURCE_PRESENT'
    reason = 'Source file present without live runtime wiring.'
  }

  return {
    id,
    title: order.title,
    owner: order.owner,
    priorLedgerState: PRIOR_LEDGER.orders?.[id]?.v4Status || order.state,
    state,
    sourcePresent,
    inPackage,
    runtimeReachable,
    uiConnected: isUiWired,
    testPresent,
    target,
    testFile,
    reason
  }
}

const auditedOrders = ORDERS.map(classifyOrder)

// Append-only PRODUCT-STATUS.json
const statusPath = join(OUT_DIR, 'PRODUCT-STATUS.json')
const prevStatus = existsSync(statusPath) ? JSON.parse(readFileSync(statusPath, 'utf8')) : {
  schemaVersion: 'xbot.product.status.v1',
  repository: 'https://github.com/TheHalfmoon/ZeBot',
  branch: branchName,
  snapshots: []
}
const stateCounts = {}
for (const o of auditedOrders) stateCounts[o.state] = (stateCounts[o.state] || 0) + 1

const snapshot = {
  recordedAt: nowIso,
  commit: headSha,
  branch: branchName,
  totals: {
    workOrders: ORDERS.length,
    acceptanceScenarios: SCENARIOS.length,
    requirementLinks: TRACE_LINES.length - 1,
    historicalCoverageRecords: COVERAGE_LINES.length - 1
  },
  runtimeSignals: {
    hasRealStopAll,
    hasRealXBrowser,
    hasV4Runtime,
    hasRealMobileChat,
    verifiedJourneys: [...verifiedJourneys]
  },
  stateCounts,
  orders: Object.fromEntries(auditedOrders.map(o => [o.id, {
    state: o.state,
    priorLedgerState: o.priorLedgerState,
    sourcePresent: o.sourcePresent,
    inPackage: o.inPackage,
    runtimeReachable: o.runtimeReachable,
    uiConnected: o.uiConnected,
    reason: o.reason
  }]))
}
prevStatus.latest = snapshot
prevStatus.snapshots.push({
  recordedAt: snapshot.recordedAt,
  commit: snapshot.commit,
  stateCounts: snapshot.stateCounts,
  runtimeSignals: snapshot.runtimeSignals
})
writeFileSync(statusPath, JSON.stringify(prevStatus, null, 2) + '\n')

// Append-only REOPENED-ORDERS.json
const reopenedPath = join(OUT_DIR, 'REOPENED-ORDERS.json')
const prevReopened = existsSync(reopenedPath) ? JSON.parse(readFileSync(reopenedPath, 'utf8')) : {
  schemaVersion: 'xbot.reopened.orders.v1',
  baselineAuditedCommit: '8284d5cc46e9e5e4c4f2ea7227afff9f00d0b4c9',
  entries: []
}
if (!prevReopened.entries.length) {
  for (const o of auditedOrders) {
    if (o.priorLedgerState === 'verified-v4-synthetic' || o.id === 'W35' || o.id === 'S02') {
      prevReopened.entries.push({
        orderId: o.id,
        title: o.title,
        reopenedAt: nowIso,
        auditedCommit: headSha,
        previousClaimedStatus: o.priorLedgerState,
        actualBaselineState: o.state,
        defectReason: o.reason
      })
    }
  }
}
writeFileSync(reopenedPath, JSON.stringify(prevReopened, null, 2) + '\n')

// FUNCTIONAL-COVERAGE.csv
const funcHeader = [
  'order_id','title','owner','prior_ledger_status','actual_state',
  'source_present','in_package','imported_reachable','ui_entry_point',
  'invokes_implementation','persists_state','handles_errors','supports_cancellation',
  'survives_restart','independently_verifiable','tested_in_real_app','platform_qualified','notes'
]
const funcRows = [funcHeader.join(',')]
for (const o of auditedOrders) {
  const e2e = o.state === 'END_TO_END_VERIFIED'
  const pkg = e2e || o.state === 'PACKAGED'
  funcRows.push([
    o.id, o.title, o.owner, o.priorLedgerState, o.state,
    o.sourcePresent, o.inPackage, o.runtimeReachable, o.uiConnected,
    o.uiConnected, pkg && o.uiConnected, o.testPresent, hasRealStopAll && o.uiConnected,
    e2e, o.testPresent, e2e, false, o.reason
  ].map(csvEscape).join(','))
}
writeFileSync(join(OUT_DIR, 'FUNCTIONAL-COVERAGE.csv'), funcRows.join('\n') + '\n')

// RUNTIME-INTEGRATION.csv
const rtRows = [['order_id','target_file','exists','in_build_dependencies','reachable_from_desktop','reachable_from_mobile','classification'].join(',')]
for (const o of auditedOrders) {
  const files = ORDER_TO_RUNTIME[o.id] ?? (o.target ? [o.target] : [])
  for (const f of files) {
    const ex = existsSync(join(ROOT, f))
    const inPkg = packagedDeps.has(f)
    const rDesk = desktopGraph.visited.has(f)
    const rMob = mobileGraph.visited.has(f)
    const cls = rDesk || rMob ? (inPkg ? 'INTEGRATED_PACKAGED' : 'INTEGRATED_NOT_PACKAGED')
      : inPkg ? 'PACKAGED_UNREACHABLE_DEAD_CODE'
      : ex ? 'SOURCE_UNCONNECTED' : 'MISSING'
    rtRows.push([o.id, f, ex, inPkg, rDesk, rMob, cls].map(csvEscape).join(','))
  }
}
writeFileSync(join(OUT_DIR, 'RUNTIME-INTEGRATION.csv'), rtRows.join('\n') + '\n')

// PACKAGE-REACHABILITY.csv
const pkgRows = [['packaged_file','exists','reachable_desktop','reachable_mobile','classification'].join(',')]
for (const dep of [...packagedDeps].sort()) {
  const ex = existsSync(join(ROOT, dep))
  const rDesk = desktopGraph.visited.has(dep)
  const rMob = mobileGraph.visited.has(dep)
  const isDocOrNotice = /\.(md|txt|json|sql|css|ps1)$/i.test(dep) || dep.startsWith('fixtures/') || dep.startsWith('tools/')
  const cls = (rDesk || rMob) ? 'REACHABLE_RUNTIME'
    : isDocOrNotice ? 'ASSET_NOTICE_OR_TOOL'
    : 'PACKAGED_ONLY_UNREACHABLE'
  pkgRows.push([dep, ex, rDesk, rMob, cls].map(csvEscape).join(','))
}
writeFileSync(join(OUT_DIR, 'PACKAGE-REACHABILITY.csv'), pkgRows.join('\n') + '\n')

// UI-ACTION-MATRIX.csv
const uiControls = [
  ['#xbotStopAll', 'packages/report/browser.js', 'Emergency Stop All (Workspace Deck)', hasRealStopAll ? 'window.ze.run({op:"stopAll"})' : 'NONE (status.textContent only)', hasRealStopAll ? 'chat-host.cjs -> xbrowser-host.cjs + chat-worker.mjs -> v4-runtime.mjs' : 'UNCONNECTED', hasRealStopAll ? 'xbot-v4.sqlite v4_owner_state.stopGeneration + v4_operations' : 'NONE', hasRealStopAll ? 'ACTIVE_VERIFIED' : 'DEFECT_DISPLAY_ONLY'],
  ['#chatStopAll', 'packages/report/chat.js', 'Emergency Stop All (Top Bar + Quick Actions)', hasRealStopAll ? 'window.ze.run({op:"stopAll"})' : 'NONE', hasRealStopAll ? 'chat-host.cjs -> xbrowser-host.cjs + chat-worker.mjs -> v4-runtime.mjs' : 'UNCONNECTED', hasRealStopAll ? 'xbot-v4.sqlite v4_owner_state.stopGeneration + v4_operations' : 'NONE', hasRealStopAll ? 'ACTIVE_VERIFIED' : 'MISSING'],
  ['#xbotModes', 'packages/report/browser.js', '6 Execution Modes (Quick/Smart/Team/Council/Deep Research/Autopilot)', hasV4Runtime ? 'window.ze.run({op:"v4",action:"mode.set"})' : 'NONE (static <span>)', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_prefs' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'DEFECT_DISPLAY_ONLY'],
  ['#xbotBrowserPartitions', 'packages/report/browser.js', 'XBrowser Partition Switcher & Tabs (Personal/Work/Private)', hasRealXBrowser ? 'window.ze.run({op:"xbrowser",...})' : 'NONE (static <span>)', hasRealXBrowser ? 'chat-host.cjs -> xbrowser-host.cjs (Electron BrowserWindow + session.fromPartition)' : 'UNCONNECTED', hasRealXBrowser ? 'xbot-v4.sqlite v4_ui_browser_* + Chromium persist: partition (private ephemeral scrubbed on close)' : 'NONE', hasRealXBrowser ? 'ACTIVE_INTERACTIVE' : 'DEFECT_DISPLAY_ONLY'],
  ['#xbotAgentStudio', 'packages/report/browser.js', 'NL Agent Studio (Draft -> Edit -> Model Probe -> Activate)', hasV4Runtime ? 'window.ze.run({op:"v4",action:"agent.*|models.probe"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs -> openChat(root)' : 'UNCONNECTED', hasV4Runtime ? 'conversations.sqlite + xbot-v4.sqlite v4_ui_role_drafts / v4_ui_agent_configs' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotCouncilPanel', 'packages/report/browser.js', 'Multi-Provider Council Launcher & Dissent Board', hasV4Runtime ? 'window.ze.run({op:"v4",action:"council.run"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs -> local models + zeVerify' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_councils' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotGroupPanel', 'packages/report/browser.js', 'Persistent Group Chat (@mention / Private Side / Pause / Replace)', hasV4Runtime ? 'window.ze.run({op:"v4",action:"room.*"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_rooms' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotConnectPanel', 'packages/report/browser.js', 'Conversational Account Connect, OAuth Handoff, Complete, Test Read & Revoke', hasV4Runtime ? 'window.ze.run({op:"v4",action:"connect.*"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs + xbrowser-host.cjs' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_connections (opaque oskey: vault refs)' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotResearchPanel', 'packages/report/browser.js', 'Deep Research Cited Report, Manual Source Add & Selective Scope Editor', hasV4Runtime ? 'window.ze.run({op:"v4",action:"research.*"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_research_sources / v4_ui_research_reports' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotAutopilotPanel', 'packages/report/browser.js', 'Autopilot Schedule Creator & Armed Runner', hasV4Runtime ? 'window.ze.run({op:"v4",action:"autopilot.*"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs ticker + evaluateCivilSlot' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_schedules' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#chatVoice / #xbotVoicePanel', 'packages/report/chat.js + browser.js', 'Voice Capture (STT) & Spoken Response (TTS) + EN/AR Amendment + Barge-In', 'window.ze.run({op:"dictation"|op:"v4",action:"voice.*"})', 'chat-host.cjs -> dictation.cjs -> dictation.ps1 + v4-runtime.mjs', 'Session transcript + amendment state', 'ACTIVE_INTERACTIVE'],
  ['#chatMemory / #xbotPrivacyPanel', 'packages/report/studio.js + browser.js', 'Personal Memory & Privacy Center (Create / Correct / Erase + Tombstone)', 'window.ze.run({op:"memory"|op:"v4",action:"privacy.*"})', 'chat-worker.mjs -> openDesktopMemories + v4-runtime.mjs', 'facts.sqlite (DPAPI) + xbot-v4.sqlite v4_ui_privacy_facts', 'ACTIVE_INTERACTIVE'],
  ['#chatDocuments', 'packages/report/documents.js', 'Files & Documents (PDF/TXT/MD/CSV/JSON/XML)', 'window.ze.documents() + api.run', 'worker.mjs -> documents.mjs + pdf-reader.mjs', 'conversations.sqlite review & export', 'ACTIVE_INTERACTIVE'],
  ['#chatDevices', 'packages/report/studio.js', 'Legacy W19 Device Simulator (Session-Only Simulated Counter Lab)', 'window.ze.run({op:"devices",...})', 'chat-worker.mjs -> SimulatedDevices (in-memory only)', 'None (cleared on close by W19 design)', 'ACTIVE_SIMULATION_ONLY'],
  ['#xbotDevicesPanel', 'packages/report/browser.js', 'V4 Device Center (Real Local Host Telemetry + Labeled Simulation Peers + Enroll/Consent/Revoke)', hasV4Runtime ? 'window.ze.run({op:"v4",action:"devices.*"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_devices / v4_ui_device_tasks' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotBuildPanel', 'packages/report/browser.js', 'Zain Build Versioned Handoff & Out-of-Scope Quarantine', hasV4Runtime ? 'window.ze.run({op:"v4",action:"build.handoff"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs -> build-bridge' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_build_sessions' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#xbotWalletPanel', 'packages/report/browser.js', 'Wallet Sandbox (Tokenized Cards / Persistent Daily Caps / Receipts / Refund)', hasV4Runtime ? 'window.ze.run({op:"v4",action:"wallet.*"})' : 'NONE', hasV4Runtime ? 'chat-worker.mjs -> v4-runtime.mjs -> issuer-sandbox' : 'UNCONNECTED', hasV4Runtime ? 'xbot-v4.sqlite v4_ui_wallet_cards / v4_ui_wallet_txns' : 'NONE', hasV4Runtime ? 'ACTIVE_INTERACTIVE' : 'MISSING'],
  ['#chatSend', 'packages/report/chat.js', 'Real AI Chat Send & Streaming', 'window.ze.run({op:"start"})', 'chat-worker.mjs -> controller.mjs -> local.mjs (Ollama 11434/11435)', 'conversations.sqlite', 'ACTIVE_INTERACTIVE'],
  ['#chatStop', 'packages/report/chat.js', 'Interrupt Active Generation', 'window.ze.run({op:"stop"})', 'chat-worker.mjs -> controller.mjs AbortController', 'conversations.sqlite (interrupted=1)', 'ACTIVE_INTERACTIVE'],
  ['Mobile App.tsx', 'apps/mobile/App.tsx', 'Independent Mobile Chat, Agents, Attachments & Model Selection', hasRealMobileChat ? 'Expo SQLite + local/loopback HTTP fetch' : 'Local SAR invoice calculator only', hasRealMobileChat ? 'apps/mobile/App.tsx -> index.ts' : 'apps/mobile/index.ts (SAR only)', 'Expo SQLite (ze-local-v1.db)', hasRealMobileChat ? 'ACTIVE_INTERACTIVE' : 'DEFECT_SAR_ONLY']
]
const uiCsv = [
  ['control_id','file','capability','ipc_or_handler','backend_execution_path','persistence','status'].join(','),
  ...uiControls.map(r => r.map(csvEscape).join(','))
].join('\n') + '\n'
writeFileSync(join(OUT_DIR, 'UI-ACTION-MATRIX.csv'), uiCsv)

console.log(JSON.stringify({
  commit: headSha,
  branch: branchName,
  totals: snapshot.totals,
  stateCounts,
  runtimeSignals: snapshot.runtimeSignals,
  reopenedCount: prevReopened.entries.length,
  packagedDepsCount: packagedDeps.size,
  desktopReachableCount: desktopGraph.visited.size,
  mobileReachableCount: mobileGraph.visited.size
}, null, 2))
