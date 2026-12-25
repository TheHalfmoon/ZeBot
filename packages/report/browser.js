// XBot V4 Complete Interactive Desktop Workspace & XBrowser UI.
// Pure sandboxed renderer script (zero Node/preload/network access; respects
// report.html CSP default-src 'none'; script-src 'self'). Every visible control
// invokes real IPC -> chat-host.cjs / xbrowser-host.cjs / chat-worker.mjs ->
// v4-runtime.mjs -> SQLite persistence and renders actual verifiable receipts.
;(()=>{
  const MODES=['Quick','Smart','Team','Council','Deep Research','Autopilot']
  const MODES_AR=['سريع','ذكي','فريق','مجلس','بحث معمّق','تشغيل تلقائي']

  function formatStopReceipt(receipt,tr){
    if(!receipt||receipt.ok!==true)return tr('Stop could not be confirmed by workspace owner.','تعذّر تأكيد الإيقاف من مالك مساحة العمل.')
    const c=receipt.cancelled?.length??0
    const r=receipt.cancellationRequested?.length??0
    const d=receipt.alreadyCompleted?.length??0
    const u=receipt.outcomeUnknown?.length??0
    const b=receipt.browser||{}
    return tr(
      `Stop fence #${receipt.stopGeneration} confirmed · Cancelled: ${c} · Requested: ${r} · Already completed: ${d} · Outcome unknown: ${u} · Browser tabs stopped: ${b.stoppedTabs||0}, leases revoked: ${b.revokedLeases||0}`,
      `تم تأكيد حاجز الإيقاف #${receipt.stopGeneration} · ملغاة: ${c} · طُلب إلغاؤها: ${r} · مكتملة مسبقًا: ${d} · نتيجة غير معروفة: ${u} · تبويبات موقوفة: ${b.stoppedTabs||0}`
    )
  }

  async function invokeStopAll(reason='user_stop_all'){
    return await window.ze.run({op:'stopAll',reason})
  }

  function renderV4WorkspaceDeck({panel,add,button,tr,getState}){
    const section=add(panel,'section','xbotV4Deck','studio-panel')
    const headerRow=add(section,'div','xbotHeaderRow','z-row')
    add(headerRow,'h3','','',tr('XBot V4 Workspace','مساحة عمل إكس بوت V4'))

    const status=add(section,'div','xbotV4Status','studio-status')
    status.setAttribute('role','status')
    status.setAttribute('aria-live','polite')

    const stopBtn=button(headerRow,'xbotStopAll',async()=>{
      stopBtn.disabled=true
      status.textContent=tr('Stopping all active operations via workspace owner…','جارٍ إيقاف جميع العمليات النشطة عبر مالك مساحة العمل…')
      try{
        const receipt=await invokeStopAll('user_stop_all_deck')
        status.textContent=formatStopReceipt(receipt,tr)
        status.dataset.stopGeneration=String(receipt.stopGeneration)
        await refreshAll()
      }catch(err){
        status.textContent=tr('Stop request failed: ','فشل طلب الإيقاف: ')+(err?.message||'ERROR')
      }finally{
        stopBtn.disabled=false
      }
    },'z-danger',tr('Stop all','إيقاف الكل'))
    stopBtn.setAttribute('aria-label',tr('Emergency stop all active workspace operations','إيقاف طارئ لجميع عمليات مساحة العمل النشطة'))

    // 6 Interactive Execution Modes (Finding 2 fix — real buttons persisted via owner)
    const modeWrap=add(section,'div','xbotModeWrap','studio-fields')
    add(modeWrap,'small','','',tr('Active Execution Mode','نمط التنفيذ النشط'))
    const modeList=add(modeWrap,'div','xbotModes','z-row')
    const modeButtons=new Map()
    MODES.forEach((mode,idx)=>{
      const btn=button(modeList,'xbotMode-'+mode.toLowerCase().replace(/\s+/g,'-'),async()=>{
        btn.disabled=true
        try{
          const res=await window.ze.run({op:'v4',action:'mode.set',mode})
          applyV4State(res.state)
          status.textContent=tr(`Mode set to ${mode} (persisted).`,`تم ضبط النمط إلى ${MODES_AR[idx]} (محفوظ).`)
          if(mode==='Council'||mode==='Team')selectTab('council')
          else if(mode==='Deep Research')selectTab('research')
          else if(mode==='Autopilot')selectTab('autopilot')
        }catch(err){
          status.textContent=tr('Could not switch mode: ','تعذّر تبديل النمط: ')+(err?.message||'ERROR')
        }finally{btn.disabled=false}
      },'xbot-mode-btn',tr(mode,MODES_AR[idx]))
      btn.dataset.mode=mode
      btn.setAttribute('aria-pressed','false')
      modeButtons.set(mode,btn)
    })

    // Tab Navigation across all V4 product surfaces
    const nav=add(section,'div','xbotNavTabs','z-row')
    nav.setAttribute('role','tablist')
    const tabDefs=[
      ['browser',tr('XBrowser','المتصفح')],
      ['studio',tr('Agent Studio','استوديو المساعدين')],
      ['council',tr('Council & Groups','المجلس والمجموعات')],
      ['connect',tr('Connections','الاتصالات')],
      ['research',tr('Deep Research','البحث المعمّق')],
      ['autopilot',tr('Autopilot','التشغيل التلقائي')],
      ['voice',tr('Voice & Memory','الصوت والذاكرة')],
      ['ecosystem',tr('Devices · Build · Wallet','الأجهزة · البناء · المحفظة')]
    ]
    const tabButtons=new Map()
    const tabPanels=new Map()
    let activeTab='browser'

    function selectTab(key){
      activeTab=key
      for(const [k,b] of tabButtons){
        const on=k===key
        b.setAttribute('aria-selected',String(on))
        b.classList.toggle('z-primary',on)
      }
      for(const [k,p] of tabPanels){
        p.hidden=k!==key
      }
    }

    for(const [key,label] of tabDefs){
      const tb=button(nav,'xbotNav-'+key,()=>selectTab(key),'xbot-tab-btn',label)
      tb.setAttribute('role','tab')
      tabButtons.set(key,tb)
    }

    const body=add(section,'div','xbotTabBody')
    let v4State=null
    let browserState={activeTabId:null,tabs:[],downloads:[]}
    let activePartition='personal'
    let activeDraftId=null
    let activeRoomId=null
    let pendingOAuth=null
    let activeWalletPreview=null

    // Helper for labeled inputs
    function makeInput(parent,labelText,id,type='text',placeholder=''){
      const wrap=add(parent,'label','','xbot-field')
      add(wrap,'span','','',labelText)
      const el=add(wrap,type==='textarea'?'textarea':type==='select'?'select':'input',id)
      if(type!=='textarea'&&type!=='select')el.type=type
      if(placeholder)el.placeholder=placeholder
      el.dir='auto'
      return el
    }

    // ==================== 1. XBROWSER TAB (Finding 3 & Journey 6) ====================
    const browserPane=add(body,'div','xbotBrowserPanel','xbot-pane')
    tabPanels.set('browser',browserPane)
    add(browserPane,'h4','','',tr('XBrowser — Isolated Partitioned Chromium Workspace','إكس براوزر — متصفح معزول بالأقسام'))
    const partRow=add(browserPane,'div','xbotBrowserPartitions','z-row')
    const partButtons=new Map()
    for(const [kind,label] of [
      ['personal',tr('Personal Partition','قسم شخصي')],
      ['work',tr('Work Partition','قسم العمل')],
      ['private',tr('Private Ephemeral','خاص مؤقت')]
    ]){
      const pb=button(partRow,'xbotPartition-'+kind,()=>{
        activePartition=kind
        for(const [k,b] of partButtons){
          b.setAttribute('aria-pressed',String(k===kind))
          b.classList.toggle('z-primary',k===kind)
        }
        status.textContent=tr(`Selected ${kind} browser partition.`,`تم اختيار قسم المتصفح: ${label}.`)
      },'xbot-partition-btn',label)
      pb.dataset.partition=kind
      pb.setAttribute('aria-pressed',String(kind===activePartition))
      if(kind===activePartition)pb.classList.add('z-primary')
      partButtons.set(kind,pb)
    }

    const urlRow=add(browserPane,'div','','z-row')
    const urlInput=makeInput(urlRow,tr('URL (approved HTTPS or local test page)','الرابط'),'xbotBrowserUrl','url','https://example.com')
    const openTabBtn=button(urlRow,'xbotBrowserOpen',async()=>{
      const url=urlInput.value.trim()||'about:blank'
      openTabBtn.disabled=true
      try{
        const res=await window.ze.run({op:'xbrowser',action:'openTab',partition:activePartition,url})
        browserState=res.state
        renderBrowser()
        status.textContent=tr(`Opened ${activePartition} tab: ${res.tab.title}`,`تم فتح تبويب (${activePartition}): ${res.tab.title}`)
      }catch(err){
        status.textContent=tr('Browser open blocked/failed: ','تم رفض أو فشل فتح الرابط: ')+(err?.message||'ERROR')
      }finally{openTabBtn.disabled=false}
    },'z-primary',tr('Open Tab','فتح تبويب'))

    const navActions=add(browserPane,'div','','z-row')
    button(navActions,'xbotBrowserGo',async()=>{
      if(!browserState.activeTabId)return
      try{
        const res=await window.ze.run({op:'xbrowser',action:'navigate',tabId:browserState.activeTabId,url:urlInput.value.trim()})
        browserState=res.state
        renderBrowser()
        status.textContent=tr(`Navigated to ${res.tab.url}`,`تم الانتقال إلى ${res.tab.url}`)
      }catch(err){status.textContent=tr('Navigation blocked: ','تم حظر التنقل: ')+(err?.message||'ERROR')}
    },'',tr('Go','انتقال'))
    button(navActions,'xbotBrowserBack',async()=>{
      if(!browserState.activeTabId)return
      const res=await window.ze.run({op:'xbrowser',action:'back',tabId:browserState.activeTabId})
      browserState=res.state;renderBrowser()
    },'',tr('Back','رجوع'))
    button(navActions,'xbotBrowserForward',async()=>{
      if(!browserState.activeTabId)return
      const res=await window.ze.run({op:'xbrowser',action:'forward',tabId:browserState.activeTabId})
      browserState=res.state;renderBrowser()
    },'',tr('Forward','تقدم'))
    button(navActions,'xbotBrowserStopTab',async()=>{
      if(!browserState.activeTabId)return
      const res=await window.ze.run({op:'xbrowser',action:'stopTab',tabId:browserState.activeTabId})
      browserState=res.state;renderBrowser()
      status.textContent=tr('Stopped active browser tab.','تم إيقاف التبويب النشط.')
    },'',tr('Stop Tab','إيقاف التبويب'))
    button(navActions,'xbotBrowserShowWin',async()=>{
      if(!browserState.activeTabId)return
      await window.ze.run({op:'xbrowser',action:'showWindow',tabId:browserState.activeTabId,show:true})
      status.textContent=tr('Opened live interactive Chromium window for active tab.','تم عرض نافذة المتصفح التفاعلية الحية.')
    },'',tr('Show Live Window','عرض النافذة الحية'))
    button(navActions,'xbotBrowserDelegate',async()=>{
      if(!browserState.activeTabId)return
      const res=await window.ze.run({op:'xbrowser',action:'delegateLease',tabId:browserState.activeTabId,agentId:'research-agent'})
      browserState=res.state;renderBrowser()
      status.textContent=tr('Delegated tab lease to research-agent.','تم تفويض التبويب لوكيل البحث.')
    },'',tr('Delegate Tab','تفويض التبويب'))
    button(navActions,'xbotBrowserTakeover',async()=>{
      if(!browserState.activeTabId)return
      const res=await window.ze.run({op:'xbrowser',action:'takeover',tabId:browserState.activeTabId})
      browserState=res.state;renderBrowser()
      status.textContent=tr('Human takeover complete: agent lease revoked.','تم استلام التحكم البشري وإلغاء تفويض الوكيل.')
    },'z-danger',tr('Take Over','استلام التحكم'))
    button(navActions,'xbotBrowserBookmark',async()=>{
      if(!browserState.activeTabId)return
      const res=await window.ze.run({op:'xbrowser',action:'bookmark',tabId:browserState.activeTabId})
      status.textContent=res.bookmarked?tr('Bookmark saved to durable SQLite.','تم حفظ الإشارة المرجعية.'):tr('Private tabs do not persist bookmarks.','التبويبات الخاصة لا تحفظ الإشارات المرجعية.')
      await refreshV4()
    },'',tr('Bookmark','إشارة مرجعية'))
    button(navActions,'xbotBrowserCapture',async()=>{
      if(!browserState.activeTabId)return
      try{
        const page=await window.ze.run({op:'xbrowser',action:'extractPage',tabId:browserState.activeTabId})
        const res=await window.ze.run({
          op:'v4',action:'research.addSource',
          title:page.title||page.url,
          urlOrPath:page.url,
          excerpt:page.text||'(empty page)',
          audienceScope:page.durable?'shared':'private'
        })
        applyV4State(res.state)
        browserPreview.textContent=`[${page.partition}] ${page.title} (${page.url}) · SHA-256: ${page.contentDigest.slice(0,16)}\n${page.text.slice(0,500)}`
        status.textContent=tr(`Captured traceable source (${page.contentDigest.slice(0,12)}) into Deep Research.`,`تم حفظ مصدر موثّق في البحث المعمّق.`)
      }catch(err){status.textContent=tr('Capture failed: ','فشل الالتقاط: ')+(err?.message||'ERROR')}
    },'z-primary',tr('Capture Source','التقاط كمصدر'))

    const tabList=add(browserPane,'div','xbotBrowserTabList','xbot-list')
    const browserPreview=add(browserPane,'pre','xbotBrowserPreview','studio-content')
    const browserHistoryBox=add(browserPane,'div','xbotBrowserHistory','xbot-list')
    const browserDownloadsBox=add(browserPane,'div','xbotBrowserDownloads','xbot-list')

    function renderBrowser(){
      tabList.replaceChildren()
      if(!browserState.tabs.length){
        add(tabList,'small','','',tr('No open browser tabs yet. Enter an approved URL above and click Open Tab.','لا توجد تبويبات مفتوحة بعد.'))
      }
      for(const t of browserState.tabs){
        const row=add(tabList,'div','','z-row')
        const active=t.tabId===browserState.activeTabId
        const label=`[${t.partition}] ${t.title||t.url}`+(t.agentLease?` · Agent: ${t.agentLease.agentId}`:'')+(t.takenOverByUser?' · User Control':'')
        const sel=button(row,'',async()=>{
          browserState=await window.ze.run({op:'xbrowser',action:'selectTab',tabId:t.tabId})
          urlInput.value=t.url
          renderBrowser()
        },active?'z-primary':'',label)
        sel.dataset.tabId=t.tabId
        button(row,'',async()=>{
          const res=await window.ze.run({op:'xbrowser',action:'closeTab',tabId:t.tabId})
          browserState=res.state;renderBrowser();await refreshV4()
        },'z-danger',tr('Close','إغلاق'))
      }
      browserHistoryBox.replaceChildren()
      const hist=v4State?.browserHistory||[]
      if(hist.length){
        add(browserHistoryBox,'strong','','',tr(`Durable History (${hist.length})`,`السجل المحفوظ (${hist.length})`))
        for(const h of hist.slice(0,6))add(browserHistoryBox,'small','','',`[${h.partition}] ${h.title} — ${h.url}`)
      }
      browserDownloadsBox.replaceChildren()
      const dls=[...(browserState.downloads||[]),...(v4State?.browserDownloads||[])]
      if(dls.length){
        add(browserDownloadsBox,'strong','','',tr(`Quarantined Downloads (${dls.length})`,`التنزيلات المعزولة (${dls.length})`))
        for(const d of dls.slice(0,5))add(browserDownloadsBox,'small','','',`${d.filename} · ${d.status} · sha256:${(d.sha256||'pending').slice(0,12)}`)
      }
    }

    // ==================== 2. AGENT STUDIO TAB (Journey 2 / X01, X02, X17) ====================
    const studioPane=add(body,'div','xbotAgentStudio','xbot-pane')
    tabPanels.set('studio',studioPane)
    add(studioPane,'h4','','',tr('Agent Studio — Natural-Language Creation & Independent Model Routes','استوديو المساعدين — إنشاء باللغة الطبيعية وتعيين النماذج'))
    const goalInput=makeInput(studioPane,tr('Describe the agent you want to create','صف المساعد الذي تريد إنشاءه'),'xbotAgentGoal','textarea',tr('e.g. Create a bilingual travel analyst that compares flights and never spends money','مثال: أنشئ محلل سفر ثنائي اللغة لا ينفق المال'))
    const studioActions=add(studioPane,'div','','z-row')
    const draftBtn=button(studioActions,'xbotAgentDraftBtn',async()=>{
      if(!goalInput.value.trim())return
      draftBtn.disabled=true
      try{
        const res=await window.ze.run({op:'v4',action:'agent.draft',goal:goalInput.value.trim(),locale:document.documentElement.lang==='ar'?'ar':'en'})
        activeDraftId=res.draft.id
        agentNameInput.value=res.draft.name
        agentInstInput.value=res.draft.purpose
        applyV4State(res.state)
        status.textContent=tr(`Created inactive draft "${res.draft.name}" (disabled until reviewed & activated).`,`تم إنشاء مسودة غير مفعّلة "${res.draft.name}".`)
      }catch(err){status.textContent=err?.message||'ERROR'}
      finally{draftBtn.disabled=false}
    },'z-primary',tr('Generate Inactive Draft','إنشاء مسودة غير مفعّلة'))
    const probeBtn=button(studioActions,'xbotProbeModelsBtn',async()=>{
      probeBtn.disabled=true
      discoveryBox.textContent=tr('Probing local model providers…','جارٍ فحص مزودي النماذج المحليين…')
      try{
        const res=await window.ze.run({op:'v4',action:'models.probe'})
        discoveryBox.replaceChildren()
        agentModelSelect.replaceChildren()
        let count=0
        for(const p of res.providers){
          add(discoveryBox,'div','','',`${p.label} · ${p.online?'ONLINE':'OFFLINE'} · ${p.entitlement} · Models: ${p.models.join(', ')||'none'}`)
          for(const m of p.models){
            agentModelSelect.add(new Option(`${m} (${p.provider})`,`${p.provider}::${m}`))
            count++
          }
        }
        status.textContent=tr(`Discovered ${count} live local model(s).`,`تم اكتشاف ${count} نموذج محلي متاح.`)
      }catch(err){discoveryBox.textContent=err?.message||'Probe failed'}
      finally{probeBtn.disabled=false}
    },'',tr('Discover Local Models','اكتشاف النماذج المحلية'))

    const agentNameInput=makeInput(studioPane,tr('Agent Name','اسم المساعد'),'xbotAgentName')
    const agentInstInput=makeInput(studioPane,tr('Agent Instructions','تعليمات المساعد'),'xbotAgentInstructions','textarea')
    const agentModelSelect=makeInput(studioPane,tr('Assigned Model Route','مسار النموذج المعيّن'),'xbotAgentModel','select')
    const activateBtn=button(studioPane,'xbotAgentActivateBtn',async()=>{
      if(!activeDraftId)return
      const [prov,mod]=(agentModelSelect.value||'ollama-local::').split('::')
      activateBtn.disabled=true
      try{
        const res=await window.ze.run({
          op:'v4',action:'agent.activate',id:activeDraftId,
          name:agentNameInput.value.trim(),
          instructions:agentInstInput.value.trim(),
          provider:prov||'ollama-local',
          model:mod||''
        })
        applyV4State(res.state)
        status.textContent=tr(`Activated agent "${res.draft.name}" (${res.botId}) with model ${mod||'unassigned'}.`,`تم تفعيل المساعد "${res.draft.name}" وحفظه.`)
      }catch(err){status.textContent=err?.message||'ERROR'}
      finally{activateBtn.disabled=false}
    },'z-primary',tr('Save & Activate Agent','حفظ وتفعيل المساعد'))
    const discoveryBox=add(studioPane,'div','xbotModelDiscovery','xbot-list')
    const draftsList=add(studioPane,'div','xbotDraftsList','xbot-list')

    // ==================== 3. COUNCIL & GROUP CHAT TAB (Journeys 3 & 4) ====================
    const councilPane=add(body,'div','xbotCouncilPanel','xbot-pane')
    tabPanels.set('council',councilPane)
    add(councilPane,'h4','','',tr('Multi-Provider Council','مجلس المساعدين متعدد النماذج'))
    const councilQ=makeInput(councilPane,tr('Council Question','سؤال المجلس'),'xbotCouncilQuestion','textarea',tr('e.g. Invoice lines list 17 and 25 units. A memo claims 45. What is the correct total?','مثال: فواتير بها 17 و 25 وحدة ومذكرة تدّعي 45. ما المجموع الصحيح؟'))
    const councilSeatsBox=add(councilPane,'div','xbotCouncilSeats','xbot-list')
    const councilRunBtn=button(councilPane,'xbotCouncilRunBtn',async()=>{
      const bots=(getState()?.bots||[]).filter(b=>b.model&&!b.disabled)
      const chosen=[...councilSeatsBox.querySelectorAll('input:checked')].map(el=>bots.find(b=>b.id===el.value)).filter(Boolean)
      const seats=chosen.length>=2?chosen:bots.slice(0,2)
      if(seats.length<2){
        status.textContent=tr('Configure models on at least two agents first.','عيّن نماذج لمساعدَين على الأقل أولًا.')
        return
      }
      councilRunBtn.disabled=true
      councilResult.textContent=tr('Running independent Council proposals and critiques…','جارٍ تنفيذ مقترحات المجلس والمراجعة…')
      try{
        const res=await window.ze.run({
          op:'v4',action:'council.run',
          question:councilQ.value.trim(),
          seats:seats.map(b=>({botId:b.id,name:b.name,provider:b.provider,model:b.model,instructions:b.instructions||''}))
        })
        applyV4State(res.state)
        renderCouncilResult(res.council)
        status.textContent=tr(`Council completed (${res.council.distinctRoutesCount} distinct model route(s)).`,`اكتمل المجلس.`)
      }catch(err){councilResult.textContent=tr('Council error: ','خطأ المجلس: ')+(err?.message||'ERROR')}
      finally{councilRunBtn.disabled=false}
    },'z-primary',tr('Start Council Discussion','بدء مناقشة المجلس'))
    const councilResult=add(councilPane,'div','xbotCouncilResult','xbot-list')

    function renderCouncilResult(c){
      councilResult.replaceChildren()
      if(!c)return
      add(councilResult,'strong','','',c.consolidated)
      if(c.deterministicVerification){
        add(councilResult,'p','','studio-status',`Ze Verify: ${c.deterministicVerification.value} ${c.deterministicVerification.unit||''} (${c.deterministicVerification.expression})`)
      }
      for(const p of c.proposals||[]){
        const card=add(councilResult,'article')
        add(card,'strong','','',`${p.name} · ${p.provider}/${p.model} [${p.source}]`)
        add(card,'p','','',p.proposal)
      }
    }

    const groupBox=add(councilPane,'section','xbotGroupPanel')
    add(groupBox,'h4','','',tr('Persistent Group Chat (@mentions · Scoped Assignments · Pause/Replace)','محادثة جماعية دائمة'))
    const roomTitleInput=makeInput(groupBox,tr('Group Name','اسم المجموعة'),'xbotRoomTitle','text',tr('Product Review Group','مجموعة مراجعة المنتج'))
    button(groupBox,'xbotRoomCreateBtn',async()=>{
      const bots=(getState()?.bots||[]).filter(b=>!b.disabled)
      const res=await window.ze.run({
        op:'v4',action:'room.create',
        title:roomTitleInput.value.trim()||'Product Group',
        seats:bots.slice(0,3).map(b=>({botId:b.id,name:b.name,provider:b.provider,model:b.model,instructions:b.instructions||''}))
      })
      activeRoomId=res.room.roomId
      applyV4State(res.state)
      status.textContent=tr(`Created persistent group "${res.room.title}".`,`تم إنشاء المجموعة "${res.room.title}".`)
    },'z-primary',tr('Create Group','إنشاء مجموعة'))
    const roomSeatsList=add(groupBox,'div','xbotRoomSeats','xbot-list')
    const roomMsgInput=makeInput(groupBox,tr('Message (use @AgentName for targeted reply)','رسالة (استخدم @اسم_المساعد)'),'xbotRoomMessage')
    const roomVisSelect=makeInput(groupBox,tr('Visibility','نطاق الرؤية'),'xbotRoomVisibility','select')
    roomVisSelect.add(new Option(tr('Shared group message','رسالة مشتركة للمجموعة'),'shared'))
    roomVisSelect.add(new Option(tr('Private side assignment','تكليف جانبي خاص'),'private-side'))
    const roomSendBtn=button(groupBox,'xbotRoomSendBtn',async()=>{
      if(!activeRoomId||!roomMsgInput.value.trim())return
      roomSendBtn.disabled=true
      try{
        const res=await window.ze.run({
          op:'v4',action:'room.send',roomId:activeRoomId,
          text:roomMsgInput.value.trim(),visibility:roomVisSelect.value
        })
        roomMsgInput.value=''
        applyV4State(res.state)
        status.textContent=tr(`Posted to group; woken agents: ${res.wokenIds.length}.`,`تم الإرسال للمجموعة.`)
      }catch(err){status.textContent=err?.message||'ERROR'}
      finally{roomSendBtn.disabled=false}
    },'z-primary',tr('Send to Group','إرسال للمجموعة'))
    const roomTranscript=add(groupBox,'div','xbotRoomTranscript','xbot-list')

    // ==================== 4. CONNECTIONS TAB (Journey 5 / X05, X18) ====================
    const connectPane=add(body,'div','xbotConnectPanel','xbot-pane')
    tabPanels.set('connect',connectPane)
    add(connectPane,'h4','','',tr('Conversational Application Connections (Official Auth Handoff)','اتصالات التطبيقات بالمحادثة'))
    const connectUtterance=makeInput(connectPane,tr('Connection request','طلب الاتصال'),'xbotConnectInput','text',tr('Connect my LinkedIn account and list my items','اربط حساب لينكدإن واعرض عناصري'))
    const fixtureRow=add(connectPane,'label','','z-row')
    const useFixtureCheck=add(fixtureRow,'input','xbotConnectUseFixture')
    useFixtureCheck.type='checkbox'
    useFixtureCheck.checked=true
    add(fixtureRow,'span','','',tr('Use approved local OAuth2+PKCE test provider (zero personal accounts)','استخدام مزود OAuth2 محلي معتمد للاختبار'))
    const connectHandoffBox=add(connectPane,'div','xbotConnectHandoff','xbot-list')
    button(connectPane,'xbotConnectBeginBtn',async()=>{
      try{
        const res=await window.ze.run({
          op:'v4',action:'connect.begin',
          utterance:connectUtterance.value.trim()||'Connect my LinkedIn account',
          pendingTask:connectUtterance.value.trim(),
          useTestProvider:useFixtureCheck.checked,
          locale:document.documentElement.lang==='ar'?'ar':'en'
        })
        pendingOAuth=res
        connectHandoffBox.replaceChildren()
        add(connectHandoffBox,'p','','',`${res.serviceId} · ${res.providerKind} · Scopes: ${res.scopes.join(', ')}`)
        if(res.authorizeUrl){
          button(connectHandoffBox,'xbotConnectOpenAuthBtn',async()=>{
            const opened=await window.ze.run({op:'xbrowser',action:'openTab',partition:'work',url:res.authorizeUrl})
            browserState=opened.state;renderBrowser()
            status.textContent=tr('Opened official OAuth handoff page in XBrowser Work partition. Approve there, then complete handoff.','تم فتح صفحة المصادقة الرسمية في المتصفح.')
          },'z-primary',tr('Open Official Auth in XBrowser','فتح المصادقة في المتصفح'))
        }
        status.textContent=tr(`Prepared authorization handoff for ${res.serviceId}.`,`تم تجهيز طلب المصادقة لـ ${res.serviceId}.`)
      }catch(err){status.textContent=err?.message||'ERROR'}
    },'z-primary',tr('Initiate Connection','بدء الاتصال'))
    const connectionsList=add(connectPane,'div','xbotConnectionsList','xbot-list')

    // ==================== 5. DEEP RESEARCH TAB (Journey 7 / X08) ====================
    const researchPane=add(body,'div','xbotResearchPanel','xbot-pane')
    tabPanels.set('research',researchPane)
    add(researchPane,'h4','','',tr('Deep Research — Traceable Cited Reports & Scope Control','البحث المعمّق — تقارير موثّقة بالمصادر'))
    const researchQ=makeInput(researchPane,tr('Research Question','سؤال البحث'),'xbotResearchQuestion','text',tr('Compare findings across captured sources','قارن النتائج عبر المصادر الملتقطة'))
    const researchScope=makeInput(researchPane,tr('Research Scope','نطاق البحث'),'xbotResearchScope','text',tr('All verified local and browser sources','جميع المصادر الموثّقة'))
    const researchRunBtn=button(researchPane,'xbotResearchRunBtn',async()=>{
      researchRunBtn.disabled=true
      try{
        const bot=getState()?.current?.bot
        const res=await window.ze.run({
          op:'v4',action:'research.generate',
          question:researchQ.value.trim(),
          scopeText:researchScope.value.trim(),
          provider:bot?.provider,model:bot?.model
        })
        applyV4State(res.state)
        status.textContent=tr(`Generated cited report with ${res.report.claims.length} verified citation(s).`,`تم إنشاء تقرير موثّق بعدد ${res.report.claims.length} استشهاد.`)
      }catch(err){status.textContent=err?.message||'ERROR'}
      finally{researchRunBtn.disabled=false}
    },'z-primary',tr('Generate Cited Report','إنشاء تقرير موثّق'))
    const researchSourcesBox=add(researchPane,'div','xbotResearchSources','xbot-list')
    const researchReportsBox=add(researchPane,'div','xbotResearchReports','xbot-list')

    // ==================== 6. AUTOPILOT TAB (Journey 8 / X11) ====================
    const autoPane=add(body,'div','xbotAutopilotPanel','xbot-pane')
    tabPanels.set('autopilot',autoPane)
    add(autoPane,'h4','','',tr('Autopilot — Explicit Local Scheduled Assignments','التشغيل التلقائي — المهام المجدولة محليًا'))
    const schedTitle=makeInput(autoPane,tr('Schedule Title','عنوان المهمة'),'xbotSchedTitle','text',tr('Daily local check-in','متابعة محلية يومية'))
    const schedPrompt=makeInput(autoPane,tr('Assignment Prompt','وصف المهمة'),'xbotSchedPrompt','text',tr('Verify local workspace status and record receipt','تحقق من حالة مساحة العمل المحلية'))
    const schedDevice=makeInput(autoPane,tr('Designated Device','الجهاز المخصص'),'xbotSchedDevice','select')
    const schedInterval=makeInput(autoPane,tr('Interval (ms)','الفاصل بالمللي ثانية'),'xbotSchedInterval','number')
    schedInterval.value='5000'
    button(autoPane,'xbotSchedCreateBtn',async()=>{
      try{
        const res=await window.ze.run({
          op:'v4',action:'autopilot.create',
          title:schedTitle.value.trim(),
          prompt:schedPrompt.value.trim(),
          targetDeviceId:schedDevice.value||'local-host',
          intervalMs:Number(schedInterval.value)||5000
        })
        applyV4State(res.state)
        status.textContent=tr(`Created disabled schedule "${res.schedule.title}". Enable explicitly to run.`,`تم إنشاء مهمة مجدولة معطّلة. فعّلها صراحةً للتشغيل.`)
      }catch(err){status.textContent=err?.message||'ERROR'}
    },'z-primary',tr('Create Schedule (Disabled)','إنشاء مهمة (معطّلة)'))
    const schedulesList=add(autoPane,'div','xbotSchedulesList','xbot-list')

    // ==================== 7. VOICE & MEMORY TAB (Journeys 9 & 10) ====================
    const voicePane=add(body,'div','xbotVoicePanel','xbot-pane')
    tabPanels.set('voice',voicePane)
    add(voicePane,'h4','','',tr('Voice (STT/TTS + Amendment) & Personal Memory Privacy Center','الصوت والذاكرة الشخصية'))
    const voiceLang=makeInput(voicePane,tr('Voice Language','لغة الصوت'),'xbotVoiceLang','select')
    voiceLang.add(new Option('English (en-US)','en-US'))
    voiceLang.add(new Option('العربية (ar-SA)','ar-SA'))
    const voiceText=makeInput(voicePane,tr('Utterance / Spoken Text','النص الصوتي'),'xbotVoiceText','text',tr('Update project status except Sara','حدّث حالة المشروع ما عدا سارة'))
    const voiceBtns=add(voicePane,'div','','z-row')
    button(voiceBtns,'xbotVoiceSpeakBtn',async()=>{
      try{
        const res=await window.ze.run({op:'dictation',mode:'speak',culture:voiceLang.value,text:voiceText.value.trim()})
        status.textContent=tr(`Spoken response status: ${res.state}${res.voice?' ('+res.voice+')':''}`,`حالة النطق: ${res.state}`)
      }catch(err){status.textContent=err?.message||'TTS unavailable'}
    },'z-primary',tr('Speak Aloud (Local TTS)','نطق محلي'))
    button(voiceBtns,'xbotVoiceInterruptBtn',async()=>{
      await window.ze.run({op:'dictation',mode:'cancel'})
      const res=await window.ze.run({op:'v4',action:'voice.bargeIn'})
      status.textContent=tr(`Voice interrupted & silenced (quiet window active).`,`تمت مقاطعة الصوت وإسكاته.`)
      voiceOut.textContent=JSON.stringify(res)
    },'z-danger',tr('Interrupt / Stop Voice','مقاطعة الصوت'))
    button(voiceBtns,'xbotVoiceCheckBtn',async()=>{
      const res=await window.ze.run({
        op:'v4',action:'voice.process',isFinal:true,
        text:voiceText.value.trim(),
        locale:voiceLang.value.startsWith('ar')?'ar':'en'
      })
      voiceOut.textContent=`Status: ${res.status} · Requires confirmation: ${res.requiresConfirmation} · Locked exceptions: ${(res.lockedExceptions||[]).join(', ')||'none'}`
    },'',tr('Check Voice Amendment','فحص التعديل الصوتي'))
    const voiceOut=add(voicePane,'div','xbotVoiceOut','studio-status')

    const privSection=add(voicePane,'section','xbotPrivacyPanel')
    add(privSection,'h4','','',tr('Personal Memory & Privacy Center','الذاكرة الشخصية ومركز الخصوصية'))
    const memToggleRow=add(privSection,'label','','z-row')
    const memToggle=add(memToggleRow,'input','xbotMemoryToggle')
    memToggle.type='checkbox'
    memToggle.onchange=async()=>{
      const res=await window.ze.run({op:'v4',action:'privacy.setMemoryInReplies',enabled:memToggle.checked})
      applyV4State(res.state)
    }
    add(memToggleRow,'span','','',tr('Apply approved scoped memories in AI chat replies','تطبيق الذكريات المعتمدة في ردود المحادثة'))
    const memAudience=makeInput(privSection,tr('Scope / Audience','النطاق'),'xbotMemAudience','select')
    memAudience.add(new Option(tr('Shared across agents','مشترك بين المساعدين'),'shared'))
    memAudience.add(new Option(tr('Active assistant private','خاص بالمساعد النشط'),'bot'))
    const memFactInput=makeInput(privSection,tr('Memory Fact','معلومة الذاكرة'),'xbotMemFactInput','text',tr('Project codename is Falcon-9','الاسم الرمزي للمشروع هو فالكون-9'))
    button(privSection,'xbotMemAddBtn',async()=>{
      if(!memFactInput.value.trim())return
      const audience=memAudience.value==='bot'?(getState()?.current?.botId||'ze'):'shared'
      const scope=memAudience.value==='bot'?'agent_private_notes':'shared_team_facts'
      const res=await window.ze.run({op:'v4',action:'privacy.addFact',scope,audience,content:memFactInput.value.trim()})
      memFactInput.value=''
      applyV4State(res.state)
      status.textContent=tr(`Saved ${scope} memory (${audience}).`,`تم حفظ الذاكرة.`)
    },'z-primary',tr('Save Memory','حفظ الذاكرة'))
    const memList=add(privSection,'div','xbotPrivacyFacts','xbot-list')

    // ==================== 8. DEVICES · ZAIN BUILD · WALLET TAB (Journeys 12, 14, 15) ====================
    const ecoPane=add(body,'div','xbotEcosystemPanel','xbot-pane')
    tabPanels.set('ecosystem',ecoPane)

    // Device Center
    const devSec=add(ecoPane,'section','xbotDevicesPanel')
    add(devSec,'h4','','',tr('Device Center (Real Local Host + Labeled Simulations)','مركز الأجهزة'))
    const devList=add(devSec,'div','xbotDeviceCards','xbot-list')
    const devTasksList=add(devSec,'div','xbotDeviceTasks','xbot-list')

    // Zain Build
    const buildSec=add(ecoPane,'section','xbotBuildPanel')
    add(buildSec,'h4','','',tr('Zain Build — Versioned Scoped Engineering Handoff','زين بيلد — تسليم برمجي محدد النطاق'))
    const buildReq=makeInput(buildSec,tr('Coding Request','طلب البرمجة'),'xbotBuildRequest','text',tr('Add unit test for date parser','أضف اختبارًا لمحلل التاريخ'))
    const buildPaths=makeInput(buildSec,tr('Allowed File Paths (comma-separated)','المسارات المسموحة'),'xbotBuildPaths','text','src/date-parser.ts,tests/date-parser.test.ts')
    button(buildSec,'xbotBuildRunBtn',async()=>{
      const res=await window.ze.run({
        op:'v4',action:'build.handoff',
        requestText:buildReq.value.trim(),
        allowedPaths:buildPaths.value.split(',').map(s=>s.trim()).filter(Boolean)
      })
      applyV4State(res.state)
      status.textContent=tr(`Build handoff ${res.handoffId}: ${res.mode}`,`تسليم البناء ${res.handoffId}: ${res.mode}`)
    },'z-primary',tr('Initiate Build Handoff','بدء تسليم البناء'))
    const buildList=add(buildSec,'div','xbotBuildSessions','xbot-list')

    // Wallet Sandbox
    const walletSec=add(ecoPane,'section','xbotWalletPanel')
    add(walletSec,'h4','','',tr('Wallet Sandbox — Tokenized Test Instruments Only (Zero Live Payments)','محفظة الاختبار — بدون مدفوعات حقيقية'))
    const walletMerchant=makeInput(walletSec,tr('Sandbox Merchant','التاجر التجريبي'),'xbotWalletMerchant','select')
    for(const m of ['sandbox-books','sandbox-travel','sandbox-supplies'])walletMerchant.add(new Option(m,m))
    const walletAmount=makeInput(walletSec,tr('Amount (minor units, e.g. 4500 = 45.00 SAR)','المبلغ بالهللة'),'xbotWalletAmount','number')
    walletAmount.value='4500'
    const walletPreviewBox=add(walletSec,'div','xbotWalletPreviewBox','xbot-list')
    button(walletSec,'xbotWalletPreviewBtn',async()=>{
      const res=await window.ze.run({
        op:'v4',action:'wallet.preview',
        merchantRef:walletMerchant.value,
        items:[{itemId:'sandbox-item-01',quantity:1,unitPriceMinor:Number(walletAmount.value)||4500}]
      })
      if(!res.ok){
        status.textContent=tr(`Wallet preview rejected: ${res.reason}`,`تم رفض المعاينة: ${res.reason}`)
        return
      }
      activeWalletPreview=res
      walletPreviewBox.replaceChildren()
      add(walletPreviewBox,'p','','',`Preview ${res.preview.previewId} · Total: ${(res.preview.totalMinor/100).toFixed(2)} SAR · Digest: ${res.preview.previewDigest.slice(0,16)}`)
      button(walletPreviewBox,'xbotWalletConfirmBtn',async()=>{
        const c=await window.ze.run({
          op:'v4',action:'wallet.confirm',
          previewId:res.preview.previewId,
          previewDigest:res.preview.previewDigest,
          currentBasket:res.basket,
          triggerSource:'interactive_user'
        })
        if(!c.ok){status.textContent=`Confirm rejected: ${c.reason}`;return}
        walletPreviewBox.replaceChildren()
        applyV4State(c.state)
        status.textContent=tr(`Sandbox purchase settled · Receipt ${c.receiptId}`,`تم تأكيد الشراء التجريبي · إيصال ${c.receiptId}`)
      },'z-primary',tr('Confirm Sandbox Purchase','تأكيد الشراء التجريبي'))
      applyV4State(res.state)
    },'z-primary',tr('Preview Sandbox Basket','معاينة السلة التجريبية'))
    const walletTxnsBox=add(walletSec,'div','xbotWalletTxns','xbot-list')

    // ==================== STATE RENDERER ====================
    function applyV4State(st){
      if(!st)return
      v4State=st
      for(const [mode,b] of modeButtons){
        const on=mode===st.mode
        b.setAttribute('aria-pressed',String(on))
        b.classList.toggle('z-primary',on)
      }
      if(st.lastStopReceipt&&!status.textContent){
        status.textContent=formatStopReceipt(st.lastStopReceipt,tr)
      }
      renderBrowser()

      // Agent drafts
      draftsList.replaceChildren()
      for(const d of st.roleDrafts||[]){
        const row=add(draftsList,'div','','z-row')
        add(row,'span','','',`${d.name} · ${d.status} · ${d.model||'no model'}`)
        button(row,'',()=>{
          activeDraftId=d.id;agentNameInput.value=d.name;agentInstInput.value=d.instructions||d.purpose
        },'',tr('Edit','تعديل'))
      }

      // Council seats
      councilSeatsBox.replaceChildren()
      for(const b of (getState()?.bots||[]).filter(b=>b.model&&!b.disabled)){
        const row=add(councilSeatsBox,'label','','z-row')
        const cb=add(row,'input')
        cb.type='checkbox';cb.value=b.id;cb.checked=true
        add(row,'span','','',`${b.name} (${b.provider}/${b.model})`)
      }
      if(st.councils?.length&&!councilResult.childElementCount)renderCouncilResult(st.councils[0])

      // Group rooms
      if(!activeRoomId&&st.rooms?.length)activeRoomId=st.rooms[0].roomId
      const activeRoom=(st.rooms||[]).find(r=>r.roomId===activeRoomId)
      roomSeatsList.replaceChildren()
      roomTranscript.replaceChildren()
      if(activeRoom){
        add(roomSeatsList,'strong','','',`${activeRoom.title} (rev ${activeRoom.revision})`)
        for(const s of activeRoom.seats){
          const row=add(roomSeatsList,'div','','z-row')
          add(row,'span','','',`@${s.name} · ${s.model||'unassigned'} · ${s.paused?tr('Paused','متوقف'):tr('Active','نشط')}`)
          button(row,'',async()=>{
            const res=await window.ze.run({op:'v4',action:'room.pauseSeat',roomId:activeRoom.roomId,botId:s.botId,paused:!s.paused})
            applyV4State(res.state)
          },'',s.paused?tr('Resume','استئناف'):tr('Pause','إيقاف مؤقت'))
        }
        for(const m of activeRoom.messages){
          add(roomTranscript,'article','',m.visibility==='private-side'?'xbot-private-msg':'',`[${m.visibility}] ${m.senderName}${m.model?' ('+m.model+')':''}: ${m.text}`)
        }
      }

      // Connections
      connectionsList.replaceChildren()
      for(const c of st.connections||[]){
        const row=add(connectionsList,'div','','z-row')
        add(row,'span','','',`${c.serviceId} · ${c.accountLabel} · ${c.status} · [${c.providerKind}]`)
        if(c.status==='active'){
          button(row,'',async()=>{
            const r=await window.ze.run({op:'v4',action:'connect.revoke',connectionId:c.connectionId})
            applyV4State(r.state)
            status.textContent=tr(`Revoked connection ${c.serviceId}.`,`تم إلغاء الاتصال.`)
          },'z-danger',tr('Revoke','إلغاء الربط'))
        }
      }

      // Research sources & reports
      researchSourcesBox.replaceChildren()
      add(researchSourcesBox,'strong','','',tr(`Captured Sources (${(st.researchSources||[]).length})`,`المصادر الملتقطة (${(st.researchSources||[]).length})`))
      for(const s of (st.researchSources||[]).slice(0,8)){
        add(researchSourcesBox,'small','','',`${s.title} (${s.urlOrPath}) · sha256:${s.contentDigest.slice(0,12)}`)
      }
      researchReportsBox.replaceChildren()
      for(const r of (st.researchReports||[]).slice(0,3)){
        const card=add(researchReportsBox,'article')
        add(card,'strong','','',`${r.question} · Scope: ${r.scopeText}`)
        add(card,'p','','',r.synthesis)
        for(const cl of r.claims||[]){
          add(card,'small','','',`${cl.citationTag} [${cl.status}] ${cl.sourceTitle} (sha256:${cl.contentDigest.slice(0,10)}): "${cl.quote.slice(0,120)}"`)
        }
      }

      // Autopilot schedules
      schedDevice.replaceChildren()
      for(const d of st.devices||[]){
        if(d.status==='active')schedDevice.add(new Option(d.label,d.deviceId))
      }
      schedulesList.replaceChildren()
      for(const s of st.schedules||[]){
        const card=add(schedulesList,'article')
        add(card,'strong','','',`${s.title} · ${s.enabled?tr('ARMED','مفعّلة'):tr('DISABLED','معطّلة')} · Target: ${s.targetDeviceId} · Status: ${s.lastStatus}`)
        const actRow=add(card,'div','','z-row')
        button(actRow,'',async()=>{
          const r=await window.ze.run({op:'v4',action:'autopilot.enable',scheduleId:s.scheduleId,enabled:!s.enabled,runImmediately:!s.enabled})
          applyV4State(r.state)
        },s.enabled?'z-danger':'z-primary',s.enabled?tr('Disable','تعطيل'):tr('Enable Explicitly','تفعيل صريح'))
        for(const run of (s.runs||[]).slice(0,3)){
          add(card,'small','','',`${run.status} · ${run.summary}`)
        }
      }

      // Privacy facts
      memToggle.checked=Boolean(st.memoryInReplies)
      memList.replaceChildren()
      for(const f of st.privacyFacts||[]){
        const row=add(memList,'div','','z-row')
        add(row,'span','','',`[${f.scope}/${f.audience} v${f.version}] ${f.content}`)
        button(row,'',async()=>{
          const r=await window.ze.run({op:'v4',action:'privacy.eraseFact',factId:f.factId})
          applyV4State(r.state)
        },'z-danger',tr('Erase','مسح'))
      }

      // Devices
      devList.replaceChildren()
      for(const d of st.devices||[]){
        const card=add(devList,'article')
        add(card,'strong','','',`${d.label} · ${d.platform} · ${d.simulated?'SIMULATION':'LOCAL HOST'} · ${d.status} · ${d.awake?'Awake':'Asleep'}`)
        const acts=add(card,'div','','z-row')
        if(d.status==='active'){
          button(acts,'',async()=>{
            const r=await window.ze.run({op:'v4',action:'devices.consent',deviceId:d.deviceId,consented:!d.consented})
            applyV4State(r.state)
          },d.consented?'z-primary':'',d.consented?tr('Consent Granted','الإذن ممنوح'):tr('Grant Consent','منح الإذن'))
          button(acts,'',async()=>{
            const r=await window.ze.run({op:'v4',action:'devices.setAwake',deviceId:d.deviceId,awake:!d.awake})
            applyV4State(r.state)
          },'',d.awake?tr('Mark Asleep','تعيين كنائم'):tr('Mark Awake','تعيين كنشط'))
          button(acts,'',async()=>{
            try{
              const r=await window.ze.run({op:'v4',action:'devices.assign',deviceId:d.deviceId,capability:d.capabilities[0]||'local_diagnostics',taskLabel:`Check ${d.label}`})
              applyV4State(r.state)
              status.textContent=tr(`Device task ${r.task.status} (${r.task.receipt?.receiptId||'waiting'})`,`مهمة الجهاز: ${r.task.status}`)
            }catch(err){status.textContent=err?.message||'Consent required'}
          },'',tr('Assign Check','تعيين فحص'))
          if(d.simulated){
            button(acts,'',async()=>{
              const r=await window.ze.run({op:'v4',action:'devices.revoke',deviceId:d.deviceId})
              applyV4State(r.state)
            },'z-danger',tr('Revoke','إلغاء'))
          }
        }
      }
      devTasksList.replaceChildren()
      for(const dt of (st.deviceTasks||[]).slice(0,5)){
        add(devTasksList,'small','','',`${dt.taskLabel} (${dt.deviceId}) · ${dt.status} · ${dt.receipt?.receiptId||''}`)
      }

      // Build sessions
      buildList.replaceChildren()
      for(const b of (st.buildSessions||[]).slice(0,5)){
        add(buildList,'small','','',`${b.handoffId} · ${b.mode} · ${b.requestText} · ${b.result?.verification?.reason||(b.result?.verification?.ok?'Verified':'Quarantined')}`)
      }

      // Wallet transactions
      walletTxnsBox.replaceChildren()
      for(const c of st.walletCards||[]){
        add(walletTxnsBox,'small','','',`${c.maskedLabel} · Spent: ${(c.spentDailyMinor/100).toFixed(2)} / ${(c.dailyMinorCap/100).toFixed(2)} ${c.currency}`)
      }
      for(const t of (st.walletTxns||[]).slice(0,6)){
        const row=add(walletTxnsBox,'div','','z-row')
        add(row,'span','','',`${t.merchantRef} · ${(t.totalMinor/100).toFixed(2)} ${t.currency} · ${t.status} · ${t.receiptId||t.previewId}`)
        if(t.status==='settled'){
          button(row,'',async()=>{
            const r=await window.ze.run({op:'v4',action:'wallet.void',txnId:t.txnId})
            if(r.ok)applyV4State(r.state)
          },'',tr('Refund / Reconcile','استرداد'))
        }
      }
    }

    async function refreshV4(){
      try{
        const st=await window.ze.run({op:'v4',action:'state'})
        applyV4State(st)
      }catch(err){status.textContent=tr('Failed to load workspace state: ','تعذّر تحميل الحالة: ')+(err?.message||'ERROR')}
    }
    async function refreshAll(){
      try{browserState=await window.ze.run({op:'xbrowser',action:'list'})}catch{ /* ignore */ }
      await refreshV4()
    }

    selectTab('browser')
    void refreshAll()
    return section
  }

  window.xbotV4Surface={MODES,MODES_AR,renderV4WorkspaceDeck,invokeStopAll,formatStopReceipt}
})()
