// Reuse chat.js dialog, field and OpenWorker composer adaptations. See
// labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt. New owner projections
// keep task output separate from chats and insert memory only on request.
window.installStudio=function({chat,sidebar,dialog,modal,button,add,field,tr,api,getState}){
  const prompt=chat.querySelector('#chatPrompt')
  const links=add(sidebar,'div','studioLinks')
  sidebar.querySelector('#chatConnections').before(links)
  const teams=button(links,'chatTeams',showTeams)
  const memory=button(links,'chatMemory',showMemory)
  const devices=button(links,'chatDevices',showDevices)
  for(const b of [teams,memory,devices])b.setAttribute('aria-haspopup','dialog')
  function refresh(){
    teams.textContent=tr('Teams','الفرق')
    memory.textContent=tr('Memory','الذاكرة')
    devices.textContent=tr('Device simulator','محاكي الأجهزة')
    devices.disabled=teams.disabled=memory.disabled=!getState()?.current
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
    add(panel,'small','','',tr('New devices have no permissions. Allow enables a test until removed. Test runs it once.','لا أذونات عند التسجيل. يسمح الإذن بالاختبار حتى إزالته. زر الاختبار ينفذه مرة واحدة.'))
    const name=input(panel,tr('Device name','اسم الجهاز'),'input','deviceName',40)
    const pair=button(panel,'devicePair',()=>request({op:'register',name:name.value.trim()}),'z-primary',tr('Register simulated device','تسجيل جهاز محاكاة'))
    const status=add(panel,'div','deviceStatus','studio-status')
    status.setAttribute('role','status')
    const list=add(panel,'div','deviceList')
    const refresh=button(panel,'deviceReload',()=>request({op:'list'}),'',tr('Reload devices','إعادة تحميل الأجهزة'))
    const labels={status:tr('Read status','قراءة الحالة'),bell:tr('Increment test counter','زيادة عداد الاختبار'),preview:tr('Preview sample invoice','معاينة فاتورة تجريبية')}
    let revision,busy=false
    function draw(items){
      list.replaceChildren()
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
          toggle.setAttribute('aria-pressed',String(granted))
          toggle.setAttribute('aria-label',[identity,label,tr('Permission','إذن')].join(' · '))
          const test=button(row,'',()=>request({op:'probe',id:item.id,scope}),
            'device-test-'+scope,tr('Test','اختبار'))
          test.disabled=!granted
          test.setAttribute('aria-label',[identity,label,test.textContent].join(' · '))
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
        draw(result.items)
        const receipt=result.receipt
        status.textContent=receipt?[tr('Signed simulation passed','نجحت المحاكاة الموقعة'),'#'+receipt.id,receipt.fingerprint,labels[receipt.scope],receipt.display??(receipt.scope==='bell'?receipt.bells:tr('Available','متاح'))].join(' · '):
          command.op==='consent'?'#'+command.id+' · '+labels[command.scope]+' · '+(command.allow?tr('Allowed','مسموح'):tr('Off','معطّل')):
          result.items.length?tr('Registered devices · ','الأجهزة المسجلة · ')+result.items.length:tr('No simulated devices','لا توجد أجهزة محاكاة')
        pair.disabled=result.items.length>=12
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
      }finally{panel.inert=false;busy=false}
    }
    void request({op:'list'})
  }
  function showTeams(){
    const panel=pane(teams.textContent,'team',tr(
      'Synthetic data only. Selected bots receive the task. The lead combines their replies.',
      'بيانات تجريبية فقط. يتلقى المساعدون المحددون المهمة ويجمع القائد ردودهم.'))
    const bots=getState().bots.filter(b=>!b.disconnected&&!b.disabled&&b.enabled!==false)
    const displayName=bot=>bots.some(other=>other!==bot&&other.name===bot.name)?
      bot.name+' ('+(bots.indexOf(bot)+1)+')':bot.name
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
      check.onchange=updateMembers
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
    const task=input(panel,tr('Task','المهمة'),'textarea','teamTask',8192)
    task.oninput=controls
    const hint=add(panel,'small','teamHint')
    const actions=add(panel,'div','','studio-actions')
    const start=button(actions,'teamStart',()=>request({op:'start',ids:selected().map(b=>b.id),
      lead:lead.value,task:task.value.trim(),mode:mode.value}),'z-primary',tr('Start task','بدء المهمة'))
    const stop=button(actions,'teamStop',()=>request({op:'stop'}),'z-danger',tr('Stop team','إيقاف الفريق'),'stop')
    const reload=button(actions,'teamRefresh',()=>request({op:'status'}),'',tr('Refresh','تحديث'),'retry')
    const status=add(panel,'div','teamStatus','studio-status')
    status.setAttribute('role','status')
    const previous=add(panel,'div','teamAssignment','studio-content')
    previous.dir='auto'
    const reuse=button(panel,'teamReuse',()=>{task.value=previous.textContent;controls();task.focus()},
      '',tr('Reuse task text','استخدام نص المهمة مجددًا'),'retry')
    const steps=add(panel,'ol','teamSteps')
    const final=add(panel,'div','teamFinal')
    add(final,'h3','','',tr('Combined answer','الإجابة الموحّدة'))
    const answer=add(final,'div','teamAnswer','studio-content')
    answer.dir='auto'
    final.hidden=true
    const states={
      pending:tr('Pending','قيد الانتظار'),queued:tr('Queued','في قائمة الانتظار'),
      running:tr('Working','قيد التنفيذ'),done:tr('Done','اكتملت'),
      completed:tr('Completed','اكتملت'),cancelled:tr('Cancelled','أُلغيت'),
      interrupted:tr('Interrupted','انقطعت'),stopped:tr('Stopped','توقفت'),failed:tr('Failed','تعذّرت'),skipped:tr('Skipped','تم تخطيها')
    }
    let running=false,loading=true,unavailable=false,serial=0,timer
    function selected(){return checks.filter(c=>c.check.checked).map(c=>c.bot)}
    function updateMembers(){
      const before=lead.value
      lead.replaceChildren(new Option(tr('Choose a lead','اختر قائدًا'),''))
      for(const b of bots.filter(bot=>bot.model))lead.add(new Option(displayName(b)+' · '+route(b),b.id))
      if(bots.some(b=>b.id===before))lead.value=before
      controls()
    }
    function controls(){
      const locked=loading||running
      for(const b of recent.querySelectorAll('button'))b.disabled=locked
      reuse.hidden=locked||!previous.textContent||!!task.value
      for(const {check,bot} of checks)check.disabled=locked||!bot.model||(!check.checked&&selected().length>=4)
      mode.disabled=task.disabled=locked
      lead.disabled=locked||lead.options.length<2
      const ready=selected().length>=1&&selected().length<=4
      hint.textContent=checks.filter(c=>c.bot.model).length<1?
        tr('Set up a bot with a model in the sidebar.','حدّد نموذجًا لأحد المساعدين من القائمة الجانبية.'):
        ready?'':tr('Choose one to four contributors.','اختر من مساعد واحد إلى أربعة مساعدين.')
      start.disabled=locked||unavailable||!ready||!lead.value||!task.value.trim()
      start.hidden=running
      stop.hidden=!running
      stop.disabled=loading
      reload.hidden=!unavailable
    }
    function display(result){
      running=result.running
      status.dataset.running=String(running)
      const list=result.steps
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
        const role=index===list.length-1?tr('Lead','القائد'):tr('Contributor','مشارك')
        const budget=item.budget?tr(' · Reserved units ',' · الوحدات المحجوزة ')+item.budget:''
        model.textContent=role+' · '+route(item)+budget
        details.hidden=!item.text
        if(details.lastChild.textContent!==item.text)details.lastChild.textContent=item.text||''
      })
      answer.textContent=result.answer||''
      final.hidden=!result.answer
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
        display(result)
        if(started||finished||command.id){
          const destination=result.answer?final:status
          requestAnimationFrame(()=>{
            if(destination.isConnected&&dialog.open)destination.scrollIntoView({block:'center'})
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
    const scope=input(panel,tr('Visible to','متاح لـ'),'select','memoryScope')
    const names={bot:tr('Only ','فقط ')+current.bot.name,shared:tr('All bots','كل المساعدين')}
    for(const value of ['bot','shared'])scope.add(new Option(names[value],value))
    const days=input(panel,tr('Keep for days (1–365)','مدة الاحتفاظ بالأيام (١–٣٦٥)'),'input','memoryDays')
    days.type='number'
    days.min='1'
    days.max='365'
    days.value='30'
    days.oninput=controls
    const text=input(panel,tr('Memory','الذكرى'),'textarea','memoryText',4096)
    const actions=add(panel,'div','','studio-actions')
    const save=button(actions,'memorySave',()=>request(editing?
      {op:'edit',id:editing.id,scope:editing.scope,revision:editing.revision,text:text.value.trim()}:
      {op:'add',days:days.valueAsNumber,scope:scope.value,text:text.value.trim()}),'z-primary',tr('Save memory','حفظ الذكرى'))
    const reset=button(actions,'memoryReset',()=>edit(null),'',tr('Cancel edit','إلغاء التعديل'))
    const reload=button(actions,'memoryRefresh',()=>request({op:'list'}),'',tr('Refresh','تحديث'),'retry')
    const status=add(panel,'div','memoryStatus','studio-status')
    status.setAttribute('role','status')
    const search=input(panel,tr('Search memories','البحث في الذكريات'),'input','memorySearch',200)
    search.type='search'
    const list=add(panel,'div','memoryItems')
    let items=[],loading=false,editing=null,confirming=null
    search.oninput=()=>{confirming=null;draw()}
    text.oninput=controls
    function controls(){
      text.disabled=reload.disabled=reset.disabled=loading
      scope.disabled=loading||!!editing
      reset.hidden=!editing
      days.parentElement.hidden=!!editing
      days.disabled=loading
      save.disabled=loading||!text.value.trim()||(!editing&&(!days.value||!days.validity.valid))
      for(const b of list.querySelectorAll('button'))b.disabled=loading
    }
    function edit(item){
      editing=item
      confirming=null
      text.value=item?.text||''
      scope.value=item?.scope||'bot'
      draw()
      text.focus()
    }
    function draw(){
      list.replaceChildren()
      const term=search.value.trim().toLocaleLowerCase()
      for(const item of items){
        if(!item.text.toLocaleLowerCase().includes(term))continue
        const card=add(list,'article')
        const meta=add(card,'small')
        add(meta,'bdi','','',names[item.scope])
        meta.append(tr(' · Manual entry',' · إدخال يدوي'))
        if(Number.isSafeInteger(item.expires))meta.append(tr(' · Expires ',' · تنتهي في ')+new Date(item.expires).toLocaleDateString(document.documentElement.lang))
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
      if(!list.childElementCount)add(list,'small','','',term?tr('No matches','لا توجد نتائج'):tr('No saved memories yet.','لا توجد ذكريات محفوظة بعد.'))
      controls()
    }
    async function request(command,insert){
      if(loading||!dialog.open||getState()?.current.id!==current.id)return
      loading=true
      controls()
      status.textContent=tr('Checking memories…','جارٍ التحقق من الذكريات…')
      try{
        const result=await api.memory(command)
        if(!dialog.open||!panel.isConnected||getState()?.current.id!==current.id)return
        items=result.items
        if(insert){
          // Recheck scope, revision and content after edits, expiry or deletion.
          if(!items.some(m=>m.id===insert.id&&m.scope===insert.scope&&m.revision===insert.revision&&m.text===insert.text)){
            draw()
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
          if(command.op!=='delete'||command.id===editing?.id){
            editing=null
            text.value=''
            scope.value='bot'
          }
          search.value=''
          draw()
        }
        status.textContent=command.op==='list'?'':command.op==='delete'?tr('Memory deleted.','حُذفت الذكرى.'):tr('Memory saved.','حُفظت الذكرى.')
      }catch{
        status.textContent=tr('Could not confirm this memory. Refresh and check the current version.','تعذّر تأكيد الذكرى. حدّث القائمة وتحقّق من الإصدار الحالي.')
      }finally{loading=false;controls()}
    }
    void request({op:'list'})
  }
  refresh()
  return {refresh}
}
