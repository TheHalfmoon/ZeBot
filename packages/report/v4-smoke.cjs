// Packaged Electron XBot V4 End-to-End Vertical Journey Verifier.
// Drives the ACTUAL packaged XBot.exe / ZeBot.exe UI across real process
// restarts (part1 -> quit -> part2 relaunch against the same disposable profile).
const {writeFileSync, mkdirSync} = require('node:fs')
const {join} = require('node:path')
const {setTimeout: pause} = require('node:timers/promises')

module.exports = async function (view, folder, phase, brandConfig) {
  mkdirSync(folder, {recursive: true})
  const report = {
    phase,
    brand: brandConfig?.brand || 'ZeBot',
    startedAt: new Date().toISOString(),
    journeys: {},
    screenshots: [],
    completed: false,
  }
  const outPath = join(folder, `v4-${phase}.json`)
  const save = () => writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n')

  const dom = (fn, ...args) => view.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')')
  async function wait(label, fn, timeoutMs = 45000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const val = await dom(fn)
      if (val) return val
      await pause(80)
    }
    throw Error(`Timeout waiting for ${label}`)
  }
  async function capture(name) {
    await dom(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))
    for (let i = 0; i < 5; i++) {
      await pause(160)
      try {
        const img = await view.capturePage(undefined, {stayHidden: true})
        if (img.isEmpty()) continue
        const file = `v4-${phase}-${name}.png`
        writeFileSync(join(folder, file), img.toPNG())
        report.screenshots.push(file)
        save()
        return file
      } catch (e) {
        if (!String(e).includes('UnknownVizError')) throw e
      }
    }
    throw Error(`Capture failed for ${name}`)
  }

  // Wait for chat UI to bind and initialize
  await wait('chat ready', () => Boolean(document.getElementById('chatPrompt') && document.getElementById('chatXBotV4') && !document.getElementById('chatXBotV4').disabled))

  if (phase === 'part1') {
    const webBase = process.env.XBOT_TEST_WEB_URL
    if (!webBase) throw Error('XBOT_TEST_WEB_URL required')

    // Brand & About verification (Section 7)
    const brandCheck = await dom(() => {
      document.getElementById('chatAbout').click()
      const title = document.title
      const aboutText = document.getElementById('aboutPanel')?.textContent || ''
      const overflow = document.documentElement.scrollWidth > window.innerWidth
      document.getElementById('aboutClose')?.click()
      return {title, aboutText, overflow}
    })
    report.journeys.brand = {ok: brandCheck.title === (brandConfig?.brand || 'ZeBot') && !brandCheck.overflow, ...brandCheck}
    save()

    // Journey 1: Real AI Chat with installed local model (qwen2.5-coder:1.5b on 127.0.0.1:11435), streaming, interrupt, persistence
    await dom(async () => {
      document.getElementById('chatModel').click()
    })
    await wait('model dialog', () => Boolean(document.getElementById('chatProvider')))
    await dom(() => {
      const p = document.getElementById('chatProvider')
      p.value = 'ollama-local'
      p.dispatchEvent(new Event('change', {bubbles: true}))
    })
    await wait('ollama models discovered', () => {
      const sel = document.getElementById('chatModels')
      return sel && sel.options.length > 0 && !document.getElementById('chatApply').disabled
    }, 30000)
    await dom(() => {
      const sel = document.getElementById('chatModels')
      sel.value = 'qwen2.5-coder:1.5b'
      sel.dispatchEvent(new Event('change', {bubbles: true}))
      document.getElementById('chatApply').click()
    })
    await wait('model applied', () => !document.getElementById('chatDialog').open && document.getElementById('chatModel').title.includes('qwen2.5-coder:1.5b'))

    // Send real unseen question and observe genuine streaming
    await dom(() => {
      const box = document.getElementById('chatMessages')
      delete box.dataset.sawStream
      const obs = new MutationObserver(() => {
        if (document.getElementById('chatStream')?.textContent?.trim()) {
          box.dataset.sawStream = 'true'
          obs.disconnect()
        }
      })
      obs.observe(box, {childList: true, subtree: true, characterData: true})
      const p = document.getElementById('chatPrompt')
      p.value = 'Name three colors of the visible rainbow in one short sentence.'
      p.dispatchEvent(new Event('input', {bubbles: true}))
      document.getElementById('chatSend').click()
    })
    await wait('first answer done', () => document.querySelectorAll('#chatMessages article').length >= 2 && !document.getElementById('chatStream'), 120000)
    const j1Turn1 = await dom(() => ({
      sawStream: document.getElementById('chatMessages').dataset.sawStream === 'true',
      reply: document.querySelector('#chatMessages article:last-child .z-content')?.innerText || '',
    }))
    await capture('j1-real-chat-en-light')

    // Send a longer prompt and interrupt mid-stream with #chatStop
    await dom(() => {
      const p = document.getElementById('chatPrompt')
      p.value = 'Write a 400 word detailed history of maritime navigation compasses from ancient times to modern satellites.'
      p.dispatchEvent(new Event('input', {bubbles: true}))
      document.getElementById('chatSend').click()
    })
    await wait('long stream started', () => Boolean(document.getElementById('chatStream')?.textContent?.trim()), 60000)
    await dom(() => document.getElementById('chatStop').click())
    await wait('stream interrupted', () => !document.getElementById('chatStream') && document.querySelectorAll('#chatMessages article').length >= 4, 20000)
    const j1Interrupted = await dom(() => /Interrupted|انقطع/.test(document.querySelector('#chatMessages article:last-child strong')?.textContent || ''))
    report.journeys.J01_real_chat = {ok: Boolean(j1Turn1.reply.trim() && j1Interrupted), sawStream: j1Turn1.sawStream, replyPreview: j1Turn1.reply.slice(0, 120), interrupted: j1Interrupted}
    save()

    // Open the XBot V4 Workspace Deck
    await dom(() => document.getElementById('chatXBotV4').click())
    await wait('v4 deck open', () => Boolean(document.getElementById('xbotV4Deck') && document.getElementById('xbotBrowserUrl')))

    // Finding 2: Interactive Mode Switching
    await dom(() => document.getElementById('xbotMode-council').click())
    await wait('council mode pressed', () => document.getElementById('xbotMode-council')?.getAttribute('aria-pressed') === 'true')
    await dom(() => document.getElementById('xbotNav-browser').click())
    await capture('v4-deck-browser-en')

    // Finding 3 & Journey 6: Real Electron Partitioned XBrowser (Personal + Work + Private Ephemeral)
    const j6 = await dom(async (base) => {
      // 1. Open Personal tab on Page 1, navigate to Page 2, Back, Forward, set persistent storage, bookmark & capture
      const p1 = await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'personal', url: base + '/page1'})
      const nav2 = await window.ze.run({op: 'xbrowser', action: 'navigate', tabId: p1.tab.tabId, url: base + '/page2'})
      const back = await window.ze.run({op: 'xbrowser', action: 'back', tabId: p1.tab.tabId})
      const fwd = await window.ze.run({op: 'xbrowser', action: 'forward', tabId: p1.tab.tabId})
      await window.ze.run({op: 'xbrowser', action: 'setStorageProbe', tabId: p1.tab.tabId, key: 'xbot_part', value: 'personal-cookie-value'})
      const extPersonal = await window.ze.run({op: 'xbrowser', action: 'extractPage', tabId: p1.tab.tabId})
      const preview = await window.ze.run({op: 'xbrowser', action: 'capturePreview', tabId: p1.tab.tabId})
      const bm = await window.ze.run({op: 'xbrowser', action: 'bookmark', tabId: p1.tab.tabId})
      // Capture both pages into Deep Research
      await window.ze.run({op: 'v4', action: 'research.addSource', sourceId: 'web-p2', title: extPersonal.title, urlOrPath: extPersonal.url, excerpt: extPersonal.text})
      // Trigger real download quarantine
      await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'work', url: base + '/download'})
      // Open Private ephemeral tab, verify personal cookie is NOT visible, set private cookie, verify zero bridge
      const priv = await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'private', url: base + '/private-page'})
      const privBefore = await window.ze.run({op: 'xbrowser', action: 'readStorageProbe', tabId: priv.tab.tabId, key: 'xbot_part'})
      await window.ze.run({op: 'xbrowser', action: 'setStorageProbe', tabId: priv.tab.tabId, key: 'xbot_priv', value: 'ephemeral-secret-99'})
      const extPriv = await window.ze.run({op: 'xbrowser', action: 'extractPage', tabId: priv.tab.tabId})
      // Delegate & Human Takeover on Personal tab + verify GL11 agent lease revocation blocks post-takeover action
      const leaseRes = await window.ze.run({op: 'xbrowser', action: 'delegateLease', tabId: p1.tab.tabId, agentId: 'research-agent'})
      const taken = await window.ze.run({op: 'xbrowser', action: 'takeover', tabId: p1.tab.tabId})
      let leaseRevokedBlocked = false
      try {
        await window.ze.run({op: 'xbrowser', action: 'navigate', tabId: p1.tab.tabId, url: base + '/page1', agentLeaseId: leaseRes.lease.leaseId})
      } catch (e) { leaseRevokedBlocked = String(e?.message || e).includes('LEASE_REVOKED') }
      // Capture page 1 as second research source
      const p1Tab = await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'personal', url: base + '/page1'})
      const extP1 = await window.ze.run({op: 'xbrowser', action: 'extractPage', tabId: p1Tab.tab.tabId})
      await window.ze.run({op: 'v4', action: 'research.addSource', sourceId: 'web-p1', title: extP1.title, urlOrPath: extP1.url, excerpt: extP1.text})
      // Block forbidden file:// URL and unauthorized local Ollama port SSRF
      let blockedFile = false
      try {
        await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'personal', url: 'file:///C:/Windows/win.ini'})
      } catch { blockedFile = true }
      let blockedOllamaSsrf = false
      try {
        await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'personal', url: 'http://127.0.0.1:11435/api/tags'})
      } catch { blockedOllamaSsrf = true }

      return {
        page2Title: nav2.tab.title,
        backUrl: back.tab.url,
        fwdUrl: fwd.tab.url,
        personalHasBridge: extPersonal.hasBridge,
        privateHasBridge: extPriv.hasBridge,
        privateSawPersonalCookie: Boolean(privBefore.local || (privBefore.cookie || '').includes('personal-cookie-value')),
        previewNonEmpty: !preview.empty && preview.size.width > 0,
        bookmarked: bm.bookmarked,
        takeoverRevoked: taken.revoked && taken.takenOverByUser,
        leaseRevokedBlocked,
        blockedFile,
        blockedOllamaSsrf,
      }
    }, webBase)
    let dlList = []
    for (let i = 0; i < 40; i++) {
      dlList = await dom(async () => (await window.ze.run({op: 'xbrowser', action: 'list'})).downloads)
      if (dlList.some((d) => d.status === 'quarantined_ready' && d.sha256)) break
      await pause(150)
    }
    report.journeys.J06_xbrowser = {
      ok: Boolean(
        j6.page2Title.includes('Page Two') &&
        j6.backUrl.endsWith('/page1') &&
        j6.fwdUrl.endsWith('/page2') &&
        !j6.personalHasBridge &&
        !j6.privateHasBridge &&
        !j6.privateSawPersonalCookie &&
        j6.previewNonEmpty &&
        j6.bookmarked &&
        j6.takeoverRevoked &&
        j6.leaseRevokedBlocked &&
        j6.blockedFile &&
        j6.blockedOllamaSsrf &&
        dlList.some((d) => d.status === 'quarantined_ready' && d.sha256)
      ),
      ...j6,
      downloadCount: dlList.length,
      downloads: dlList.map((d) => ({filename: d.filename, status: d.status, sha256: d.sha256})),
    }
    save()

    // Journey 2: Agent Studio (NL draft -> edit -> probe local models -> activate)
    await dom(() => document.getElementById('xbotNav-studio').click())
    await dom(async () => {
      document.getElementById('xbotAgentGoal').value = 'Create a concise procurement analyst who checks invoice totals and never spends money'
      document.getElementById('xbotAgentDraftBtn').click()
    })
    await wait('draft created', () => Boolean(document.getElementById('xbotAgentName').value))
    await dom(() => document.getElementById('xbotProbeModelsBtn').click())
    await wait('models probed in studio', () => document.getElementById('xbotAgentModel').options.length >= 2, 20000)
    await dom(() => {
      document.getElementById('xbotAgentName').value = 'Nova Analyst'
      document.getElementById('xbotAgentInstructions').value = 'Start every reply with NOVA: and keep answers under 20 words.'
      const sel = document.getElementById('xbotAgentModel')
      const opt = [...sel.options].find((o) => o.value.includes('llama3.2:3b'))
      if (opt) sel.value = opt.value
      document.getElementById('xbotAgentActivateBtn').click()
    })
    await wait('agent activated', () => document.getElementById('xbotV4Status').textContent.includes('Nova Analyst'), 15000)
    await capture('j2-agent-studio')
    report.journeys.J02_agent_studio = {ok: true, agentName: 'Nova Analyst', model: 'llama3.2:3b'}
    save()

    // Journey 3: Multi-Provider / Multi-Model Council (qwen2.5-coder:1.5b + llama3.2:3b + zeVerify)
    await dom(() => document.getElementById('xbotNav-council').click())
    const j3 = await dom(async () => {
      const res = await window.ze.run({
        op: 'v4',
        action: 'council.run',
        question: 'Calculate the total. Invoice lines list 17 and 25 units. A memo claims 45. Review the contradiction using only this evidence. Start with the correct total, then briefly explain.',
        seats: [
          {botId: 'ze', name: 'Ze', provider: 'ollama-local', model: 'qwen2.5-coder:1.5b', instructions: 'Be concise.'},
          {botId: 'nova', name: 'Nova Analyst', provider: 'ollama-local', model: 'llama3.2:3b', instructions: 'Be concise.'},
        ],
      })
      return res.council
    })
    report.journeys.J03_council = {
      ok: Boolean(
        j3.proposals.length === 2 &&
        j3.distinctRoutesCount === 2 &&
        j3.deterministicVerification?.value === '42' &&
        j3.deterministicVerification?.conflict === true &&
        j3.proposals.every((p) => p.source === 'live-local-model' && p.proposal.length > 0)
      ),
      distinctRoutes: j3.distinctRoutesCount,
      verifiedValue: j3.deterministicVerification?.value,
      models: j3.proposals.map((p) => p.model),
    }
    save()

    // Journey 4: Persistent Group Chat (@mention, private side, pause, replace)
    const j4 = await dom(async () => {
      const created = await window.ze.run({
        op: 'v4',
        action: 'room.create',
        title: 'Launch Readiness Room',
        seats: [
          {botId: 'ze', name: 'Ze', provider: 'ollama-local', model: 'qwen2.5-coder:1.5b', instructions: 'Reply in under 12 words.'},
          {botId: 'nova', name: 'Nova', provider: 'ollama-local', model: 'llama3.2:3b', instructions: 'Reply in under 12 words.'},
        ],
      })
      const r1 = await window.ze.run({op: 'v4', action: 'room.send', roomId: created.room.roomId, text: '@Ze confirm local room online.', visibility: 'shared'})
      await window.ze.run({op: 'v4', action: 'room.pauseSeat', roomId: created.room.roomId, botId: 'nova', paused: true})
      const r2 = await window.ze.run({op: 'v4', action: 'room.send', roomId: created.room.roomId, text: '@Nova private check while paused', visibility: 'private-side'})
      const rep = await window.ze.run({
        op: 'v4', action: 'room.replaceSeat', roomId: created.room.roomId, oldBotId: 'nova',
        newSeat: {botId: 'auditor', name: 'Auditor', provider: 'ollama-local', model: 'qwen2.5-coder:1.5b', instructions: 'Reply concisely.'},
      })
      return {roomId: created.room.roomId, wokenR1: r1.wokenIds, wokenR2: r2.wokenIds, seatNames: rep.room.seats.map((s) => s.name)}
    })
    report.journeys.J04_group_chat = {
      ok: Boolean(j4.wokenR1.includes('ze') && !j4.wokenR1.includes('nova') && j4.wokenR2.length === 0 && j4.seatNames.includes('Auditor')),
      ...j4,
    }
    save()

    // Journey 5: Conversational Connection via real XBrowser OAuth2+PKCE handoff + auto-resume + revoke
    const j5 = await dom(async () => {
      const begin = await window.ze.run({
        op: 'v4', action: 'connect.begin',
        utterance: 'Connect my LinkedIn account and list upcoming items',
        pendingTask: 'List upcoming LinkedIn workspace items',
        useTestProvider: true,
      })
      const tab = await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'work', url: begin.authorizeUrl})
      await window.ze.run({op: 'xbrowser', action: 'clickSelector', tabId: tab.tab.tabId, selector: '#oauthApproveBtn'})
      const approved = await window.ze.run({op: 'xbrowser', action: 'extractPage', tabId: tab.tab.tabId})
      // Read code & state from approved POST /approve callback DOM (never leaked in URL query)
      const complete = await window.ze.run({
        op: 'v4', action: 'connect.complete',
        pendingId: begin.pendingId,
        code: approved.callbackCode,
        state: approved.callbackState,
      })
      const rev = await window.ze.run({op: 'v4', action: 'connect.revoke', connectionId: complete.connection.connectionId})
      return {
        serviceId: begin.serviceId,
        vaultRef: complete.connection.vaultRef,
        resumedStatus: complete.resumedResult?.status,
        resumedCount: complete.resumedResult?.items?.length || 0,
        revoked: rev.revoked,
      }
    })
    report.journeys.J05_connections = {
      ok: Boolean(j5.vaultRef?.startsWith('oskey:') && j5.resumedStatus === 'resumed_and_completed' && j5.resumedCount === 2 && j5.revoked),
      ...j5,
    }
    save()

    // Journey 7: Deep Research cited report from real XBrowser captures + selective scope edit
    const j7 = await dom(async () => {
      const rep = await window.ze.run({
        op: 'v4', action: 'research.generate',
        question: 'Summarize the findings from Page One and Page Two.',
        scopeText: 'Both controlled research pages',
      })
      const edit = await window.ze.run({
        op: 'v4', action: 'research.editScope',
        reportId: rep.report.reportId,
        scopeText: 'Page One only',
        excludeSourceIds: ['web-p2'],
      })
      return {
        claimCount: rep.report.claims.length,
        citationsResolved: rep.report.citationsResolved,
        invalidated: edit.invalidated.length,
        preserved: edit.preserved.length,
      }
    })
    report.journeys.J07_deep_research = {
      ok: Boolean(j7.claimCount >= 2 && j7.citationsResolved && j7.invalidated === 1 && j7.preserved >= 1),
      ...j7,
    }
    save()

    // Journey 8: Autopilot GUI schedule -> explicit enable -> executes -> host-asleep delay
    const j8 = await dom(async () => {
      const s = await window.ze.run({op: 'v4', action: 'autopilot.create', title: 'Local Health Check', prompt: 'Check status', targetDeviceId: 'local-host', intervalMs: 10000})
      const enabled = await window.ze.run({op: 'v4', action: 'autopilot.enable', scheduleId: s.schedule.scheduleId, enabled: true, runImmediately: true})
      await window.ze.run({op: 'v4', action: 'devices.setAwake', deviceId: 'sim-tablet-01', awake: false})
      const s2 = await window.ze.run({op: 'v4', action: 'autopilot.create', title: 'Sleeping Peer Task', prompt: 'Sync tablet', targetDeviceId: 'sim-tablet-01', intervalMs: 10000})
      const delayed = await window.ze.run({op: 'v4', action: 'autopilot.enable', scheduleId: s2.schedule.scheduleId, enabled: true, runImmediately: true})
      return {
        startedDisabled: s.schedule.enabled === false,
        firstRunStatus: enabled.executed[0]?.status,
        delayedStatus: delayed.executed[0]?.status,
      }
    })
    report.journeys.J08_autopilot = {
      ok: Boolean(j8.startedDisabled && j8.firstRunStatus === 'completed' && j8.delayedStatus === 'delayed_host_asleep'),
      ...j8,
    }
    save()

    // Journey 9: Voice EN/AR amendment + local TTS + barge-in interrupt
    const j9 = await dom(async () => {
      const enAmend = await window.ze.run({op: 'v4', action: 'voice.process', isFinal: true, text: 'Update everyone except Sara', locale: 'en'})
      const arAmend = await window.ze.run({op: 'v4', action: 'voice.process', isFinal: true, text: 'أرسل التقرير ما عدا سارة يوم 15', locale: 'ar'})
      const barge = await window.ze.run({op: 'v4', action: 'voice.bargeIn'})
      return {enAmend, arAmend, barge}
    })
    report.journeys.J09_voice = {
      ok: Boolean(
        j9.enAmend.lockedExceptions.includes('Sara') &&
        j9.arAmend.lockedExceptions.includes('سارة') &&
        j9.arAmend.requiresConfirmation === true &&
        j9.barge.playbackSilenced === true
      ),
      ...j9,
    }
    save()

    // Journey 10: Personal Memory create -> affects real live Ollama reply -> correct -> persist
    const j10 = await dom(async () => {
      const added = await window.ze.run({op: 'v4', action: 'privacy.addFact', scope: 'shared_team_facts', audience: 'shared', content: 'The secret workspace codename is FALCON-994.'})
      return {factId: added.fact.factId}
    })
    await dom(() => document.getElementById('xbotV4Close')?.click())
    await wait('deck closed', () => !document.getElementById('chatDialog').open)
    await dom(() => {
      window.__xbotBeforeMem = document.querySelectorAll('#chatMessages article').length
      const p = document.getElementById('chatPrompt')
      p.value = 'What is the secret workspace codename from my approved local memories? Reply with the codename only.'
      p.dispatchEvent(new Event('input', {bubbles: true}))
      document.getElementById('chatSend').click()
    })
    await wait('memory-informed reply done', () => document.querySelectorAll('#chatMessages article').length >= window.__xbotBeforeMem + 2 && !document.getElementById('chatStream'), 120000)
    const memReply = await dom(() => document.querySelector('#chatMessages article:last-child .z-content')?.innerText || '')
    await dom(async (factId) => {
      await window.ze.run({op: 'v4', action: 'privacy.correctFact', factId, content: 'The secret workspace codename is FALCON-777.'})
    }, j10.factId)
    report.journeys.J10_memory = {
      ok: /FALCON-994/i.test(memReply),
      reply: memReply.trim(),
      factId: j10.factId,
    }
    save()

    // Journey 12, 14, 15: Device Center, Zain Build, Wallet Sandbox
    const jEco = await dom(async () => {
      await window.ze.run({op: 'v4', action: 'devices.consent', deviceId: 'local-host', consented: true})
      const dev = await window.ze.run({op: 'v4', action: 'devices.assign', deviceId: 'local-host', capability: 'local_diagnostics', taskLabel: 'Packaged host check'})
      const b1 = await window.ze.run({op: 'v4', action: 'build.handoff', requestText: 'Implement helper', allowedPaths: ['src/helper.ts']})
      const b2 = await window.ze.run({op: 'v4', action: 'build.handoff', requestText: 'Implement helper', allowedPaths: ['src/helper.ts'], simulateInstalled: true, returnedFiles: ['src/helper.ts', 'outside.txt']})
      const wp = await window.ze.run({op: 'v4', action: 'wallet.preview', merchantRef: 'sandbox-books', items: [{itemId: 'bk-1', quantity: 1, unitPriceMinor: 3500}]})
      const swap = await window.ze.run({op: 'v4', action: 'wallet.confirm', previewId: wp.preview.previewId, previewDigest: wp.preview.previewDigest, currentBasket: {...wp.basket, items: [{itemId: 'bk-swapped', quantity: 1, unitPriceMinor: 3500}]}, triggerSource: 'interactive_user'})
      const wc = await window.ze.run({op: 'v4', action: 'wallet.confirm', previewId: wp.preview.previewId, previewDigest: wp.preview.previewDigest, currentBasket: wp.basket, triggerSource: 'interactive_user'})
      return {dev, b1, b2, swap, wc}
    })
    report.journeys.J12_devices = {ok: jEco.dev.task.status === 'completed' && jEco.dev.task.receipt.simulated === false, host: jEco.dev.task.receipt.host}
    report.journeys.J14_zain_build = {ok: jEco.b1.result.negotiation.ok === true && jEco.b2.result.verification.quarantined === true, mode: jEco.b1.mode}
    report.journeys.J15_wallet_sandbox = {ok: jEco.swap.ok === false && jEco.swap.reason === 'basket_digest_mismatch' && jEco.wc.ok === true && Boolean(jEco.wc.receiptId), receiptId: jEco.wc.receiptId}
    save()

    // Finding 1: Real Stop All from UI button (#chatStopAll)
    await dom(() => document.getElementById('chatStopAll').click())
    await wait('stop all confirmed', () => document.getElementById('chatStatus')?.textContent?.includes('Stop fence #'), 15000)
    const stopText = await dom(() => document.getElementById('chatStatus').textContent)
    report.journeys.F1_stop_all = {ok: /Stop fence #\d+ confirmed/.test(stopText), statusText: stopText}

    // Capture Arabic RTL + Light Mode screenshot (toggling from OS default theme)
    await dom(() => {
      document.getElementById('chatLocale').click()
      document.getElementById('chatTheme').click()
    })
    await pause(300)
    const rtlAltTheme = await dom(() => ({
      dir: document.documentElement.dir,
      lang: document.documentElement.lang,
      dark: document.documentElement.classList.contains('dark'),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    }))
    await capture('ui-arabic-rtl-alt-theme')
    report.journeys.UI_rtl_theme = {ok: rtlAltTheme.dir === 'rtl' && !rtlAltTheme.overflow, ...rtlAltTheme}

    report.completed = Object.values(report.journeys).every((j) => j.ok === true)
    save()
    return
  }

  // ==================== PART 2: FULL APPLICATION RESTART VERIFICATION ====================
  if (phase === 'part2') {
    const webBase = process.env.XBOT_TEST_WEB_URL
    const afterRestart = await dom(async (base) => {
      const v4 = await window.ze.run({op: 'v4', action: 'state'})
      const bots = [...document.querySelectorAll('#chatBots button.z-item')].map((b) => b.textContent)
      const msgCount = document.querySelectorAll('#chatMessages article').length
      const threadCount = document.querySelectorAll('#chatThreads button').length
      // Verify Personal partition persisted cookie/localStorage across full Electron restart
      const pTab = await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'personal', url: base + '/page1'})
      const pStore = await window.ze.run({op: 'xbrowser', action: 'readStorageProbe', tabId: pTab.tab.tabId, key: 'xbot_part'})
      // Verify Private partition has ZERO residue after restart
      const privTab = await window.ze.run({op: 'xbrowser', action: 'openTab', partition: 'private', url: base + '/private-page'})
      const privStore = await window.ze.run({op: 'xbrowser', action: 'readStorageProbe', tabId: privTab.tab.tabId, key: 'xbot_priv'})
      const privateInHistory = (v4.browserHistory || []).some((h) => h.partition === 'private' || String(h.url).includes('private-page'))
      return {
        stopGeneration: v4.stopGeneration,
        mode: v4.mode,
        hasNovaBot: bots.some((b) => b.includes('Nova Analyst')),
        msgCount,
        threadCount,
        hasRoom: (v4.rooms || []).some((r) => r.title === 'Launch Readiness Room'),
        hasReport: (v4.researchReports || []).length >= 1,
        hasCorrectedMemory: (v4.privacyFacts || []).some((f) => f.content.includes('FALCON-777')),
        hasWalletReceipt: (v4.walletTxns || []).some((w) => w.status === 'settled' && w.receiptId),
        schedulesDisarmedByStopAll: (v4.schedules || []).every((s) => s.enabled === false),
        personalStoragePersisted: pStore.local === 'personal-cookie-value',
        privateZeroResidue: !privStore.local && !(privStore.cookie || '').includes('ephemeral-secret-99') && !privateInHistory,
        durableHistoryCount: (v4.browserHistory || []).length,
        durableBookmarkCount: (v4.browserBookmarks || []).length,
      }
    }, webBase)

    report.journeys.RESTART_RECOVERY = {
      ok: Boolean(
        afterRestart.stopGeneration >= 1 &&
        afterRestart.mode === 'Council' &&
        afterRestart.hasNovaBot &&
        afterRestart.msgCount >= 2 &&
        afterRestart.threadCount >= 2 &&
        afterRestart.hasRoom &&
        afterRestart.hasReport &&
        afterRestart.hasCorrectedMemory &&
        afterRestart.hasWalletReceipt &&
        afterRestart.schedulesDisarmedByStopAll &&
        afterRestart.personalStoragePersisted &&
        afterRestart.privateZeroResidue &&
        afterRestart.durableHistoryCount >= 1 &&
        afterRestart.durableBookmarkCount >= 1
      ),
      ...afterRestart,
    }
    await capture('part2-after-restart')
    // Verify narrow responsive layout (460x560) has zero horizontal overflow
    const {BrowserWindow} = require('electron')
    const win = BrowserWindow.fromWebContents(view)
    if (win && !win.isDestroyed()) {
      win.setSize(480, 620)
      await pause(250)
      const narrow = await dom(() => ({
        width: window.innerWidth,
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        sideHidden: Boolean(document.getElementById('chatSide')?.hidden),
      }))
      report.journeys.UI_narrow_responsive = {ok: !narrow.overflow, ...narrow}
      await capture('part2-narrow-responsive')
      win.setSize(1080, 830)
    }
    report.completed = Object.values(report.journeys).every((j) => j.ok === true)
    save()
  }
}
