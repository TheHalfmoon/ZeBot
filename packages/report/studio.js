// Reuse chat.js dialog, field and OpenWorker composer adaptations. See
// labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt. New owner projections
// keep task output separate from chats and insert memory only on request.
window.installStudio=function({chat,appendDraft,sidebar,dialog,modal,button,add,field,tr,api,getState}){
  const prompt=chat.querySelector('#chatPrompt')
  const links=add(sidebar,'div','studioLinks')
  sidebar.querySelector('#chatConnections').before(links)
  const teams=button(links,'chatTeams',showTeams)
  const memory=button(links,'chatMemory',showMemory)
  const devices=button(links,'chatDevices',showDevices)
  const v4deck=window.xbotV4Surface?button(links,'chatXBotV4',()=>{
    const panel=pane(tr('XBot V4 Workspace','مساحة عمل إكس بوت V4'),'xbotV4',tr(
      'Isolated XBrowser partitions, 6 execution modes, Agent Studio, Multi-Provider Council, Connections, Deep Research, Autopilot, Voice, Memory, Devices, Build, Wallet, and authoritative Stop all.',
      'أقسام XBrowser معزولة، و٦ أنماط تنفيذ، واستوديو المساعدين، والمجلس، والاتصالات، والبحث المعمّق، والتشغيل التلقائي، والإيقاف الشامل.'))
    window.xbotV4Surface.renderV4WorkspaceDeck({panel,dialog,add,button,tr,getState})
  }):null
  for(const b of [teams,memory,devices,...(v4deck?[v4deck]:[])])b.setAttribute('aria-haspopup','dialog')
  function refresh(){
    teams.textContent=tr('Teams','الفرق')
    memory.textContent=tr('Memory','الذاكرة')
    devices.textContent=tr('Device simulator','محاكي الأجهزة')
    if(v4deck)v4deck.textContent=tr('XBot V4','إكس بوت V4')
    devices.disabled=teams.disabled=memory.disabled=!getState()?.current
    if(v4deck)v4deck.disabled=!getState()?.current
  }
  function pane(title,id,description){
    modal(title,id+'Close')
    const panel=add(dialog,'div',id+'Panel','studio-panel')
    add(panel,'p','','studio-intro',description)
    return panel
  }
  function input(parent,title,tag,id,limit){
    const el=field(title,tag,id,'',limit)
    parent.append(el.parentElement)
    return el
  }
  const providers={ollama:'Ollama · 11434','ollama-local':'Ollama · 11435',lmstudio:'LM Studio · 1234'}
  const route=bot=>[providers[bot.provider]||bot.provider,bot.model].filter(Boolean).join(' · ')
  // W19 CLI verbs, rendered with separate consent and test actions.
  function showDevices(){
    const panel=pane(devices.textContent,'device',tr(
      'Simulated devices only. No network or hardware access. Closing the app or restarting its worker clears all registrations and permissions.',
      'أجهزة محاكاة فقط. لا وصول للشبكة أو الأجهزة الحقيقية. تُمسح التسجيلات والأذونات عند إغلاق التطبيق أو إعادة تشغيل الخدمة.'))
    add(panel,'small','','',tr('Test once leaves access off. Allow keeps access on until you remove it or close the app.','الاختبار لمرة واحدة لا يحفظ الإذن. يستمر السماح حتى إلغائه أو إغلاق التطبيق.'))
    const name=input(panel,tr('Device name','اسم الجهاز'),'input','deviceName',40)
    const pair=button(panel,'devicePair',()=>request({op:'register',name:name.value.trim()}),'z-primary',tr('Register simulated device','تسجيل جهاز محاكاة'))
    const status=add(panel,'div','deviceStatus','studio-status')
    status.setAttribute('role','status')
    const list=add(panel,'div','deviceList')
    const refresh=button(panel,'deviceReload',()=>request({op:'list'}),'',tr('Reload devices','إعادة تحميل الأجهزة'))
    const labels={status:tr('Read status','قراءة الحالة'),bell:tr('Increment test counter','زيادة عداد الاختبار'),preview:tr('Preview sample invoice','معاينة فاتورة تجريبية')}
    let revision,busy=false
    function draw(items,pending){
      list.replaceChildren()
      const selected=new Set()
      const targets=pending?.targets
      let review
      if(targets){
        const card=add(list,'article')
        add(card,'strong','','',tr('Review selected counters','مراجعة العدادات المحددة'))
        const desc=add(card,'div','deviceCounterReview')
        for(const target of targets){
          add(desc,'p','','','#'+target.id+' · '+target.name+' · '+target.fingerprint+' · '+target.bells+' → '+(target.bells+1)).dir='auto'
        }
        add(desc,'small','','',tr('Confirm within 30 seconds. If a permission or device changes, no counters will change.',
          'أكّد خلال ٣٠ ثانية. إذا تغيّر إذن أو جهاز فلن يتغيّر أي عدّاد.'))
        const actions=add(card,'div','','studio-actions')
        const finish=op=>request({op,scope:'bell',ids:targets.map(t=>t.id)})
        const cancel=button(actions,'deviceCancel',()=>finish('cancelCounter'),'',tr('Cancel test','إلغاء الاختبار'))
        const confirm=button(actions,'deviceConfirm',()=>finish('confirmCounter'),'z-primary',
          tr('Increment each once','زيادة كل عداد مرة واحدة')+' ('+targets.length+')')
        for(const action of [cancel,confirm])action.setAttribute('aria-describedby',desc.id)
      }else if(!pending&&items.filter(item=>item.permissions.includes('bell')).length>=2){
        const card=add(list,'article')
        add(card,'small','','',tr('Select at least two allowed counters to test them together.',
          'اختر عدادين مسموحًا بهما على الأقل لاختبارهما معًا.'))
        review=button(card,'deviceReviewSelected',()=>request({op:'reviewCounters',scope:'bell',ids:[...selected]}),'',
          tr('Review selected counters','مراجعة العدادات المحددة'))
        review.disabled=true
      }
      for(const item of items){
        const card=add(list,'article')
        const identity='#'+item.id+' · '+item.name+' · '+item.fingerprint
        add(card,'strong','','','#'+item.id+' · '+item.name).dir='auto'
        add(card,'small','','',item.fingerprint+' · '+tr('Counter ','العداد ')+item.bells)
        for(const [scope,label] of Object.entries(labels)){
          const row=add(card,'div','','z-row')
          const granted=item.permissions.includes(scope)
          add(row,'span','','',label+' · '+(granted?tr('Allowed','مسموح'):tr('Off','معطّل')))
          const toggle=button(row,'',()=>request({op:'consent',id:item.id,scope,allow:!granted}),
            'device-'+scope,granted?tr('Remove','إزالة'):tr('Allow','سماح'))
          toggle.disabled=!!pending&&!(scope===pending.scope&&(item.id===pending.id||targets?.some(t=>t.id===item.id)))
          toggle.setAttribute('aria-pressed',String(granted))
          toggle.setAttribute('aria-label',[identity,label,tr('Permission','إذن')].join(' · '))
          const once=button(row,'',()=>request({op:'testOnce',id:item.id,scope}),
            'device-once-'+scope,tr('Test once','اختبار لمرة واحدة'))
          once.hidden=granted||!!pending
          once.setAttribute('aria-label',[once.textContent,identity,label].join(' · '))
          const test=button(row,'',()=>request({op:scope==='bell'?'reviewCounter':'probe',id:item.id,scope}),
            'device-test-'+scope,scope==='bell'?tr('Review test','مراجعة الاختبار'):tr('Test','اختبار'))
          test.hidden=test.disabled=!granted||!!pending
          test.setAttribute('aria-label',[identity,label,test.textContent].join(' · '))
          if(review&&granted&&scope==='bell'){
            const line=add(card,'label','','z-row')
            const choose=add(line,'input','','device-counter-select')
            choose.type='checkbox'
            const caption=tr('Include this counter','إدراج هذا العداد')
            add(line,'span','','',caption)
            choose.setAttribute('aria-label',caption+' · '+identity)
            choose.onchange=()=>{
              if(choose.checked)selected.add(item.id)
              else selected.delete(item.id)
              review.disabled=selected.size<2
              review.textContent=tr('Review selected counters','مراجعة العدادات المحددة')+' ('+selected.size+')'
            }
          }
          if(pending&&item.id===pending.id&&scope===pending.scope){
            const desc=add(card,'p','deviceCounterReview','',identity+' · '+tr('Counter ','العداد ')+pending.bells+' → '+(pending.bells+1))
            desc.dir='auto'
            const actions=add(card,'div','','z-row')
            const cancel=button(actions,'deviceCancel',()=>request({op:'cancelCounter',id:item.id,scope}),'',tr('Cancel test','إلغاء الاختبار'))
            const confirm=button(actions,'deviceConfirm',()=>request({op:'confirmCounter',id:item.id,scope}),'z-primary',tr('Increment once','زيادة لمرة واحدة'))
            for(const action of [cancel,confirm])action.setAttribute('aria-describedby',desc.id)
          }
        }
        const revoke=button(card,'',()=>request({op:'revoke',id:item.id}),'z-danger device-revoke',tr('Revoke device','إلغاء تسجيل الجهاز'))
        revoke.ariaLabel=revoke.textContent+' · '+identity
      }
    }
    async function request(command){
      if(busy)return
      busy=true
      panel.inert=true
      try{
        const result=await api.devices({...command,revision})
        if(!panel.isConnected||!dialog.open)return
        revision=result.revision
        if(command.op==='register')name.value=''
        draw(result.items,result.pending)
        const receipt=result.receipt
        status.textContent=receipt?.targets?tr('Counters updated · ','تم تحديث العدادات · ')+receipt.targets.map(t=>'#'+t.id+' · '+t.fingerprint+' → '+t.bells).join(' / '):
          result.pending?.targets?tr('Check every selected device before confirming.','تحقق من كل جهاز محدد قبل التأكيد.'):
          receipt?[tr('Signed simulation passed','نجحت المحاكاة الموقعة'),'#'+receipt.id,receipt.fingerprint,labels[receipt.scope],receipt.display??(receipt.scope==='bell'?receipt.bells:tr('Available','متاح'))].join(' · ')+(receipt.once?tr(' · Access off',' · الإذن معطّل'):''):
          result.pending?tr('Review the device before confirming. Revoking a device cancels this test.','راجع الجهاز قبل التأكيد. إلغاء تسجيل أي جهاز يلغي الاختبار.'):
          command.op==='cancelCounter'?tr('Test cancelled. Counter unchanged.','أُلغي الاختبار دون تغيير العداد.'):
          command.op==='consent'?'#'+command.id+' · '+labels[command.scope]+' · '+(command.allow?tr('Allowed','مسموح'):tr('Off','معطّل')):
          result.items.length?tr('Registered devices · ','الأجهزة المسجلة · ')+result.items.length:tr('No simulated devices','لا توجد أجهزة محاكاة')
        pair.disabled=!!result.pending||result.items.length>=12
        refresh.hidden=true
      }catch(error){
        if(/STALE|OFFLINE|DENIED/.test(error.message)){
          status.textContent=tr('Session changed. Close this panel and copy any unsaved draft before reloading.','تغيرت الجلسة. أغلق اللوحة وانسخ أي مسودة غير محفوظة قبل إعادة التحميل.')
          list.replaceChildren()
          pair.disabled=true
          refresh.textContent=tr('Reload app','إعادة تحميل التطبيق')
          refresh.onclick=()=>location.reload()
          refresh.hidden=false
          return
        }
        status.textContent=tr('Could not confirm the change. Reload devices before trying again.','تعذّر تأكيد التغيير. أعد تحميل الأجهزة قبل المحاولة مرة أخرى.')
        refresh.hidden=false
        list.replaceChildren()
        pair.disabled=true
      }finally{
        panel.inert=false
        busy=false
        if(['reviewCounter','reviewCounters'].includes(command.op)&&dialog.open&&panel.isConnected)list.querySelector('#deviceCancel')?.focus()
      }
    }
    void request({op:'list'})
  }
  function showTeams(){
    const originalThread=getState().current.id
    const panel=pane(teams.textContent,'team',tr(
      'Synthetic data only. Selected bots receive the task. The lead combines their replies.',
      'بيانات تجريبية فقط. يتلقى المساعدون المحددون المهمة ويجمع القائد ردودهم.'))
    const bots=getState().bots.filter(b=>!b.disconnected&&!b.disabled&&b.enabled!==false)
    const displayName=bot=>bots.some(other=>other!==bot&&other.name===bot.name)?
      bot.name+' ('+(bots.indexOf(bot)+1)+')':bot.name
    const participant=item=>{
      const bot=bots.find(b=>b.id===item.botId&&b.name===item.name)
      return (bot?displayName(bot):item.name)+' · '+route(item)
    }
    const delivery=step=>step.shareWithLead?tr('Shared with the lead','تمت المشاركة مع القائد'):
      tr('Sent directly to the contributor','أُرسل مباشرةً إلى المشارك')
    const history=add(panel,'details','teamHistory')
    add(history,'summary','','',tr('Recent tasks','المهام الأخيرة'))
    const recent=add(history,'div','teamRecent')
    history.ontoggle=async()=>{
      if(!history.open)return
      recent.textContent=tr('Loading tasks…','جارٍ تحميل المهام…')
      try{
        const jobs=await api.team({op:'history'})
        if(!history.open||!history.isConnected)return
        recent.replaceChildren()
        if(!jobs.length)recent.textContent=tr('No tasks yet.','لا توجد مهام بعد.')
        for(const job of jobs){
          const row=button(recent,'',()=>{
            if(running||loading)return
            history.open=false
            void request({op:'status',id:job.id})
          },'',job.task)
          row.dir='auto'
          row.disabled=running||loading
        }
      }catch{recent.textContent=tr('Reopen to retry.','أعد الفتح للمحاولة مجددًا.')}
    }
    const saved=add(panel,'details','teamSaved')
    add(saved,'summary','','',tr('Saved workflows','مسارات العمل المحفوظة'))
    const library=add(saved,'div','teamLibrary')
    const notice=add(panel,'small','teamNotice')
    notice.setAttribute('role','status')
    let displayed
    async function workflows(cmd){
      if(loading||running)return
      saved.inert=true
      try{
        if(cmd){
          const plan=await api.team(cmd)
          if(!panel.isConnected||!dialog.open||running)return
          if(cmd.op==='restore'){
            if(plan.roster){
              const row=await api.team({op:'rosterRead',id:plan.roster.id})
              if(!panel.isConnected||!dialog.open||running||loading||row.revision!==plan.roster.revision)throw Error('Changed')
              setPool(row.ids.filter(id=>!row.paused.includes(id)),row)
            }else setPool()
            task.value=plan.task
            sources.value=(plan.sources||[]).join('\n')
            mode.value=plan.mode
            applyProposal(plan)
            saved.open=false
            notice.textContent=tr('Restored for review. Edit before starting.','تمت الاستعادة للمراجعة. عدّل قبل البدء.')
            task.focus()
            return
          }
          notice.textContent=cmd.op==='save'?tr('Saved locally','تم الحفظ محليًا'):tr('Removed from saved workflows','تمت الإزالة من المسارات المحفوظة')
        }
        const rows=await api.team({op:'saved'})
        library.replaceChildren()
        if(!rows.length)library.textContent=tr('Save a completed assignment below its answer.','احفظ مهمة مكتملة من أسفل إجابتها.')
        for(const {id,title} of rows){
          const row=add(library,'div','','z-row')
          button(row,'',()=>workflows({op:'restore',id}),'',title)
          button(row,'',()=>workflows({op:'forget',id}),'z-icon',tr('Remove ','إزالة ')+title,'trash',true)
        }
      }catch{notice.textContent=tr('Check the original bots and models. Changed teams must be reviewed again.','تحقق من المساعدين والنماذج الأصلية. راجع الفرق المتغيرة مجددًا.')}
      finally{saved.inert=false}
    }
    saved.ontoggle=()=>{if(saved.open)void workflows()}
    const groups=add(panel,'details','teamGroups')
    add(groups,'summary','','',tr('My teams','فرقي'))
    add(groups,'small','','',tr('Save people and a lead. Each new assignment starts without previous messages or permissions. Paused members stay out of the draft.','احفظ المشاركين والقائد. تبدأ كل مهمة دون رسائل أو أذونات سابقة. يُستبعد الأعضاء المتوقفون من المسودة.'))
    const shelf=add(groups,'div','teamShelf')
    const title=input(groups,tr('Team name','اسم الفريق'),'input','groupTitle',80)
    let editingGroup,groupBusy=false
    const roster=add(groups,'div','groupRoster','studio-fields')
    const roles=bots.filter(bot=>bot.model).map(bot=>{
      const choice=input(roster,displayName(bot)+' · '+route(bot),'select','member-'+bot.id)
      for(const [key,label] of [['off',tr('Outside team','خارج الفريق')],['on',tr('Participating','مشارك')],['paused',tr('Paused','متوقف')]])
        choice.add(new Option(label,key))
      choice.onchange=updateGroup
      return {choice,bot}
    })
    const captain=input(groups,tr('Team lead','قائد الفريق'),'select','groupLead')
    const buttons=add(groups,'div','','studio-actions')
    const saveGroup=button(buttons,'groupSave',()=>{
      const ids=[],paused=[]
      for(const {choice,bot} of roles){
        if(choice.value!=='off')ids.push(bot.id)
        if(choice.value==='paused')paused.push(bot.id)
      }
      void groupRequest({op:'rosterSave',...editingGroup,title:title.value.trim(),ids,paused,lead:captain.value})
    },'z-primary',tr('Save team','حفظ الفريق'))
    button(buttons,'groupNew',()=>editGroup(),'',tr('New team','فريق جديد'))
    const groupNote=add(groups,'small','groupNote')
    groupNote.setAttribute('role','status')
    title.oninput=captain.onchange=updateGroup
    function updateGroup(){
      const before=captain.value
      captain.replaceChildren(new Option(tr('Choose a lead','اختر قائدًا'),''))
      for(const {choice,bot} of roles)if(choice.value==='on')captain.add(new Option(displayName(bot),bot.id))
      captain.value=before
      if(!captain.value)captain.selectedIndex=0
      saveGroup.disabled=!title.value.trim()||!captain.value||roles.filter(r=>r.choice.value!=='off').length>16
    }
    function editGroup(row){
      editingGroup=row?{id:row.id,revision:row.revision}:undefined
      title.value=row?.title||''
      for(const {choice,bot} of roles)
        choice.value=row?.paused.includes(bot.id)?'paused':row?.ids.includes(bot.id)?'on':'off'
      updateGroup()
      captain.value=row?.lead||''
      updateGroup()
      title.focus()
    }
    async function groupRequest(command={op:'rosterList'},use=false){
      if(groupBusy||loading||running)return
      groupBusy=true
      controls()
      groupNote.textContent=''
      try{
        const row=await api.team(command)
        if(!dialog.open||!panel.isConnected||running||loading)return
        if(command.op==='rosterRead'){
          if(!use){editGroup(row);return}
          const ids=row.ids.filter(id=>!row.paused.includes(id))
          setPool(ids,row)
          applyProposal({ids,lead:row.lead,task:task.value,strategy:'team',assignments:{}})
          groups.open=false
          notice.textContent=tr('Team loaded. Check the current task and recipients before starting.','تم تحميل الفريق. راجع المهمة الحالية والمستلمين قبل البدء.')
          task.focus()
          return
        }
        if(command.id&&command.id===rosterRef?.id&&['rosterSave','rosterDelete'].includes(command.op)){
          for(const c of checks)c.check.checked=false
          lead.value=''
          setPool()
          notice.textContent=tr('Team changed. Review the recipients again.','تغير الفريق. راجع المستلمين مجددًا.')
        }
        if(command.op==='rosterSave'||(command.op==='rosterDelete'&&editingGroup?.id===command.id))editGroup()
        const rows=command.op==='rosterList'?row:await api.team({op:'rosterList'})
        shelf.dataset.loaded='true'
        shelf.replaceChildren()
        for(const {id,title,revision} of rows){
          const card=add(shelf,'div','','studio-actions')
          button(card,'',()=>groupRequest({op:'rosterRead',id},true),'group-use',title)
          button(card,'',()=>groupRequest({op:'rosterRead',id}),'group-edit',tr('Edit','تعديل'),'edit')
          const remove=button(card,'',()=>{
            remove.hidden=true
            const confirm=button(card,'',()=>groupRequest({op:'rosterDelete',id,revision}),'z-danger',tr('Confirm removal','تأكيد الإزالة'))
            const cancel=button(card,'',()=>{confirm.remove();cancel.remove();remove.hidden=false},'',tr('Cancel','إلغاء'))
            confirm.focus()
          },'z-danger',tr('Remove','إزالة'))
        }
        if(command.op==='rosterSave')groupNote.textContent=tr('Team saved','تم حفظ الفريق')
      }catch{groupNote.textContent=tr('Check the original assistants and models. Reopen My teams to refresh.','راجع المساعدين والنماذج الأصلية. أعد فتح فرقي للتحديث.')}
      finally{groupBusy=false;controls()}
    }
    groups.ontoggle=()=>{if(groups.open)void groupRequest()}
    updateGroup()
    let activePool=bots,groupLead,rosterRef
    const leave=button(panel,'groupLeave',()=>{setPool();notice.textContent='';controls()},'')
    leave.hidden=true
    function setPool(ids,row){
      activePool=ids?ids.map(id=>bots.find(b=>b.id===id)):bots
      rosterRef=row?{id:row.id,revision:row.revision}:undefined
      thread.open=false
      thread.hidden=!row
      historyList.replaceChildren()
      shownMessages=[]
      pageStack=[]
      olderCursor=null
      earlier.hidden=newer.hidden=true
      draft.value=messageStatus.textContent=''
      audienceChoice.replaceChildren(new Option(tr('All active members','كل المشاركين النشطين'),''))
      for(const b of activePool)audienceChoice.add(new Option('@'+displayName(b)+' · '+route(b),b.id))
      groupLead=row?.lead
      leave.hidden=!row
      leave.textContent=row?row.title+tr(' · Show all assistants',' · إظهار جميع المساعدين'):''
      for(const c of checks)if(!activePool.includes(c.bot))c.check.checked=false
      syncAssignments()
      updateMembers()
    }
    const thread=add(panel,'details','teamThread')
    thread.hidden=true
    add(thread,'summary','','',tr('Group messages','رسائل الفريق'))
    add(thread,'small','','',tr('Messages stay local until you select them for a task. Every contributor and the lead must be on the recipient list. Team edits start a new history.','تبقى الرسائل محلية حتى تختارها لمهمة. يجب أن تشمل قائمة المستلمين جميع المشاركين والقائد. تعديل الفريق يبدأ سجلًا جديدًا.'))
    let shownMessages=[],pageStack=[],olderCursor=null
    const navigation=add(thread,'div','','studio-actions')
    const earlier=button(navigation,'groupEarlier',()=>loadThread(false,[...pageStack,olderCursor]),'',tr('Earlier messages','الرسائل السابقة'))
    const newer=button(navigation,'groupNewer',()=>loadThread(false,pageStack.slice(0,-1)),'',tr('Newer messages','الرسائل الأحدث'))
    earlier.hidden=newer.hidden=true
    const historyList=add(thread,'div','groupPosts')
    const audienceChoice=input(thread,tr('Message audience','مستلمو الرسالة'),'select','groupAudience')
    const draft=input(thread,tr('Message','رسالة'),'textarea','groupMessage',4096)
    const post=button(thread,'groupPost',()=>loadThread(true),'',tr('Save message','حفظ الرسالة'))
    const messageStatus=add(thread,'small','groupMessageStatus')
    messageStatus.setAttribute('role','status')
    const picked=()=>[...historyList.querySelectorAll('input:checked')].map(el=>Number(el.value))
    let threadBusy=false
    async function loadThread(send=false,pages=send?[]:pageStack){
      const target=rosterRef
      if(!target||threadBusy||running||loading)return
      threadBusy=true
      controls()
      try{
        if(send){
          const recipients=audienceChoice.value?[audienceChoice.value]:activePool.map(b=>b.id)
          await api.team({op:'messagePost',...target,recipients,text:draft.value.trim()})
          if(rosterRef!==target)return
          draft.value=''
        }
        const {rows,older}=await api.team({op:'messagePage',...target,...(pages.length?{before:pages.at(-1)}:{})})
        if(rosterRef!==target||!panel.isConnected)return
        const active=picked()
        const retained=shownMessages.filter(m=>active.includes(m.seq)&&!rows.some(r=>r.seq===m.seq))
        shownMessages=[...retained,...rows]
        pageStack=pages
        olderCursor=older
        earlier.hidden=older===null
        newer.hidden=!pages.length
        historyList.replaceChildren()
        historyList.scrollTop=0
        for(const row of shownMessages){
          if(retained.length&&row===retained[0])add(historyList,'strong','','',tr('From other pages','من صفحات أخرى'))
          if(retained.length&&row===rows[0])add(historyList,'strong','','',tr('This page','هذه الصفحة'))
          const label=add(historyList,'label')
          const check=add(label,'input')
          check.type='checkbox'
          check.value=String(row.seq)
          check.dataset.audience=JSON.stringify(row.recipients)
          check.checked=active.includes(row.seq)
          check.onchange=()=>{
            if(picked().length>16){
              check.checked=false
              messageStatus.textContent=tr('Select up to 16 messages.','اختر حتى ١٦ رسالة.')
            }
            controls()
          }
          add(label,'small','','',tr('You → ','أنت ← ')+row.recipients.map(id=>'@'+displayName(activePool.find(b=>b.id===id))).join(' · '))
          add(label,'div','','studio-content',row.text).dir='auto'
          if(row.recipients.length===1){
            button(historyList,'',()=>{
              applyProposal({ids:row.recipients,lead:row.recipients[0],strategy:'quick',task:task.value,assignments:{}})
              for(const el of historyList.querySelectorAll('input'))el.checked=el===check
              controls()
              task.focus()
            },'group-direct',tr('Ask this assistant privately','اسأل هذا المساعد على انفراد'))
          }
        }
        messageStatus.textContent=rows.length?tr('Page ','صفحة ')+(pages.length+1)+tr(' · Select up to 16 messages for this task.',' · اختر حتى ١٦ رسالة لهذه المهمة.'):tr('No messages yet.','لا رسائل بعد.')
      }catch{messageStatus.textContent=tr('Unable to load or save. Check the team and avoid sensitive data.','تعذر التحميل أو الحفظ. راجع الفريق وتجنب المعلومات الحساسة.')}
      finally{threadBusy=false;controls()}
    }
    thread.ontoggle=()=>{if(thread.open)void loadThread()}
    draft.oninput=controls
    const scopeNote=add(panel,'small','teamScope')
    const task=input(panel,tr('Task','المهمة'),'textarea','teamTask',8192)
    const preview=add(panel,'aside','teamCalculator','ze-check')
    preview.hidden=true
    const choices=add(panel,'div','','studio-fields')
    const strategy=input(choices,tr('Strategy','الاستراتيجية'),'select','teamStrategy')
    for(const [key,title] of [['smart',tr('Smart','ذكي')],['quick',tr('Quick','سريع')],['team',tr('Team','فريق')],['council',tr('Council','مجلس')],
      ['research',tr('Deep Research · local sources','بحث معمّق · مصادر محلية')],
      ['autopilot',tr('Autopilot · draft only','الطيار الآلي · مسودة فقط')]])
      strategy.add(new Option(title,key))
    const suggest=button(choices,'teamSuggest',()=>{
      if(strategy.value==='smart'&&!picked().length&&window.zeVerify.render(preview,task.value,'',[],tr)){
        notice.textContent=tr('Calculated locally. No model was called.','حُسبت النتيجة محليًا دون استدعاء نموذج.')
        preview.scrollIntoView({block:'center'})
        return
      }
      const plan=window.proposeTeam(activePool,task.value,strategy.value,document.documentElement.lang==='ar')
      if(plan){if(groupLead&&plan.strategy!=='quick')plan.lead=groupLead;proposedStrategy=strategy.value;notice.textContent='';applyProposal(plan)}
    },'',tr('Suggest a team','اقتراح فريق'))
    let proposedTask,proposedStrategy
    function applyProposal(plan){
      preview.hidden=true
      proposedTask=plan.task===undefined?task.value:undefined
      strategy.value=plan.strategy
      for(const c of checks)c.check.checked=plan.ids.includes(c.bot.id)
      lead.value=plan.lead
      assignments.replaceChildren()
      syncAssignments(plan.assignments)
      controls()
      members.scrollIntoView({block:'nearest'})
    }
    const guide=add(panel,'small','teamGuide')
    const sources=input(panel,tr('Sources · paste 2–6 excerpts, one per line','المصادر · ألصق من مقتطفين إلى ستة، كل منها في سطر'),
      'textarea','teamSources',3200)
    sources.rows=5
    sources.dir='auto'
    sources.oninput=controls
    const excerpts=()=>sources.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
    const countNote=add(sources.parentElement,'small','teamSourceCount')
    countNote.setAttribute('aria-live','polite')
    const members=add(panel,'fieldset','teamMembers')
    add(members,'legend','','',tr('Choose your team','اختر فريقك'))
    const checks=bots.map(bot=>{
      const row=add(members,'label')
      const check=add(row,'input')
      check.type='checkbox'
      check.value=bot.id
      const text=add(row,'span')
      add(text,'bdi','','',displayName(bot))
      add(text,'small','','',bot.model?route(bot):tr('Choose a model first','اختر نموذجًا أولًا')).dir='auto'
      check.onchange=()=>{syncAssignments();updateMembers()}
      return {check,bot}
    })
    const fields=add(panel,'div','','studio-fields')
    const lead=input(fields,tr('Team lead','قائد الفريق'),'select','teamLead')
    lead.required=true
    lead.onchange=controls
    lead.oninput=controls
    const mode=input(fields,tr('Work order','طريقة العمل'),'select','teamMode')
    mode.add(new Option(tr('In parallel','بالتوازي'),'parallel'))
    mode.add(new Option(tr('In sequence','بالتتابع'),'sequential'))
    const assignments=add(panel,'div','teamAssignments')
    function syncAssignments(values={}){
      const active=selected()
      for(const el of assignments.querySelectorAll('textarea'))if(!active.some(b=>b.id===el.dataset.bot))el.parentElement.remove()
      for(const b of active){
        if([...assignments.querySelectorAll('textarea')].some(el=>el.dataset.bot===b.id))continue
        const el=input(assignments,displayName(b)+' · '+tr('Focus','التخصص'),'textarea','focus-'+b.id,4096)
        el.dataset.bot=b.id
        el.value=values[b.id]||''
        el.placeholder=tr('Optional individual assignment','مهمة فردية اختيارية')
      }
    }
    function focuses(){
      return Object.fromEntries([...assignments.querySelectorAll('textarea')].filter(el=>el.value.trim()).map(el=>[el.dataset.bot,el.value.trim()]))
    }
    strategy.onchange=()=>{proposedStrategy=strategy.value;controls()}
    mode.onchange=controls
    task.oninput=()=>{
      preview.hidden=true
      if(proposedTask!==undefined&&task.value!==proposedTask){
        proposedTask=undefined
        strategy.value=proposedStrategy
        assignments.replaceChildren()
        lead.value=''
        for(const c of checks)c.check.checked=false
        notice.textContent=tr('Task changed. Review a new suggestion or choose the contributors again.','تغيرت المهمة. راجع اقتراحًا جديدًا أو أعد اختيار المشاركين.')
      }
      controls()
    }
    const hint=add(panel,'small','teamHint')
    const actions=add(panel,'div','','studio-actions')
    const start=button(actions,'teamStart',()=>request({op:'start',contextSeqs:picked(),roster:rosterRef,ids:selected().map(b=>b.id),
      strategy:strategy.value,...(strategy.value==='research'?{sources:excerpts()}:{}),assignments:focuses(),lead:strategy.value==='quick'?selected()[0].id:lead.value,task:task.value.trim(),mode:mode.value}),'z-primary',tr('Start task','بدء المهمة'))
    const stop=button(actions,'teamStop',()=>request({op:'stop',id:displayed.id,revision:displayed.revision}),'z-danger',tr('Stop team','إيقاف الفريق'),'stop')
    const reload=button(actions,'teamRefresh',()=>request({op:'status'}),'',tr('Refresh','تحديث'),'retry')
    const status=add(panel,'div','teamStatus','studio-status')
    status.setAttribute('role','status')
    // W38 is deliberately separate from proposals, tasks and saved rosters.
    const portable=add(panel,'details','teamPortable')
    add(portable,'summary','','',tr('Portable roles','نقل الأدوار'))
    add(portable,'p','','',tr(
      'Check the assistants above and choose one of them as lead. Export includes only roles and reporting lines. Names, messages, models and permissions stay here.',
      'حدّد المساعدين أعلاه واختر أحدهم قائدًا. يُصدّر التطبيق الأدوار وعلاقات التفويض فقط. تبقى الأسماء والرسائل والنماذج والأذونات هنا.'))
    const exportRoles=button(portable,'teamExportRoles',()=>roleRequest(true),'',tr('Export selected roles','تصدير الأدوار المحددة'))
    const roleOutput=input(portable,tr('Role JSON to copy','بيانات الأدوار للنسخ بصيغة JSON'),'textarea','teamRoleOutput',32768)
    roleOutput.readOnly=true
    const roleInput=input(portable,tr('Paste role JSON to preview','ألصق بيانات الأدوار بصيغة JSON للمعاينة'),'textarea','teamRoleInput',32768)
    for(const el of [roleOutput,roleInput]){
      el.dir='ltr'
      el.spellcheck=false
      el.autocomplete='off'
      el.rows=4
    }
    const previewRoles=button(portable,'teamPreviewRoles',()=>roleRequest(false),'',tr('Preview inactive roles','معاينة الأدوار غير النشطة'))
    const roleStatus=add(portable,'p','teamRoleStatus')
    roleStatus.setAttribute('role','status')
    const roleList=add(portable,'ol','teamRoleList')
    let roleBusy=false,lastSelection=''
    function roleSelection(){
      const ids=selected().map(b=>b.id)
      const captain=strategy.value==='quick'?(ids.length===1?ids[0]:''):lead.value
      return {op:'rosterExportRoles',ids,lead:captain,roster:rosterRef}
    }
    function clearRoles(){
      roleList.replaceChildren()
      roleStatus.textContent=''
      roleStatus.dataset.state=''
    }
    roleInput.oninput=()=>{clearRoles();controls()}
    async function roleRequest(exporting){
      if(roleBusy||running||loading||getState()?.current?.id!==originalThread)return
      const selection=lastSelection,text=roleInput.value
      const current=()=>dialog.open&&panel.isConnected&&!running&&!loading&&getState()?.current?.id===originalThread&&
        (exporting?selection===JSON.stringify(roleSelection()):text===roleInput.value)
      roleBusy=true
      if(exporting)roleOutput.value=''
      clearRoles()
      controls()
      try{
        const result=await api.team(exporting?roleSelection():{op:'rosterPreviewRoles',text})
        if(!current())return
        if(exporting){
          roleOutput.value=result.text
          roleOutput.focus()
          roleOutput.select()
          roleStatus.textContent=tr('Role JSON is ready to copy.','بيانات الأدوار جاهزة للنسخ.')
          roleStatus.dataset.state='export'
        }else{
          for(const item of result.roles){
            const label=item.role==='main'?tr('Lead','القائد'):item.role==='custom'?tr('Custom','مخصص'):item.role
            const links=item.delegates.length?' → '+item.delegates.join(', '):''
            const row=add(roleList,'li','','',label+' · ')
            add(row,'bdi','','',item.id+links).dir='ltr'
          }
          roleStatus.textContent=tr('Preview only. All roles are inactive. Your team is unchanged.',
            'معاينة فقط. جميع الأدوار غير نشطة ولم يتغير فريقك.')
          roleStatus.dataset.state='preview'
        }
      }catch{
        if(current()){
          roleStatus.dataset.state='error'
          roleStatus.textContent=exporting?tr('Check the selected assistants and lead.','تحقق من المساعدين المحددين والقائد.'):
            tr('Use the original role JSON from Teams.','استخدم بيانات JSON الأصلية المصدّرة من الفرق.')
        }
      }finally{roleBusy=false;if(panel.isConnected)controls()}
    }
    const correction=add(panel,'details','teamRevision')
    add(correction,'summary','','',tr('Change an assignment','تعديل مهمة أحد المشاركين'))
    add(correction,'small','','',tr('The original task stays the same. This replaces one focus and repeats any dependent reviews. Earlier reservations may still count.','تبقى المهمة الأصلية كما هي. يتغير تكليف مشارك واحد وتُعاد المراجعات التابعة له. قد تبقى الحجوزات السابقة محسوبة.'))
    const member=input(correction,tr('Contributor','المشارك'),'select','teamCorrectMember')
    const focus=input(correction,tr('New focus','التكليف الجديد'),'textarea','teamCorrection',4096)
    const disclosure=add(correction,'label','','z-row')
    const shareUpdate=add(disclosure,'input','teamShareUpdate')
    shareUpdate.type='checkbox'
    const audience=add(disclosure,'span')
    const correct=button(correction,'teamCorrect',()=>request({op:'correct',id:displayed.id,revision:displayed.revision,
      index:Number(member.value),shareWithLead:shareUpdate.checked,focus:focus.value.trim()}),'z-primary',tr('Apply change','تطبيق التعديل'))
    member.onchange=()=>{shareUpdate.checked=false;focus.value=displayed.steps[Number(member.value)]?.assignment||'';controls()}
    focus.oninput=controls
    const recovery=add(panel,'details','teamRecovery')
    add(recovery,'summary','','',tr('Resume unfinished work','استئناف العمل المتبقي'))
    const remaining=add(recovery,'p')
    const resume=button(recovery,'teamResume',()=>request({op:'resume',id:displayed.id,revision:displayed.revision}),
      'z-primary',tr('Confirm and resume','تأكيد الاستئناف'))
    const previous=add(panel,'div','teamAssignment','studio-content')
    previous.dir='auto'
    const reuse=button(panel,'teamReuse',()=>{task.value=previous.textContent;task.oninput();task.focus()},
      '',tr('Reuse task text','استخدام نص المهمة مجددًا'),'retry')
    const steps=add(panel,'ol','teamSteps')
    const citations=add(panel,'section','teamCitations')
    citations.hidden=true
    const final=add(panel,'div','teamFinal')
    add(final,'h3','','',tr('Combined answer','الإجابة الموحّدة'))
    const verification=add(final,'aside','teamVerify','ze-check')
    let reviewed
    const useTotal=button(final,'teamUseTotal',()=>{
      if(!reviewed||reviewed.result!==displayed||loading||running||prompt.disabled||
        !dialog.open||!panel.isConnected||getState()?.current.id!==originalThread)return
      appendDraft(reviewed.text,notice)
    },'',tr('Add checked calculation to draft','إضافة الحساب المتحقق منه إلى المسودة'))
    useTotal.hidden=true
    const proposal=add(final,'details','teamProposal')
    const proposalLabel=add(proposal,'summary','','',tr('Model proposal · Unverified','اقتراح النموذج · غير متحقق منه'))
    const answer=add(proposal,'div','teamAnswer','studio-content')
    answer.dir='auto'
    const figures=add(final,'details','teamFigures')
    const updates=add(final,'div','teamUpdates')
    const saveName=input(final,tr('Workflow name','اسم مسار العمل'),'input','teamSaveName',80)
    const save=button(final,'teamSave',async()=>{
      if(!displayed?.id||!saveName.value.trim())return
      await workflows({op:'save',id:displayed.id,title:saveName.value})
      notice.scrollIntoView({block:'nearest'})
    },'',tr('Save task and team for review','حفظ المهمة والفريق للمراجعة'))
    final.hidden=true
    const states={
      pending:tr('Pending','قيد الانتظار'),queued:tr('Queued','في قائمة الانتظار'),
      running:tr('Working','قيد التنفيذ'),done:tr('Done','اكتملت'),
      completed:tr('Completed','اكتملت'),cancelled:tr('Cancelled','أُلغيت'),
      interrupted:tr('Interrupted','انقطعت'),stopped:tr('Stopped','توقفت'),failed:tr('Failed','تعذّرت'),skipped:tr('Skipped','تم تخطيها')
    }
    let running=false,loading=true,unavailable=false,serial=0,timer
    function selected(){return activePool.filter(b=>checks.some(c=>c.bot===b&&c.check.checked))}
    function updateMembers(){
      const before=lead.value
      lead.replaceChildren(new Option(tr('Choose a lead','اختر قائدًا'),''))
      for(const b of activePool.filter(bot=>bot.model))lead.add(new Option(displayName(b)+' · '+route(b),b.id))
      if(activePool.some(b=>b.id===before))lead.value=before
      controls()
    }
    function controls(){
      const locked=loading||running
      const projection=roleSelection()
      const snapshot=JSON.stringify(projection)
      if(lastSelection!==snapshot){
        lastSelection=snapshot
        roleOutput.value=''
        if(roleStatus.dataset.state==='export')clearRoles()
      }
      portable.inert=locked
      exportRoles.disabled=locked||roleBusy||groupBusy||!projection.ids.includes(projection.lead)
      previewRoles.disabled=locked||roleBusy||!roleInput.value.trim()
      useTotal.disabled=locked||prompt.disabled
      leave.disabled=locked
      groups.inert=locked||groupBusy
      saved.inert=save.disabled=locked
      for(const b of recent.querySelectorAll('button'))b.disabled=locked
      reuse.hidden=locked||!previous.textContent||!!task.value
      for(const {check,bot} of checks)check.disabled=locked||!activePool.includes(bot)||!bot.model||(!check.checked&&selected().length>=16)
      const quick=strategy.value==='quick',council=strategy.value==='council',auto=strategy.value==='smart'
      const count=selected().length
      strategy.disabled=task.disabled=locked
      mode.disabled=locked||quick
      lead.disabled=locked||quick||lead.options.length<2
      lead.parentElement.hidden=quick
      assignments.inert=locked
      const deterministic=auto&&!picked().length&&!!window.zeVerify.compute(task.value)
      suggest.textContent=deterministic?tr('Calculate locally','احسب محليًا'):tr('Suggest a team','اقتراح فريق')
      suggest.disabled=locked||!task.value.trim()||(!deterministic&&lead.options.length<2)
      const research=strategy.value==='research',autopilot=strategy.value==='autopilot'
      const inputRows=excerpts()
      const invalidSources=research&&(inputRows.length<2||inputRows.length>6||inputRows.some(x=>x.length>512))
      sources.parentElement.hidden=!research
      sources.disabled=locked||!research
      countNote.textContent=invalidSources?tr('Use 2–6 lines, up to 512 characters each.','استخدم من سطرين إلى ستة أسطر، حتى ٥١٢ حرفًا لكل سطر.'):
        tr('Excerpts · ','المقتطفات · ')+inputRows.length
      const ready=count>=(council?2:1)&&count<=(quick?1:research||autopilot?4:16)
      const calls=count+(quick?0:autopilot?3:council||research?2:1)
      guide.textContent=auto?tr('Describe the work and select Suggest a team. Review the proposed mode and recipients before starting.','صف العمل واختر اقتراح فريق. راجع الوضع والمستلمين قبل البدء.'):
        research?tr('All selected assistants and the lead receive these excerpts. Compare exact quotes and review omissions. No web access.',
          'يتلقى جميع المشاركين والقائد هذه المقتطفات. قارن الاقتباسات وراجع ما فات. لا يوجد تصفح للويب.'):
        autopilot?tr('The lead shares a plan with the team, then checks and revises the draft. Nothing is sent outside the local team or scheduled.',
          'يشارك القائد خطة مع الفريق، ثم يراجع المسودة وينقحها. لا إرسال خارج الفريق المحلي ولا جدولة.'):
        council?tr('Independent proposals, then a critique and reconciliation by the lead. Always check the evidence.','مقترحات مستقلة ثم نقد وتوفيق من القائد. تحقق من الأدلة دائمًا.'):
        quick?tr('One assistant receives the task. No synthesis.','يتلقى مساعد واحد المهمة دون دمج.'):
        tr('Each contributor receives the task and their focus. The lead sees their replies.','يتلقى كل مشارك المهمة وتخصصه. يرى القائد ردودهم.')
      hint.textContent=lead.options.length<2?tr('Configure a local assistant first.','أعدّ مساعدًا محليًا أولاً.'):
        auto?'':!ready&&(research||autopilot)?tr('Select 1 to 4 contributors.','اختر من مشارك واحد إلى أربعة.'):!ready?(quick?tr('Select exactly one assistant.','اختر مساعدًا واحدًا.'):council?tr('Select 2 to 16 contributors.','اختر من ٢ إلى ١٦ مشاركًا.'):tr('Select 1 to 16 contributors.','اختر من ١ إلى ١٦ مشاركًا.')):
        tr('Local calls · ','طلبات محلية · ')+calls+tr(' · Maximum output tokens · ',' · الحد الأقصى لرموز الإخراج · ')+(calls*2048)+tr(' · Maximum concurrent requests · ',' · الحد الأقصى للطلبات المتزامنة · ')+(mode.value==='parallel'?Math.min(2,count):1)
      thread.inert=locked||threadBusy
      post.disabled=!draft.value.trim()
      const recipients=new Set(selected().map(b=>b.id))
      if(!quick&&lead.value)recipients.add(lead.value)
      const invalid=[...historyList.querySelectorAll('input:checked')].some(el=>{
        const permitted=JSON.parse(el.dataset.audience)
        return [...recipients].some(id=>!permitted.includes(id))
      })
      scopeNote.textContent=!picked().length?'':invalid?tr('Selected messages cannot go to all recipients. Change the team or deselect the messages.','لا يجوز إرسال الرسائل المختارة لكل المستلمين. عدّل الفريق أو ألغِ الاختيار.'):
        tr('Included messages · ','الرسائل المرفقة · ')+picked().length+' → '+activePool.filter(b=>recipients.has(b.id)).map(displayName).join(' · ')
      start.disabled=locked||invalidSources||threadBusy||invalid||picked().length>16||groupBusy||unavailable||auto||!ready||(!quick&&!lead.value)||!task.value.trim()
      start.hidden=running
      stop.hidden=!running
      stop.disabled=loading
      correction.hidden=!running||!displayed?.revision
      member.disabled=focus.disabled=loading||unavailable
      correct.disabled=focus.disabled||!focus.value.trim()||focus.value.trim()===displayed?.steps[Number(member.value)]?.assignment
      recovery.hidden=running||!displayed?.revision||!['cancelled','interrupted','failed'].includes(displayed.status)
      resume.disabled=locked||unavailable
      reload.hidden=!unavailable
    }
    function display(result){
      const changed=displayed?.id!==result.id||displayed?.revision!==result.revision
      displayed=result
      status.dataset.revision=String(result.revision||0)
      if(changed){
        recovery.open=correction.open=false
        member.replaceChildren()
        for(const [index,item] of result.steps.slice(0,result.scheduled||0).entries())
          member.add(new Option(participant(item),String(index)))
        shareUpdate.checked=false
        disclosure.hidden=result.strategy==='quick'||!result.steps.length
        audience.textContent=disclosure.hidden?'':tr(
          'Share the change and its reply with the lead. Leave unchecked to withhold both from review · ',
          'شارك التعديل والرد مع القائد. اترك الخيار دون تحديد لحجبهما عن المراجعة · ')+participant(result.steps.at(-1))
        focus.value=result.steps[0]?.assignment||''
      }
      if(!result.running){
        const pending=result.steps.filter(s=>s.status!=='done')
        remaining.textContent=tr('Completed replies will be reused. New local requests may consume additional units. Review the task below. Pending calls · ','ستُستخدم الردود المكتملة. قد تستهلك الطلبات المحلية وحدات إضافية. راجع المهمة أدناه. الطلبات المتبقية · ')+pending.length+' · '+pending.map(participant).join(' / ')
        for(const step of result.steps.filter(s=>s.corrected)){
          add(remaining,'span','','studio-content',participant(step)+' · '+delivery(step)+' · '+step.assignment).dir='auto'
        }
        if(result.strategy!=='quick'&&result.steps.some(s=>s.corrected))
          add(remaining,'small','','',tr('Only shared corrections and replies reach the lead · ','يتلقى القائد التعديلات والردود المصرح بمشاركتها فقط · ')+participant(result.steps.at(-1)))
      }
      running=result.running
      status.dataset.running=String(running)
      const list=result.strategy==='autopilot'?[...result.steps.filter(r=>r.phase==='plan'),...result.steps.filter(r=>r.phase!=='plan')]:result.steps
      citations.hidden=!result.research
      if(changed||!running){
        citations.replaceChildren()
        if(result.research){
          const {references,gaps,contradictions,rejected}=result.research
          add(citations,'strong','','',tr('Exact source matches','اقتباسات مطابقة للمصادر'))
          add(citations,'p','','',tr('Check meaning separately. A match verifies wording only.',
            'تحقق من المعنى بشكل منفصل. المطابقة تتحقق من النص فقط.'))
          const originals=add(citations,'details','teamOriginals')
          add(originals,'summary','','',tr('Review all original sources','مراجعة جميع المصادر الأصلية'))
          result.sources.forEach((text,i)=>{
            add(originals,'blockquote','','studio-content','['+(i+1)+'] '+text).dir='auto'
          })
          for(const number of references){
            const line=add(citations,'blockquote','','studio-content','['+number+'] '+result.sources[number-1])
            line.dir='auto'
          }
          if(gaps.length)add(citations,'p','teamGaps','',tr('Missing sources · ','مصادر غائبة · ')+gaps.join(', '))
          for(const group of contradictions)add(citations,'p','','',tr('Unresolved conflict · ','تعارض دون حسم · ')+group.join(' / '))
          if(rejected)add(citations,'p','','',tr('Unsupported lines excluded · ','أسطر مستبعدة بلا سند · ')+rejected)
        }
      }
      const message=running?tr('Team working…','الفريق يعمل…'):result.answer?tr('Answer ready','الإجابة جاهزة'):
        list.length?tr('Task ended without a combined answer.','انتهت المهمة دون إجابة موحّدة.'):''
      if(status.textContent!==message)status.textContent=message
      previous.textContent=result.task||''
      if(running&&result.task)task.value=result.task
      // Preserve expanded responses and focus while polling.
      while(steps.children.length>list.length)steps.lastChild.remove()
      list.forEach((item,index)=>{
        let row=steps.children[index]
        if(!row){
          row=add(steps,'li')
          const header=add(row,'div','','z-row')
          add(header,'bdi')
          add(header,'span')
          add(row,'small').dir='auto'
          const details=add(row,'details')
          add(details,'summary','','',tr('View response','عرض الرد'))
          add(details,'div','','studio-content').dir='auto'
        }
        const [header,model,details]=row.children
        header.firstChild.textContent=item.name
        header.lastChild.textContent=Object.hasOwn(states,item.status)?states[item.status]:item.status
        const phases={evidence:tr('Evidence','الأدلة'),comparison:tr('Source comparison','مقارنة المصادر'),
          researchSummary:tr('Cited findings','النتائج الموثّقة'),plan:tr('Plan','الخطة'),draft:tr('Draft','مسودة'),
          check:tr('Review','مراجعة'),revision:tr('Revision','تنقيح'),quick:tr('Quick','سريع'),candidate:tr('Independent proposal','مقترح مستقل'),critique:tr('Critique','نقد'),reconciliation:tr('Reconciliation','توفيق')}
        const role=phases[item.phase]||(index===list.length-1?tr('Lead','القائد'):tr('Contributor','مشارك'))
        const budget=item.budget?tr(' · Reserved units ',' · الوحدات المحجوزة ')+item.budget:''
        model.textContent=role+' · '+route(item)+budget+(item.elapsedMs!=null?' · '+item.elapsedMs+' ms':'')+(item.assignment?' · '+item.assignment:'')
        details.hidden=!item.text
        // Keep native disclosure state and distinguish repeated controls in screen reader lists.
        const summary=details.firstChild
        summary.setAttribute('aria-label',[summary.textContent,index+1,role,participant(item)].join(' · '))
        if(details.lastChild.textContent!==item.text)details.lastChild.textContent=item.text||''
      })
      final.firstChild.textContent=result.strategy==='research'?tr('Cited findings','النتائج الموثّقة'):
        result.strategy==='autopilot'?tr('Draft for review','مسودة للمراجعة'):result.strategy==='quick'?tr('Answer','الإجابة'):result.strategy==='council'?tr('Council recommendation','توصية المجلس'):tr('Combined answer','الإجابة الموحّدة')
      const scoped=result.context?.length||!window.proposeTeam.taskOnly(list)
      const localBrief=result.strategy==='research'||result.strategy==='autopilot'
      if(localBrief){
        verification.replaceChildren()
        verification.hidden=true
      }
      const checked=!localBrief&&result.answer&&window.zeVerify.render(verification,scoped?'':result.task,result.answer,list.filter(s=>s.corrected).map(s=>s.assignment),tr)
      const calculation=window.zeVerify.invoiceAnswer(checked,tr)
      reviewed=calculation?{text:calculation,result}:null
      useTotal.hidden=!reviewed
      proposal.open=!!result.answer&&!checked
      proposalLabel.setAttribute('aria-label',result.answer&&list.length?
        proposalLabel.textContent+' · '+participant(list.at(-1)):proposalLabel.textContent)
      if(checked)final.firstChild.textContent=tr('Checked result','النتيجة المحسوبة')
      figures.replaceChildren()
      figures.open=false
      const comparison=!localBrief&&result.answer&&list.length>1&&window.proposeTeam.figures(result.task,list)
      figures.hidden=!comparison
      if(comparison){
        const format=values=>values.length?values.slice(0,16).join(' · ')+(values.length>16?' …':''):'—'
        const {source,rows,novel}=comparison
        add(figures,'summary','','',novel.length?
          tr('New numbers in the answer · ','أرقام جديدة في الإجابة · ')+format(novel):
          tr('Compare numbers','مقارنة الأرقام'))
        add(figures,'small','','',tr('Literal matches only. Check calculations, units and context. The first 16 distinct values per row are shown.','مطابقة حرفية فقط. تحقق من الحسابات والوحدات والسياق. تُعرض أول ١٦ قيمة مختلفة لكل صف.'))
        const line=(name,values)=>{
          const row=add(figures,'div')
          add(row,'bdi','','',name)
          add(row,'bdi','','',format(values)).dir='ltr'
        }
        line(tr('Task','المهمة'),source)
        list.forEach((step,i)=>line(steps.children[i].children[1].textContent.split(' · ')[0]+' · '+step.name,rows[i]))
      }
      updates.replaceChildren()
      if(result.answer)for(const step of list.filter(s=>s.corrected)){
        const label=delivery(step)
        add(updates,'small','','',tr('Check the answer against this change · ','راجع الإجابة وفق هذا التعديل · ')+label+' · '+step.name)
        add(updates,'div','','studio-content',step.assignment).dir='auto'
      }
      answer.textContent=result.answer||''
      save.hidden=saveName.parentElement.hidden=!!result.context?.length||list.some(s=>s.corrected&&!s.shareWithLead)||!result.steps[0]?.binding
      final.hidden=!result.answer
      status.dataset.failure=result.error||''
      if(result.error==='TIMEOUT')status.textContent=tr('The local model timed out. Check the server, then resume unfinished work.',
        'انتهت مهلة النموذج المحلي. تحقق من الخادم ثم استأنف العمل المتبقي.')
      if(result.error==='BUDGET')status.textContent=tr('The local model budget was exhausted.','نفدت ميزانية النموذج المحلي.')
      if(result.error==='MODEL_UNAVAILABLE')status.textContent=tr('Check that the selected model is available.','تحقق من توفر النموذج المحدد.')
    }
    async function request(command){
      const token=++serial
      clearTimeout(timer)
      unavailable=false
      loading=command.op!=='status'||!running
      controls()
      try{
        const result=await api.team(command)
        if(token!==serial||!panel.isConnected||!dialog.open)return
        const started=command.op==='start'
        const finished=running&&!result.running
        if(started)for(const el of historyList.querySelectorAll('input'))el.checked=false
        display(result)
        if(started||finished||command.id){
          const destination=result.answer?final:status
          requestAnimationFrame(()=>{
            if(destination.isConnected&&dialog.open)destination.scrollIntoView({block:destination===final?'start':'center'})
          })
        }
        if(running)timer=setTimeout(()=>request({op:'status'}),750)
      }catch{
        if(token!==serial)return
        unavailable=true
        delete status.dataset.running
        status.textContent=tr('Check your bot models and refresh the task status.','تحقق من نماذج المساعدين وحدّث حالة المهمة.')
      }finally{
        if(token===serial){loading=false;controls()}
      }
    }
    dialog.addEventListener('close',()=>{serial++;clearTimeout(timer)},{once:true})
    updateMembers()
    void request({op:'status'})
  }
  function showMemory(){
    const {current}=getState()
    const panel=pane(memory.textContent,'memory',tr(
      'Synthetic data only. Memories expire after 30 days by default. Add a memory to your draft to use it in chat.',
      'بيانات تجريبية فقط. تنتهي صلاحية الذكريات بعد ٣٠ يومًا افتراضيًا. أدرج الذكرى في المسودة لاستخدامها في المحادثة.'))
    const continuity=add(panel,'small','memoryContinuity')
    continuity.setAttribute('role','status')
    const repair=add(panel,'details','memoryRepair')
    add(repair,'summary','','',tr('Repair missing memories','إصلاح الذكريات المفقودة'))
    add(repair,'p','','',tr(
      'For this installation only. The file contains encrypted notes for all bots, record IDs and revision numbers. Keep it private. Deleting a note does not erase saved files. Only missing notes that match the current deletion record can return.',
      'لهذا التثبيت فقط. يحتوي الملف على ملاحظات مشفّرة لكل المساعدين ومعرّفات السجلات وأرقام الإصدارات. احتفظ به بسرية. حذف ملاحظة لا يمحو الملفات المحفوظة. لا يمكن استعادة إلا الملاحظات المفقودة المطابقة لسجل الحذف الحالي.'))
    const files=add(repair,'div','','studio-actions')
    const backup=button(files,'memoryBackup',()=>request({op:'list'},null,'saveMemoryFile'),'',tr('Save repair file','حفظ ملف الإصلاح'))
    const restore=button(files,'memoryRestore',()=>request({op:'list'},null,'openMemoryFile'),'',tr('Choose repair file','اختيار ملف الإصلاح'))
    const scope=input(panel,tr('Visible to','متاح لـ'),'select','memoryScope')
    const names={bot:tr('Only ','فقط ')+current.bot.name,shared:tr('All bots','كل المساعدين')}
    for(const value of ['bot','shared'])scope.add(new Option(names[value],value))
    const expiry=input(panel,tr('Expiration','انتهاء الصلاحية'),'select','memoryExpiry')
    expiry.add(new Option(tr('Keep current date','الاحتفاظ بالتاريخ الحالي'),'keep'))
    expiry.add(new Option(tr('Set a new duration from today','تحديد مدة جديدة من اليوم'),'change'))
    expiry.onchange=controls
    const days=input(panel,tr('Keep for days (1–365)','مدة الاحتفاظ بالأيام (١–٣٦٥)'),'input','memoryDays')
    days.type='number'
    days.min='1'
    days.max='365'
    days.value='30'
    days.oninput=controls
    const text=input(panel,tr('Memory','الذكرى'),'textarea','memoryText',4096)
    const actions=add(panel,'div','','studio-actions')
    const save=button(actions,'memorySave',()=>request(editing?
      {op:'edit',id:editing.id,scope:editing.scope,revision:editing.revision,text:text.value.trim(),
        ...(expiry.value==='change'?{days:days.valueAsNumber}:{})}:
      {op:'add',days:days.valueAsNumber,scope:scope.value,text:text.value.trim()}),'z-primary',tr('Save memory','حفظ الذكرى'))
    const reset=button(actions,'memoryReset',()=>edit(null),'',tr('Cancel edit','إلغاء التعديل'))
    const reload=button(actions,'memoryRefresh',()=>request({op:'list'}),'',tr('Refresh','تحديث'),'retry')
    const status=add(panel,'div','memoryStatus','studio-status')
    status.setAttribute('role','status')
    const search=input(panel,tr('Search memories','البحث في الذكريات'),'input','memorySearch',200)
    search.type='search'
    const clearRow=add(panel,'div','memoryClearActions','studio-actions')
    const list=add(panel,'div','memoryItems')
    let items=[],loading=false,editing=null,confirming=null,expiryTimer,incomplete=false
    let unavailable=true,suspended=false,resumePending=false
    // Refresh the visible projection after suspension or a clock jump.
    // The owner still decides expiry and checks revisions on every operation.
    function prune(){
      clearTimeout(expiryTimer)
      if(!dialog.open||!panel.isConnected)return
      const now=Date.now()
      const visible=items.filter(item=>Number.isSafeInteger(item.expires)&&item.expires>now)
      const removed=visible.length!==items.length
      items=visible
      if(editing&&!items.some(item=>item.id===editing.id&&item.revision===editing.revision)){
        editing=null
        text.value=''
        scope.value='bot'
        days.value='30'
        status.textContent=tr('This memory expired or changed.','انتهت صلاحية هذه الذكرى أو تغيرت.')
      }
      if(removed){
        confirming=null
        draw()
      }
      if(items.length){
        const delay=items.reduce((ms,item)=>Math.min(ms,item.expires-now),60000)
        expiryTimer=setTimeout(checkExpiry,delay)
      }
      return removed
    }
    function checkExpiry(){
      if(!unavailable&&prune()&&!loading)void request({op:'list'})
    }
    // A resumed panel cannot assume the prior list is still authoritative.
    // Discard its cards until a fresh owner read, including after an in-flight
    // request. Keep an unsent edit hidden until its revision is validated.
    function visibility(){
      if(!dialog.open||!panel.isConnected)return
      suspended=document.visibilityState==='hidden'
      resumePending=true
      unavailable=true
      clearTimeout(expiryTimer)
      confirming=null
      items=[]
      list.replaceChildren()
      clearRow.replaceChildren()
      clearRow.hidden=true
      continuity.textContent=''
      delete continuity.dataset.state
      controls()
      if(!suspended&&!loading)void request({op:'list'})
    }
    window.addEventListener('focus',checkExpiry)
    document.addEventListener('visibilitychange',visibility)
    dialog.addEventListener('close',()=>{
      clearTimeout(expiryTimer)
      window.removeEventListener('focus',checkExpiry)
      document.removeEventListener('visibilitychange',visibility)
    },{once:true})
    search.oninput=()=>{confirming=null;draw()}
    text.oninput=controls
    function controls(){
      const blocked=loading||unavailable
      reload.disabled=loading||suspended
      repair.hidden=unavailable||!['incomplete','separate'].includes(continuity.dataset.state)
      backup.disabled=blocked||incomplete
      restore.disabled=blocked||!incomplete
      text.parentElement.hidden=unavailable&&!!editing
      text.disabled=search.disabled=reset.disabled=blocked
      scope.disabled=blocked||!!editing
      reset.hidden=!editing
      expiry.parentElement.hidden=!editing
      expiry.disabled=blocked||!editing
      const setDays=!editing||expiry.value==='change'
      days.parentElement.hidden=!setDays
      days.disabled=blocked||!setDays
      save.disabled=blocked||!text.value.trim()||(setDays&&(!days.value||!days.validity.valid))
      for(const b of list.querySelectorAll('button'))b.disabled=loading
      for(const b of clearRow.querySelectorAll('button'))b.disabled=loading
    }
    function edit(item){
      editing=item
      expiry.value='keep'
      days.value='30'
      confirming=null
      text.value=item?.text||''
      scope.value=item?.scope||'bot'
      draw()
      text.focus()
    }
    function draw(){
      list.replaceChildren()
      if(unavailable)return
      const term=search.value.trim().toLocaleLowerCase()
      // Adapt single-note confirmation. Never clear a filtered set or
      // silently extend a preview to cover new or corrected memories.
      clearRow.replaceChildren()
      if(!incomplete&&!term&&!editing){
        for(const audience of ['bot','shared']){
          const versions=items.filter(m=>m.scope===audience).map(({id,revision})=>({id,revision}))
          if(!versions.length)continue
          const label=audience==='bot'?tr('Private to ','خاصة بـ ')+current.bot.name:tr('Shared with all bots','مشتركة مع كل المساعدين')
          if(confirming===audience){
            clearRow.replaceChildren()
            add(clearRow,'strong','','',label+' · '+tr('Delete saved memories? ','حذف الذكريات المحفوظة؟ ')+versions.length)
            add(clearRow,'small','','',tr('Copies in conversations and drafts will remain.','ستبقى النسخ في المحادثات والمسودات.'))
            button(clearRow,'memoryClearCancel',()=>{confirming=null;draw();panel.querySelector('#memoryClear-'+audience)?.focus()},'',tr('Cancel','إلغاء'))
            button(clearRow,'memoryClearConfirm',()=>request({op:'clear',scope:audience,versions}),
              'z-danger',tr('Confirm deletion','تأكيد الحذف'))
            break
          }
          button(clearRow,'memoryClear-'+audience,()=>{
            confirming=audience
            draw()
            panel.querySelector('#memoryClearCancel').focus()
          },'z-danger',tr('Delete all · ','حذف الكل · ')+label+' ('+versions.length+')')
        }
      }
      clearRow.hidden=!clearRow.childElementCount
      for(const item of items){
        if(!item.text.toLocaleLowerCase().includes(term))continue
        const card=add(list,'article')
        const meta=add(card,'small')
        add(meta,'bdi','','',names[item.scope])
        meta.append(tr(' · Manual entry',' · إدخال يدوي'))
        if(Number.isSafeInteger(item.expires)){
          const date=new Date(item.expires)
          meta.append(tr(' · Expires ',' · تنتهي في '))
          add(meta,'time','','',date.toLocaleString(document.documentElement.lang,{dateStyle:'medium',timeStyle:'short'})).dateTime=date.toISOString()
        }
        meta.append(tr(' · Revision ',' · الإصدار ')+item.revision)
        add(card,'div','','studio-content',item.text).dir='auto'
        const row=add(card,'div','','studio-actions')
        if(confirming===item.id){
          button(row,'memoryConfirm',()=>request({op:'delete',scope:item.scope,id:item.id,revision:item.revision}),
            'z-danger',tr('Confirm deletion','تأكيد الحذف'))
          button(row,'',()=>{confirming=null;draw()},'',tr('Cancel','إلغاء'))
        }else{
          button(row,'',()=>request({op:'list'},item),'memory-insert',tr('Add to draft','إضافة للمسودة'))
          button(row,'',()=>edit(item),'memory-edit',tr('Edit','تعديل'),'edit')
          button(row,'',()=>{confirming=item.id;draw();panel.querySelector('#memoryConfirm').focus()},
            'memory-delete z-danger',tr('Delete','حذف'),'trash')
        }
      }
      if(!list.childElementCount)add(list,'small','','',incomplete?
        tr('No available memories in this view.','لا توجد ذكريات متاحة في هذا العرض.'):
        term?tr('No matches','لا توجد نتائج'):tr('No saved memories yet.','لا توجد ذكريات محفوظة بعد.'))
      controls()
    }
    async function request(command,insert,file){
      if(loading||suspended||!dialog.open||getState()?.current.id!==current.id)return
      if(unavailable&&(command.op!=='list'||insert))return
      if(file&&(unavailable||repair.hidden||(file==='saveMemoryFile'?backup.disabled:restore.disabled)))return
      resumePending=false
      loading=true
      controls()
      status.textContent=tr('Checking memories…','جارٍ التحقق من الذكريات…')
      try{
        let notice
        if(file){
          try{
            const result=await api.memoryFile(file)
            notice=result.cancelled?tr('Cancelled.','أُلغي الطلب.'):
              result.saved?tr('Repair file saved.','حُفظ ملف الإصلاح.'):
              result.restored?tr('Restored notes · ','الملاحظات المستعادة · ')+result.restored:
              tr('No missing notes matched this file.','لم تتطابق أي ملاحظات مفقودة مع هذا الملف.')
          }catch{
            notice=tr('Could not confirm the file operation. Check the current notes. Save to a new file or choose a matching repair file.',
              'تعذّر تأكيد العملية. تحقق من الملاحظات الحالية. احفظ في ملف جديد أو اختر ملف إصلاح مطابقًا.')
          }
          if(!dialog.open||!panel.isConnected||getState()?.current.id!==current.id||suspended||resumePending)return
        }
        const result=await api.memory(command)
        if(!dialog.open||!panel.isConnected||getState()?.current.id!==current.id)return
        if(resumePending){
          if(command.op==='add'||command.op==='edit'){
            text.value=''
            editing=null
            days.value='30'
            scope.value='bot'
          }
          return
        }
        unavailable=false
        incomplete=result.incomplete===true
        items=result.items
        prune()
        continuity.dataset.state=incomplete?'incomplete':result.continuity
        continuity.textContent=incomplete?
          tr('Memory recovery is incomplete. Some saved data is unavailable. Keep the latest copy and the deletion record. Delete all is disabled.',
            'استعادة الذاكرة غير مكتملة. بعض البيانات المحفوظة غير متاحة. احتفظ بأحدث نسخة وسجل الحذف. خيار حذف الكل معطّل.'):
          result.continuity==='separate'?
          tr('Checked against a separate record on this computer.','تمت المطابقة مع سجل منفصل على هذا الجهاز.'):
          tr('Earlier profile · No separate recovery check.','ملف سابق · لا يوجد تحقق منفصل للاستعادة.')
        if(insert){
          // Refresh sibling cards even when the composer is full.
          draw()
          // Recheck scope, revision and content after edits, expiry or deletion.
          if(!items.some(m=>m.id===insert.id&&m.scope===insert.scope&&m.revision===insert.revision&&m.text===insert.text)){
            throw Error('Changed')
          }
          const block=(prompt.value?'\n\n':'')+insert.text
          if(prompt.disabled||prompt.value.length+block.length>prompt.maxLength){
            status.textContent=tr('Wait for chat to finish or shorten your draft.','انتظر انتهاء الرد أو اختصر المسودة.')
            return
          }
          prompt.value+=block
          prompt.dispatchEvent(new Event('input',{bubbles:true}))
          dialog.close()
          if(chat.querySelector('#chatMain').inert)chat.querySelector('#chatHide').click()
          prompt.focus()
          return
        }
        confirming=null
        if(command.op==='list')draw()
        else{
          if(command.op!=='clear'&&(command.op!=='delete'||command.id===editing?.id)){
            editing=null
            days.value='30'
            text.value=''
            scope.value='bot'
          }
          search.value=''
          draw()
        }
        status.textContent=notice?notice:command.op==='clear'?tr('Memories deleted · ','تم حذف الذكريات · ')+command.versions.length:
          command.op==='list'?'':command.op==='delete'?tr('Memory deleted.','حُذفت الذكرى.'):tr('Memory saved.','حُفظت الذكرى.')
      }catch{
        unavailable=true
        items=[]
        confirming=null
        if(editing){text.value='';editing=null;scope.value='bot'}
        list.replaceChildren()
        clearRow.replaceChildren()
        clearRow.hidden=true
        continuity.textContent=''
        delete continuity.dataset.state
        status.textContent=command.op==='list'&&!insert?
          tr('Saved memories could not be verified. Keep the current profile and deletion record. Refresh to retry. If this followed a restore, use the latest matching profile.',
            'تعذّر التحقق من الذكريات المحفوظة. احتفظ بالملف الحالي وسجل الحذف. اضغط تحديث لإعادة المحاولة. إذا حدث ذلك بعد الاستعادة، فاستخدم أحدث ملف مطابق.'):
          tr('Could not confirm this memory. Refresh and check the current version.','تعذّر تأكيد الذكرى. حدّث القائمة وتحقّق من الإصدار الحالي.')
      }finally{
        loading=false
        controls()
        if(resumePending&&!suspended&&dialog.open&&panel.isConnected)void request({op:'list'})
      }
    }
    void request({op:'list'})
  }
  refresh()
  return {refresh}
}
