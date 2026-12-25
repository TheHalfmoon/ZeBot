// OpenWorker O01 via labs/owner-spike/ui/view.tsx. Adapted controlled draft,
// IME-safe composer and Enter handling. MIT, Copyright (c) 2024 Andrew Ng.
// See labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt. The preload owns
// persistence and local inference. Model output never becomes HTML or URLs.
;(()=>{
  const api=window.ze
  if(!api||api.reportSmoke)return
  const $=id=>document.getElementById(id)
  const node=(tag,cls='',text='')=>{
    const el=document.createElement(tag)
    if(cls)el.className=cls
    if(text)el.textContent=text
    return el
  }
  const add=(parent,tag,id='',cls='',text='')=>{
    const el=node(tag,cls,text)
    if(id)el.id=id
    parent.append(el)
    return el
  }
  const paths={
    mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M8 22h8',
    link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    clip:'M21 10 10.5 20.5a6 6 0 0 1-8.4-8.4L13 1.6a4 4 0 0 1 5.6 5.6L8.2 17.6a2 2 0 0 1-2.8-2.8L15 5.2',
    plus:'M12 5v14M5 12h14',edit:'M4 20l4-1L20 7l-3-3L5 16zM14 7l3 3',
    report:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4',
    copy:'M9 9h11v12H9zM15 6V3H4v12h2',
    pin:'M7 3h10l-1 8 3 4H5l3-4zM12 15v6',
    menu:'M3 5h18v14H3zM9 5v14',send:'M12 20V4m-7 7 7-7 7 7',
    stop:'M6 6h12v12H6z',moon:'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z',
    sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
    archive:'M3 4h18v5H3zM5 9v11h14V9m-9 4h4',down:'M6 9l6 6 6-6',
    retry:'M4 10a8 8 0 1 1 1 7M4 4v6h6',close:'M6 6l12 12M18 6 6 18',
    settings:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
    back:'M20 12H4m7-7-7 7 7 7',more:'M4 12h1m6 0h1m6 0h1',
    chat:'M4 4h16v13H9l-5 4z',trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    actions:'M4 6h16M4 12h10M4 18h7M18 12v8M14 16h8',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6'
  }
  function icon(key){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 24 24')
    svg.setAttribute('aria-hidden','true')
    const path=document.createElementNS(svg.namespaceURI,'path')
    path.setAttribute('d',paths[key])
    svg.append(path)
    return svg
  }
  const root=document.documentElement
  const tr=(en,ar)=>root.lang==='ar'?ar:en
  const brandName=api.brand==='XBot'?'XBot':'ZeBot'
  const brand=document.querySelector('header strong')
  if(brandName==='XBot'){
    document.title='XBot'
    const textNode=[...brand.childNodes].find(n=>n.nodeType===Node.TEXT_NODE)
    if(textNode)textNode.textContent='XBot'
  }
  const reports=node('div')
  reports.id='reports'
  reports.hidden=true
  reports.append(...document.body.children)
  document.body.append(reports)
  const chat=add(document.body,'div','chat')
  function label(button,name,key,compact=false){
    button.title=button.ariaLabel=name
    button.replaceChildren()
    if(key)button.append(icon(key))
    if(!compact)add(button,'span','','',name)
  }
  function button(parent,id,action,cls='',name='',key,compact=false){
    const b=add(parent,'button',id,cls)
    b.type='button'
    b.onclick=action
    label(b,name,key,compact)
    return b
  }
  const narrow=matchMedia('(max-width:760px)')
  const sidebar=add(chat,'aside','chatSide')
  const sideTop=add(sidebar,'div','','z-row')
  sideTop.append(brand.cloneNode(true))
  const actions=button(sideTop,'chatActions',openActions,'z-icon')
  actions.setAttribute('aria-keyshortcuts','Control+Shift+P Meta+Shift+P')
  actions.setAttribute('aria-haspopup','dialog')
  const hide=button(sideTop,'chatHide',()=>toggleSide(false),'z-icon')
  const start=button(sidebar,'chatNew',()=>act({op:'new',botId:state.current.botId}),'z-primary')
  const botsHead=add(sidebar,'div','','z-row')
  const botsLabel=add(botsHead,'h2')
  const botNew=button(botsHead,'chatBotNew',()=>setup('new'),'z-icon')
  const bots=add(sidebar,'div','chatBots')
  const threadHead=add(sidebar,'div','','z-row')
  const threadLabel=add(threadHead,'h2')
  const archive=button(threadHead,'chatArchiveView',()=>{archived=!archived;historyList()},'z-icon')
  const find=add(sidebar,'div','','z-search')
  find.append(icon('search'))
  const search=add(find,'input','chatSearch')
  search.type='search'
  search.dir='auto'
  let matching=new Set(),searchTimer,searchEpoch=0
  search.maxLength=256
  search.oninput=()=>{
    const query=search.value.trim(),epoch=++searchEpoch
    clearTimeout(searchTimer)
    matching=new Set()
    historyList()
    if(query)searchTimer=setTimeout(async()=>{
      try{
        const ids=await api.run({op:'search',query})
        if(epoch!==searchEpoch||search.value.trim()!==query)return
        matching=new Set(ids)
        historyList()
      }catch(e){if(epoch===searchEpoch)error(e)}
    },180)
  }
  const threads=add(sidebar,'div','chatThreads')
  const followUps=button(sidebar,'chatFollowUps',followUpMenu)
  followUps.setAttribute('aria-haspopup','dialog')
  const connections=button(sidebar,'chatConnections',connectionMenu)
  connections.setAttribute('aria-haspopup','dialog')
  const reportsButton=button(sidebar,'chatReports',()=>{
    chat.hidden=true
    reports.hidden=false
    back.focus()
  })
  const back=button(reports.querySelector('nav'),'backToChat',()=>{
    reports.hidden=true
    chat.hidden=false
    render()
    prompt.focus()
  })
  reports.querySelector('nav').prepend(back)
  const main=add(chat,'div','chatMain')
  main.setAttribute('role','main')
  const bar=add(main,'div','chatBar')
  const menu=button(bar,'chatMenu',()=>toggleSide(sidebar.hidden),'z-icon')
  const title=add(bar,'bdi','chatTitle')
  const more=button(bar,'chatMore',threadOptions,'z-icon')
  const stopAllTop=button(bar,'chatStopAll',async()=>{
    stopAllTop.disabled=true
    status.textContent=tr('Stopping all active operations…','جارٍ إيقاف جميع العمليات…')
    try{
      const receipt=await api.run({op:'stopAll',reason:'user_stop_all_header'})
      status.textContent=window.xbotV4Surface?.formatStopReceipt?window.xbotV4Surface.formatStopReceipt(receipt,tr):`Stop fence #${receipt.stopGeneration}`
    }catch(e){error(e)}
    finally{stopAllTop.disabled=false}
  },'z-danger')
  const aboutBtn=button(bar,'chatAbout',()=>{
    modal(tr(`About ${brandName}`,`حول ${brandName}`),'aboutClose')
    const box=add(dialog,'div','aboutPanel','studio-panel')
    const h=add(box,'h3')
    add(h,'bdi','','',brandName)
    add(box,'p','','',tr(
      `${brandName} Development Desktop · Local-first multi-agent workspace with isolated XBrowser, deterministic verification, and preserved ZeBot compatibility.`,
      `تطبيق ${brandName} المحلي · مساحة عمل متعددة الوكلاء مع متصفح معزول وتحقق حتمي وتوافق كامل مع ZeBot.`))
    add(box,'small','','',tr(
      'Data compatibility: Imports both ZeBot.chat.v1 and XBot.chat.v1 archives. Existing ZeBot installations and profiles stay untouched.',
      'توافق البيانات: يدعم استيراد ملفات ZeBot.chat.v1 و XBot.chat.v1 دون تعديل بيانات ZeBot السابقة.'))
    add(box,'small','','',tr(
      'Notices & Provenance: Internal development preview under AUTH-1. Incorporates MIT/Apache-2.0/BSD-licensed components (Electron, Chromium, Node.js, OpenWorker, PocketPal, Zain Build, Golam/Orcel/Arcan/Gomri/Wispral/Nod patterns). External redistribution requires third-party license audit.',
      'الإشعارات والملكية: معاينة تطويرية داخلية بموجب AUTH-1. تتضمن مكونات مفتوحة المصدر وتتطلب مراجعة التراخيص قبل أي إعادة توزيع خارجية.'))
  },'z-icon')
  const themeButton=button(bar,'chatTheme',()=>{$('theme').click();themeLabel()},'z-icon')
  const locale=button(bar,'chatLocale',()=>{$('locale').click();render()})
  const scroll=add(main,'div','chatScroll')
  const welcome=add(scroll,'div','chatWelcome')
  const messages=add(scroll,'div','chatMessages')
  messages.setAttribute('role','log')
  messages.setAttribute('aria-live','off')
  const bottom=add(main,'div','chatBottom')
  const jump=button(bottom,'chatJump',()=>end(),'z-icon')
  jump.hidden=true
  const problem=add(bottom,'div','chatError')
  problem.setAttribute('role','alert')
  const composer=add(bottom,'div','chatComposer')
  const prompt=add(composer,'textarea','chatPrompt')
  prompt.dir='auto'
  prompt.rows=2
  const tools=add(composer,'div','','z-row')
  const attach=button(tools,'chatAttach',attachmentMenu,'z-icon z-mutate')
  const microphone=button(tools,'chatVoice',voiceMenu,'z-icon z-mutate')
  const model=button(tools,'chatModel',()=>setup('configure'))
  const status=add(tools,'small','chatStatus')
  status.setAttribute('role','status')
  const send=button(tools,'chatSend',submit,'z-primary z-icon')
  const stop=button(tools,'chatStop',()=>act({op:'stop'}),'z-primary z-icon')
  const note=add(bottom,'small','chatNote')
  const dialog=add(chat,'dialog','chatDialog')
  dialog.setAttribute('aria-labelledby','chatDialogTitle')
  let studio,documents,state,archived=false,busy=false,dirty=false,timer,partial='',stream,saving=Promise.resolve()
  function toggleSide(open){
    sidebar.hidden=!open
    chat.classList.toggle('z-open',open)
    menu.setAttribute('aria-expanded',String(open))
    if(narrow.matches)main.inert=open
    if(!open)menu.focus()
    else hide.focus()
  }
  narrow.onchange=()=>{main.inert=false;toggleSide(!narrow.matches)}
  sidebar.hidden=narrow.matches
  function themeLabel(){
    const dark=root.classList.contains('dark')
    label(themeButton,dark?tr('Light theme','المظهر الفاتح'):tr('Dark theme','المظهر الداكن'),dark?'sun':'moon',true)
  }
  function render(){
    studio?.refresh()
    documents?.refresh()
    label(actions,tr('Quick actions','إجراءات سريعة'),'actions',true)
    label(hide,tr('Hide sidebar','إخفاء القائمة'),'menu',true)
    label(menu,tr('Toggle sidebar','عرض القائمة أو إخفاؤها'),'menu',true)
    menu.setAttribute('aria-expanded',String(!sidebar.hidden))
    label(start,tr('New chat','محادثة جديدة'),'plus')
    label(botNew,tr('Create bot','إنشاء مساعد'),'plus',true)
    label(followUps,tr('Follow-ups','المتابعات'),'report')
    label(connections,tr('Connections','الاتصالات'),'link')
    label(reportsButton,tr('Invoice reports','تقارير الفواتير'),'report')
    label(back,tr('Chat','المحادثة'),'back')
    label(locale,tr('العربية','English'))
    label(stopAllTop,tr('Stop all','إيقاف الكل'))
    label(aboutBtn,tr(`About ${brandName}`,`حول ${brandName}`),'report',true)
    themeLabel()
    label(more,tr('Chat options','خيارات المحادثة'),'more',true)
    label(jump,tr('Latest message','آخر رسالة'),'down',true)
    label(stop,tr('Stop response','إيقاف الرد'),'stop',true)
    label(send,tr('Send message','إرسال الرسالة'),'send',true)
    note.textContent=tr('Test data only · Shift + Enter for a new line','بيانات تجريبية فقط · Shift + Enter لسطر جديد')
    botsLabel.textContent=tr('Bots','المساعدون')
    search.placeholder=search.ariaLabel=tr('Search messages','ابحث في الرسائل')
    if(!state){controls();return}
    const {current}=state,bot=current.bot
    title.textContent=current.title||tr('New chat','محادثة جديدة')
    prompt.placeholder=prompt.ariaLabel=tr('Message ','راسل ')+bot.name
    if(state.current.disabled)note.textContent=tr('Assistant paused. Resume in Edit assistant.','المساعد متوقف. استأنفه من تعديل المساعد.')
    else if(state.current.disconnected)note.textContent=tr('Model disconnected. Open model settings to reconnect.','النموذج غير متصل. افتح إعدادات النموذج لإعادة الاتصال.')
    label(microphone,tr('Voice input','إدخال صوتي'),'mic',true)
    label(attach,tr('Add invoice data','إضافة بيانات فاتورة'),'clip',true)
    label(model,bot.model||tr('Choose model','اختيار نموذج'),'settings')
    if(bot.model)model.title=model.ariaLabel=providers[bot.provider]+' · '+bot.model
    bots.replaceChildren()
    for(const b of state.bots){
      const row=add(bots,'div','','z-row')
      const select=button(row,'',()=>act({op:'new',botId:b.id}),'z-item',b.name)
      select.prepend(node('bdi','z-avatar',Array.from(b.name)[0]))
      if(b.disabled)select.append(tr(' · Paused',' · متوقف'))
      select.title=tr('Start a chat with ','بدء محادثة مع ')+b.name
      if(b.model)select.title+=' · '+providers[b.provider]+' · '+b.model
      select.ariaLabel=select.title+(b.disabled?tr(' · Paused',' · متوقف'):'')
      select.setAttribute('aria-current',String(current.botId===b.id))
      if(b.id!=='ze')button(row,'',()=>setup('edit',b),'z-icon',tr('Edit ','تعديل ')+b.name,'edit',true)
    }
    historyList()
    welcome.hidden=!!state.messages.length||state.running
    welcome.replaceChildren()
    if(!welcome.hidden){
      const logo=brand.querySelector('svg').cloneNode(true)
      welcome.append(logo)
      add(welcome,'h1','','',tr('How can I help?','كيف يمكنني مساعدتك؟'))
      if(!bot.model){
        add(welcome,'p','','',tr('Choose a local model to start chatting with ','اختر نموذجًا محليًا لبدء المحادثة مع ')+bot.name+'.')
        button(welcome,'chatSetup',()=>setup('configure'),'z-primary',tr('Connect a model','ربط نموذج'),'settings')
      }else{
        const choices=add(welcome,'div','','z-choices')
        for(const [name,text] of [
          [tr('Brainstorm','أفكار جديدة'),tr('Suggest three creative ways to learn a new language.','اقترح ثلاث طرق مبتكرة لتعلّم لغة جديدة.')],
          [tr('Explain','شرح مبسّط'),tr('Explain why the sky is blue using a simple analogy.','اشرح لي لماذا تبدو السماء زرقاء باستخدام تشبيه بسيط.')],
          [tr('Write code','كتابة كود'),tr('Show me a Python function that sorts dates with a short explanation.','اكتب دالة بلغة بايثون لترتيب التواريخ مع شرح قصير.')]
        ])button(choices,'',()=>{prompt.setRangeText(text,prompt.selectionStart,prompt.selectionEnd,'end');changed();prompt.focus()},'',name)
      }
    }
    transcript()
    controls()
  }
  function historyList(){
    if(!state)return
    threadLabel.textContent=archived?tr('Archived','المؤرشفة'):tr('Chats','المحادثات')
    label(archive,archived?tr('Show chats','عرض المحادثات'):tr('Show archive','عرض الأرشيف'),archived?'chat':'archive',true)
    const query=search.value.trim().toLocaleLowerCase()
    threads.replaceChildren()
    for(const t of state.threads.filter(t=>!!t.archived===archived&&(t.title.toLocaleLowerCase().includes(query)||matching.has(t.id)))
      .sort((a,b)=>Number(b.pinned)-Number(a.pinned))){
      const el=button(threads,'',()=>act({op:'select',id:t.id}),'z-item',t.title||tr('New chat','محادثة جديدة'),t.pinned?'pin':'chat')
      el.lastChild.dir='auto'
      el.setAttribute('aria-current',String(t.id===state.current.id))
      el.disabled=busy||state.running
    }
    if(!threads.childElementCount)add(threads,'small','','',query?tr('No matching chats','لا توجد نتائج'):tr('No chats here yet','لا توجد محادثات هنا بعد'))
  }
  function modal(name,closeId=''){
    dialog.replaceChildren()
    const head=add(dialog,'div','','z-row')
    add(head,'h2','chatDialogTitle','',name)
    button(head,closeId,()=>dialog.close(),'z-icon',tr('Close','إغلاق'),'close',true)
    dialog.showModal()
  }
  // Adapt report.js filterCommands and its keyboard navigation. Keep the
  // list local and fixed. No model output, history or action payloads.
  function actionList(){
    return [
      [search,'Search messages','ابحث في الرسائل','Ctrl K'],
      [start,'New chat','محادثة جديدة','Ctrl N'],
      [botNew,'Create bot','إنشاء مساعد'],
      [model,'Choose model and provider','اختيار النموذج والمزوّد'],
      [$('chatTeams'),'Teams','الفرق'],
      [$('chatMemory'),'Memory','الذاكرة'],
      [connections,'Connections','الاتصالات','MCP'],
      [$('chatDevices'),'Device simulator','محاكي الأجهزة'],
      [$('chatXBotV4'),'XBot V4 Workspace & XBrowser','مساحة عمل إكس بوت والمتصفح','browser council research autopilot wallet'],
      [$('chatStopAll'),'Stop all active operations','إيقاف جميع العمليات النشطة','emergency stop'],
      [$('chatDocuments'),state.review?.pending?'Resume document review':'Add text documents',
        state.review?.pending?'متابعة مراجعة المستندات':'إضافة مستندات نصية'],
      [$('chatFollowUps'),'Follow-ups','المتابعات','tasks'],
      [reportsButton,'Invoice reports','تقارير الفواتير'],
      [more,'Chat options','خيارات المحادثة'],
      [themeButton,themeButton.title,themeButton.title],
      [locale,'العربية','English']
    ]
  }
  function openActions(){
    if(chat.hidden||!state||busy||dialog.open)return
    modal(tr('Quick actions','إجراءات سريعة'),'chatActionsClose')
    const query=add(dialog,'input','chatActionQuery')
    query.type='search'
    query.dir='auto'
    query.maxLength=90
    query.placeholder=query.ariaLabel=tr('Find an action','ابحث عن إجراء')
    const list=add(dialog,'div','chatActionList')
    // Keep shortcuts tied to actions even when filtering or disabling a row.
    const shortcuts=[locale,search,start,botNew,model,$('chatTeams'),$('chatMemory'),connections,$('chatDevices'),more]
    const empty=add(dialog,'p','','',tr('No matching actions','لا توجد إجراءات مطابقة'))
    empty.setAttribute('role','status')
    function filter(){
      list.replaceChildren()
      const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[\u0640\u064b-\u065f]/g,'')
      const words=normalize(query.value.trim()).split(/\s+/)
      for(const [target,en,ar,hint] of actionList()){
        if(!target||target.disabled||!target.isConnected)continue
        const text=normalize([en,ar,hint].join(' '))
        if(!words.every(word=>text.includes(word)))continue
        const item=button(list,'',()=>{
          if(!dialog.open||!list.isConnected||target.disabled||busy||!target.isConnected)return
          dialog.close()
          if(target===search){toggleSide(true);search.focus()}
          else{
            if(narrow.matches&&!sidebar.hidden)toggleSide(false)
            target.click()
          }
        },'',tr(en,ar))
        const digit=shortcuts.indexOf(target)
        if(digit!==-1){
          item.dataset.digit=String(digit)
          item.setAttribute('aria-keyshortcuts','Control+'+digit)
          add(item,'kbd','','','Ctrl '+digit).dir='ltr'
        }else if(hint)add(item,'kbd','','',hint).dir='ltr'
      }
      empty.hidden=!!list.childElementCount
      list.scrollTop=0
    }
    query.oninput=filter
    const navigate=e=>{
      if(!e.isComposing&&e.keyCode!==229&&e.ctrlKey&&!e.altKey&&!e.shiftKey&&!e.metaKey&&/^Digit[0-9]$/.test(e.code)){
        e.preventDefault()
        e.stopPropagation()
        if(!e.repeat)list.querySelector('[data-digit="'+e.code.slice(-1)+'"]')?.click()
        return
      }
      if(e.isComposing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey)return
      if(e.key==='Enter'&&e.target===query){
        e.preventDefault()
        if(!e.repeat)list.firstElementChild?.click()
      }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault()
        const items=[query,...list.children],i=items.indexOf(e.target)
        items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
      }
    }
    list.onkeydown=query.onkeydown=navigate
    filter()
    query.focus()
  }
  function appendDraft(text,hint){
    const block=(prompt.value?'\n\n':'')+text+'\n'
    if(prompt.value.length+block.length>prompt.maxLength){
      hint.textContent=tr('Shorten your draft and try again.','اختصر المسودة ثم أعد المحاولة.')
      return
    }
    prompt.value+=block
    changed()
    dialog.close()
    if(main.inert)toggleSide(false)
    prompt.focus()
  }
  // Use the existing scoped conversation cursor and revision guard. Dates
  // are local wall time in the editor and instants in the owner journal.
  function wallMinute(ms){
    const date=new Date(ms)
    if(!Number.isFinite(+date)||date.getFullYear()>9999||date.getFullYear()<1)return ''
    return new Date(ms-date.getTimezoneOffset()*60000).toISOString().slice(0,16)
  }
  function deadline(value,original){
    if(!value)return NaN
    // Preserve seconds and the chosen side of a repeated local hour.
    if(original!=null&&value===wallMinute(original))return original
    const parsed=Date.parse(value)
    return wallMinute(parsed)===value?parsed:NaN
  }
  function followUpMenu(){
    if(!state?.current||busy||state.running||dialog.open)return
    const id=state.current.id
    const phases={waiting:tr('Waiting','بانتظار المتابعة'),running:tr('In progress','قيد التنفيذ'),
      checking:tr('In review','قيد المراجعة'),done:tr('Done','مكتملة')}
    const date=new Intl.DateTimeFormat(root.lang,{dateStyle:'medium',timeStyle:'short'})
    let ticket=0,filter='open',page=0,alarm
    dialog.addEventListener('close',()=>clearTimeout(alarm),{once:true})
    function panel(title){
      clearTimeout(alarm)
      modal(title,'followClose')
      const heading=$('chatDialogTitle')
      heading.tabIndex=-1
      heading.focus()
      const note=add(dialog,'p','followNotice','',tr('Loading…','جارٍ التحميل…'))
      note.setAttribute('role','status')
      return note
    }
    async function query(note,command){
      const current=++ticket
      try{
        await flush()
        if(current!==ticket||!note.isConnected||!dialog.open||id!==state.current.id)return
        const reply=await api.run({...command,id,revision:state.revision})
        if(current!==ticket||!note.isConnected||!dialog.open||id!==state.current.id)return
        if(!Array.isArray(reply.items))throw Error('Changed')
        note.textContent=''
        return reply
      }catch{
        note.textContent=tr('Could not load tasks. Reopen to refresh.','تعذّر تحميل المهام. أعد الفتح للتحديث.')
      }
    }
    function back(){
      return button(dialog,'followBack',()=>list(),'',tr('Back to tasks','العودة إلى المهام'))
    }
    function describe(parent,item,live=true){
      const overdue=live&&item.phase!=='done'&&item.dueAt<Date.now()
      const meta=add(parent,'small','','',phases[item.phase]+' · '+date.format(item.dueAt))
      if(overdue){
        meta.dataset.overdue='true'
        meta.prepend(tr('Overdue · ','متأخرة · '))
      }
    }
    async function sheet(version,save,existingNote){
      const note=existingNote||panel(tr('Private worksheet','جدول خاص'))
      const current=++ticket
      let data
      try{
        await flush()
        if(!dialog.open||!note.isConnected||ticket!==current||state.current.id!==id)return
        const revision=state.revision
        data=await api.run({op:'sheet',id,revision,...(save?{action:'save',...save}:
          version?{action:'read',version}:{action:'read'})})
        if(!dialog.open||ticket!==current||!note.isConnected)return
        if(state.revision!==revision||state.current.id!==id||!Array.isArray(data.history))throw Error('Changed')
      }catch{
        note.textContent=tr('Check the text and reopen version history before retrying.',
          'تحقق من النص وافتح سجل النسخ قبل إعادة المحاولة.')
        return
      }
      const {sheet:item,history}=data
      const head=history.find(r=>!r.conflict)?.revision||0
      const old=item&&head!==item.revision
      const info=panel(tr('Private worksheet','جدول خاص'))
      info.textContent=old?tr('Earlier or conflicting version. Saving creates a new current version.',
        'نسخة سابقة أو متعارضة. سيُنشئ الحفظ نسخة حالية جديدة.'):
        item?tr('Saved locally · version ','محفوظ محليًا · النسخة ')+item.revision:
          tr('Saved with this chat. Amounts are in SAR.','يُحفظ مع هذه المحادثة. المبالغ بالريال السعودي.')
      const title=field(tr('Title','العنوان'),'input','sheetTitle',item?.title||'',160)
      const notes=field(tr('Notes','الملاحظات'),'input','sheetNotes',item?.notes||'',2048)
      const body=add(dialog,'div','sheetRows')
      const total=add(dialog,'output','sheetTotal')
      total.setAttribute('aria-live','polite')
      const plus=button(dialog,'sheetAdd',()=>row(),'',tr('Add row','إضافة صف'))
      const submit=button(dialog,'sheetSave',commit,'z-primary',old?tr('Save as current','حفظ كنسخة حالية'):
        tr('Save version','حفظ نسخة'))
      const versions=add(dialog,'div','sheetVersions','follow-bar')
      let serial=0
      const rows=new Map()
      function parse(value){
        const text=value.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace('٫','.')
        if(!/^-?\d{1,11}(?:\.\d{1,2})?$/.test(text))return NaN
        const [whole,fraction='']=text.replace('-','').split('.')
        return (text.startsWith('-')?-1:1)*(Number(whole)*100+Number(fraction.padEnd(2,'0')))
      }
      function update(){
        let sum=0,valid=!!title.value.trim()&&rows.size>0
        for(const {name,price} of rows.values()){
          sum+=parse(price.value)
          valid=valid&&!!name.value.trim()
        }
        plus.disabled=rows.size>=12
        submit.disabled=!valid||!Number.isSafeInteger(sum)
        total.textContent=Number.isSafeInteger(sum)?tr('Total · ','الإجمالي · ')+
          new Intl.NumberFormat(root.lang,{style:'currency',currency:'SAR'}).format(sum/100):
          tr('Enter an amount with up to two decimal places.','أدخل مبلغًا بمنزلتين عشريتين كحد أقصى.')
      }
      function row(value){
        const key=value?.id||crypto.randomUUID()
        const group=add(body,'div','','sheet-row')
        function cell(label,text,length){
          const input=add(add(group,'label','','',label),'input')
          input.dir='auto'
          input.maxLength=length
          input.value=text
          input.oninput=update
          return input
        }
        const name=cell(tr('Item','البند'),value?.label||'',160)
        const price=cell(tr('SAR','ر.س'),value?(value.minor/100).toFixed(2):'',15)
        price.inputMode='decimal'
        const annotation=cell(tr('Comment','تعليق'),value?.annotation||'',1024)
        name.id='sheetItem'+serial
        price.id='sheetPrice'+serial++
        rows.set(key,{name,price,annotation})
        button(group,'',()=>{group.remove();rows.delete(key);update();plus.focus()},'z-danger',tr('Remove','إزالة'))
        update()
        if(!value)name.focus()
      }
      async function commit(){
        const draft={title:title.value.trim(),notes:notes.value,rows:[...rows].map(([id,{name,price,annotation}])=>
          ({id,label:name.value.trim(),minor:parse(price.value),annotation:annotation.value,unit:'SAR'}))}
        const controls=[...dialog.querySelectorAll('input,button:enabled:not(#followClose)')]
        for(const c of controls)c.disabled=true
        try{await sheet(null,{base:head,draft},info)}
        finally{for(const c of controls)c.disabled=false}
      }
      title.oninput=update
      if(item)item.rows.forEach(row)
      else{row();title.focus()}
      for(const r of history){
        const b=button(versions,'',()=>sheet(r.revision),'',(r.conflict?tr('Conflict ','تعارض '):tr('Version ','نسخة '))+r.revision)
        b.setAttribute('aria-pressed',String(r.revision===item?.revision))
      }
      const exportButton=item&&button(dialog,'sheetExport',async()=>{
        const selected={id,revision:state.revision,version:item.revision,digest:item.digest,language:tr('en','ar')}
        const token=++ticket
        exportButton.disabled=true
        try{
          const {data:preview}=await api.run({...selected,op:'sheet',action:'export'})
          if(!info.isConnected||!dialog.open||token!==ticket||leave.disabled||state.revision!==selected.revision)return
          const result=await api.run({...selected,op:'saveSheetFile',preview})
          if(result.cancelled)return
          if(!result.saved)throw Error('Save failed')
          info.dataset.saved='true'
          info.textContent=tr('Saved and checked version ','تم حفظ النسخة والتحقق منها ')+item.revision
        }catch{
          info.textContent=tr('Could not verify export. Choose a new XML filename.','تعذّر التحقق من التصدير. اختر اسم ملف XML جديدًا.')
        }finally{exportButton.disabled=leave.disabled}
      },'',tr('Export version '+item.revision+' · XML in halalas','تصدير النسخة '+item.revision+' · XML بالهللات'))
      const leave=back()
      function dirty(){
        if(exportButton)exportButton.disabled=true
        delete info.dataset.saved
        leave.disabled=true
        for(const b of versions.children)b.disabled=true
        info.textContent=tr('Unsaved changes. Closing discards them.','تغييرات غير محفوظة. سيؤدي الإغلاق إلى تجاهلها.')
      }
      body.addEventListener('input',dirty)
      body.addEventListener('click',e=>{if(e.target.closest('button'))dirty()})
      plus.addEventListener('click',dirty)
      title.addEventListener('input',dirty)
      notes.addEventListener('input',dirty)
      if(item){info.tabIndex=-1;info.focus()}
    }
    function workflow(){
      const note=panel(tr('Try a workflow','جرّب سير عمل'))
      add(dialog,'p','','',tr('Practice filling a sample form. Nothing is sent or saved.',
        'جرّب تعبئة نموذج تجريبي. لن يتم إرسال أي شيء أو حفظه.'))
      const labels=[tr('Name','الاسم'),tr('City','المدينة'),tr('Review submission','مراجعة الإرسال')]
      let steps=[1,2],present=true,submit=false
      const fields=add(dialog,'div','','follow-bar')
      const options=add(dialog,'div','','follow-bar')
      const buttons=[]
      function toggle(parent,key,title,selected,change){
        const b=button(parent,key,()=>{change();refresh()},'',title)
        buttons.push(()=>b.setAttribute('aria-pressed',String(selected())))
        return b
      }
      for(const n of [1,2])toggle(fields,'flow'+n,labels[n-1],()=>steps.includes(n),()=>{
        steps=steps.includes(n)?steps.filter(i=>i!==n):[...steps,n]
      })
      const swap=button(fields,'flowSwap',()=>{steps.reverse();refresh()},'',tr('Swap order','تبديل الترتيب'))
      toggle(options,'flowPresent',tr('Form present','النموذج موجود'),()=>present,()=>{present=!present})
      toggle(options,'flowSubmit',labels[2],()=>submit,()=>{submit=!submit})
      const path=add(dialog,'p','flowPath')
      const run=button(dialog,'flowRun',async()=>{
        const current=++ticket
        run.disabled=true
        note.textContent=tr('Checking…','جارٍ التحقق…')
        result.replaceChildren()
        try{
          await flush()
          if(current!==ticket||!note.isConnected||!dialog.open||id!==state.current.id)return
          const revision=state.revision
          const reply=await api.run({op:'workflowPreview',revision,id,steps,submit,present})
          if(current!==ticket||!note.isConnected||!dialog.open)return
          if(id!==state.current.id||revision!==state.revision||!Array.isArray(reply.steps))throw Error('Changed')
          note.textContent=reply.state==='condition-false'?tr('Form missing. No steps ran.','النموذج غير موجود. لم تنفذ أي خطوة.'):
            reply.state==='submit-review'?tr('Stopped for review before sending.','توقف للمراجعة قبل الإرسال.'):
              tr('Preview ready','المعاينة جاهزة')
          for(const step of reply.steps)add(result,'li','','',labels[step-1])
          result.dataset.state=reply.state
        }catch{
          note.textContent=tr('Preview unavailable. Reopen to retry.','المعاينة غير متاحة. أعد الفتح للمحاولة.')
        }finally{if(current===ticket)run.disabled=false}
      },'',tr('Simulate','محاكاة'))
      const result=add(dialog,'ol','flowResult')
      function refresh(){
        ticket++
        result.replaceChildren()
        delete result.dataset.state
        note.textContent=''
        for(const update of buttons)update()
        swap.disabled=steps.length<2
        run.disabled=!steps.length
        path.textContent=steps.length?[...steps,...(submit?[3]:[])].map(n=>labels[n-1]).join(tr(' → ',' ← ')):
          tr('Select a field to preview.','اختر حقلاً للمعاينة.')
      }
      refresh()
      back()
    }
    async function list(){
      const note=panel(tr('Follow-ups','المتابعات'))
      const bar=add(dialog,'div','','follow-bar')
      for(const [key,title] of [['open',tr('Open','مفتوحة')],['overdue',tr('Overdue','متأخرة')],['done',phases.done]]){
        const tab=button(bar,'follow-'+key,()=>{filter=key;page=0;list()},'',title)
        tab.setAttribute('aria-pressed',String(key===filter))
      }
      button(bar,'followSheet',()=>sheet(),'',tr('Worksheet','جدول'))
      button(bar,'followWorkflow',workflow,'',tr('Try a workflow','جرّب سير عمل'))
      $('follow-'+filter).focus()
      const result=await query(note,{op:'followUps',filter,page})
      if(!result)return
      const rows=add(dialog,'div','followRows')
      for(const item of result.items){
        const row=button(rows,'',()=>history(item),'follow-row',item.title)
        row.querySelector('span').dir='auto'
        describe(row,item)
        row.removeAttribute('aria-label')
      }
      // Refresh badges in place so focused tasks remain reachable.
      function refresh(){
        if(!rows.isConnected||!dialog.open||filter!=='open')return
        let next=Infinity
        result.items.forEach((item,i)=>{
          const row=rows.children[i],meta=row.querySelector('small')
          if(item.dueAt<Date.now()){
            if(!meta.dataset.overdue){meta.remove();describe(row,item)}
          }else next=Math.min(next,item.dueAt)
        })
        if(Number.isFinite(next))alarm=setTimeout(refresh,Math.min(2147483647,Math.max(10,next-Date.now()+1)))
      }
      refresh()
      if(!result.items.length)note.textContent=tr('No tasks here.','لا توجد مهام هنا.')
      const pages=add(dialog,'div','','follow-bar')
      if(page)button(pages,'followPrev',()=>{page--;list()},'',tr('Previous','السابق'))
      if(result.more)button(pages,'followNext',()=>{page++;list()},'',tr('Next','التالي'))
      if(result.items.length&&filter!=='done')button(dialog,'followBrief',async()=>{
        const heading=tr('Follow-up brief','ملخّص المتابعات')
        const notice=panel(heading)
        const fresh=await query(notice,{op:'followUps',filter,page,brief:tr('en','ar')})
        if(!fresh)return
        notice.textContent=fresh.brief.notice
        const lines=add(dialog,'ol','followBriefLines')
        for(const text of fresh.brief.lines)add(lines,'li','','',text).dir=root.lang==='ar'?'rtl':'ltr'
        if(!fresh.brief.lines.length)notice.textContent=tr('No tasks here.','لا توجد مهام هنا.')
        if(fresh.more)add(dialog,'small','','',tr('More tasks on the next page.','هناك مهام أخرى في الصفحة التالية.'))
        back()
      },'',tr('Brief this page','تلخيص هذه الصفحة'))
      button(dialog,'followEdit',edit,'z-primary',tr('Manage this chat’s task','إدارة مهمة هذه المحادثة'))
    }
    async function history(item,before){
      const note=panel(tr('Task history','سجل المهمة'))
      const result=await query(note,{op:'followHistory',task:item.id,version:item.version,before})
      if(!result)return
      const rows=add(dialog,'ol','followTimeline')
      rows.tabIndex=0
      rows.focus()
      for(const event of result.items){
        const row=add(rows,'li')
        add(row,'bdi','','',event.title)
        describe(row,event,false)
      }
      if(result.more)button(dialog,'followEarlier',()=>history(item,result.items.at(-1).version),'',tr('Earlier changes','التغييرات السابقة'))
      button(dialog,'followOpen',async()=>{
        dialog.close()
        if(item.id!==id&&!await act({op:'select',id:item.id}))return
        if(narrow.matches)toggleSide(false)
        prompt.focus()
      },'',tr('Open conversation','فتح المحادثة'))
      if(item.id===id)button(dialog,'followChange',edit,'z-primary',tr('Edit task','تعديل المهمة'))
      back()
    }
    async function edit(){
      const note=panel(tr('Task for this chat','مهمة هذه المحادثة'))
      const result=await query(note,{op:'followUps',filter:'current',page:0})
      if(!result)return
      const item=result.items[0]
      const title=field(tr('Task','المهمة'),'input','followTitle',item?.title??'',120)
      const time=field(tr('Due · local time','الموعد بالتوقيت المحلي'),'input','followDue','')
      time.type='datetime-local'
      time.min='1969-12-31T00:00'
      time.max='9999-12-31T23:59'
      time.value=wallMinute(item?.dueAt??Date.now()+3600000)
      const shifts=add(dialog,'div','','follow-bar')
      const day=button(shifts,'followDay',()=>advance(1),'',tr('Add one day','إضافة يوم'))
      const week=button(shifts,'followWeek',()=>advance(7),'',tr('Add one week','إضافة أسبوع'))
      const feedback=add(dialog,'small','followDateStatus')
      feedback.setAttribute('role','status')
      time.setAttribute('aria-describedby','followDateStatus')
      time.oninput=()=>{feedback.textContent=''}
      function advance(days){
        const value=time.value
        if(!time.validity.valid||!Number.isFinite(deadline(value))){
          feedback.textContent=tr('Enter a valid local date and time first.','أدخل تاريخًا ووقتًا محليين صالحين أولًا.')
          return
        }
        // Advance calendar fields without applying a zone offset. Round-trip
        // through deadline before changing the input to reject skipped minutes.
        const calendar=new Date(value+'Z')
        calendar.setUTCDate(calendar.getUTCDate()+days)
        const candidate=calendar.toISOString().slice(0,16)
        const due=deadline(candidate)
        if(calendar.getUTCFullYear()>9999||due<0||due>=Date.UTC(9999,11,31)){
          feedback.textContent=tr('Date unchanged. Choose an earlier date.','لم يتغير الموعد. اختر تاريخًا أسبق.')
          return
        }
        if(!Number.isFinite(due)){
          feedback.textContent=tr('That local time does not exist on the new date. Date unchanged. Choose another time.',
            'هذا الوقت المحلي غير موجود في التاريخ الجديد. لم يتغير الموعد. اختر وقتًا آخر.')
          return
        }
        time.value=candidate
        feedback.textContent=tr('New due date · ','الموعد الجديد · ')+date.format(due)+tr(' · Unsaved',' · غير محفوظ')
      }
      const phase=field(tr('Status','الحالة'),'select','followPhase','')
      for(const [value,label] of Object.entries(phases))phase.add(new Option(label,value))
      phase.value=item?.phase??'waiting'
      note.textContent=tr('Local to this chat. Deleting the chat removes its task and history. No notifications.',
        'تخص هذه المحادثة فقط. حذف المحادثة يزيل المهمة وسجلّها. لا توجد إشعارات.')
      const save=button(dialog,'followSave',async()=>{
        const dueAt=deadline(time.value,item?.dueAt)
        if(!title.value.trim()||!time.validity.valid||!Number.isSafeInteger(dueAt)||dueAt<0||dueAt>Date.UTC(9999,11,31)-1){
          note.textContent=tr('Enter a task and a valid date.','أدخل مهمة وتاريخًا صالحًا.')
          return
        }
        const inputs=[save,title,time,day,week,phase,$('followBack'),$('followClose')]
        for(const input of inputs)input.disabled=true
        const status=phase.value
        const ok=await act({op:'followUp',id,expected:item?.version??0,title:title.value.trim(),dueAt,phase:status})
        if(!dialog.open||!save.isConnected)return
        if(!ok){
          for(const input of inputs)input.disabled=false
          note.textContent=tr('Could not save. Check your task for sensitive text or reopen to refresh.','تعذّر الحفظ. تحقّق من عدم وجود معلومات حساسة أو أعد الفتح للتحديث.')
          title.focus()
          return
        }
        filter=status==='done'?'done':'open'
        page=0
        list()
      },'z-primary',tr('Save task','حفظ المهمة'))
      back()
      title.focus()
    }
    list()
  }
  // C10 one-turn acquisition. A final transcript is an editable draft only.
  function voiceMenu(){
    if(!state?.current||busy||state.running)return
    const id=state.current.id
    modal(tr('Voice input','إدخال صوتي'),'voiceClose')
    add(dialog,'p','','',tr('Use Windows speech recognition for one phrase. Review the words before adding them to your draft. Nothing is sent automatically.',
      'استخدم التعرّف على الكلام في ويندوز لعبارة واحدة. راجع النص قبل إضافته إلى المسودة. لا يُرسل شيء تلقائيًا.'))
    const language=field(tr('Installed speech language','لغة الكلام المثبتة'),'select','voiceLanguage','')
    const notice=add(dialog,'p','voiceStatus')
    notice.setAttribute('role','status')
    const start=button(dialog,'voiceRecord',()=>run('listen'),'z-primary',tr('Record one phrase','تسجيل عبارة واحدة'))
    const cancel=button(dialog,'voiceCancel',()=>{stop();ready();notice.textContent=tr('Cancelled','أُلغي التسجيل')},
      'z-danger',tr('Cancel recording','إلغاء التسجيل'))
    const words=field(tr('Transcript','النص'),'textarea','voiceWords','',2048)
    const preview=add(dialog,'p','voicePreview')
    preview.setAttribute('role','status')
    const check=button(dialog,'voiceCheck',async()=>{
      if(!current()||recording||words.disabled||!words.value.trim())return
      const turn=++token,text=words.value,revision=state.revision
      check.disabled=true
      const reply=await api.run({op:'voicePreview',id,text,revision}).catch(()=>null)
      if(!current()||turn!==token||text!==words.value)return
      check.disabled=false
      const target=reply?.revision===revision&&state.revision===revision?reply.target:null
      const name=target==='phones'?tr('Phones','الجوالات'):target==='laptops'?tr('Laptops','اللابتوبات'):
        target==='all'?tr('All devices','كل الأجهزة'):null
      preview.textContent=name?tr('Preview only · ','معاينة فقط · ')+name:
        tr('No device selected. Try “Ze check phones”.','لم يُحدّد جهاز. جرّب «زي افحص الجوالات».')
      preview.dataset.target=name?target:'none'
    },'',tr('Preview device request','معاينة طلب الأجهزة'))
    function resetPreview(){
      preview.textContent=''
      delete preview.dataset.target
      check.disabled=!words.value.trim()
    }
    const insert=button(dialog,'voiceInsert',()=>{
      if(current()&&words.value.trim())appendDraft(words.value.trim(),notice)
    },'z-primary',tr('Add to draft','إضافة للمسودة'))
    const current=()=>dialog.open&&notice.isConnected&&state.current.id===id
    let token=0,recording=false
    const stop=()=>{
      token++
      if(recording)void api.run({op:'dictation',mode:'cancel'}).catch(()=>{})
      recording=false
    }
    function ready(){
      recording=false
      cancel.hidden=true
      language.disabled=start.disabled=!language.options.length
      words.disabled=false
      resetPreview()
      insert.disabled=!words.value.trim()
    }
    words.oninput=()=>{if(!words.disabled){token++;resetPreview();insert.disabled=!words.value.trim()}}
    // The shared dialog can reopen before its previous close event arrives.
    // Keep listening until this panel closes or has been replaced.
    function voiceClosed(){
      if(dialog.open&&notice.isConnected)return
      dialog.removeEventListener('close',voiceClosed)
      stop()
    }
    dialog.addEventListener('close',voiceClosed)
    async function run(mode){
      if(mode==='listen'&&words.value.trim()&&!window.confirm(tr('Replace this transcript with a new recording?','استبدال هذا النص بتسجيل جديد؟')))return
      const sequence=++token
      recording=mode==='listen'
      language.disabled=start.disabled=insert.disabled=words.disabled=true
      resetPreview()
      check.disabled=true
      cancel.hidden=!recording
      notice.textContent=recording?tr('Confirm microphone access, then speak. Recording stops after one phrase or 20 seconds.',
        'أكّد استخدام الميكروفون ثم تحدّث. ينتهي التسجيل بعد عبارة واحدة أو ٢٠ ثانية.'):tr('Checking installed languages…','جارٍ فحص اللغات المثبتة…')
      const reply=await api.run({op:'dictation',mode,culture:language.value}).catch(()=>null)
      if(!current()||sequence!==token)return
      const ar=root.lang==='ar'
      if(mode==='list'){
        for(const culture of reply?.cultures??[])language.add(new Option(culture,culture))
        const local=Array.from(language.options).find(o=>o.value.startsWith(ar?'ar-':'en-'))
        if(local)language.value=local.value
        notice.textContent=local?tr('Ready. You can keep typing instead.','جاهز. يمكنك متابعة الكتابة.'):
          tr('No matching Windows speech language. Install a speech pack or keep typing.',
             'لا تتوفر لغة كلام مطابقة في ويندوز. ثبّت حزمة الكلام أو تابع الكتابة.')
        notice.dataset.checked='true'
      }else if(reply?.state==='review'){
        words.value=reply.text
        notice.textContent=tr('Check the transcript.','راجع النص.')
      }else notice.textContent=reply?.state==='cancelled'?tr('Cancelled','أُلغي التسجيل'):
        tr('No clear speech received. Check the microphone or try again.','لم يصل كلام واضح. تحقّق من الميكروفون أو حاول مجددًا.')
      ready()
    }
    void run('list')
  }
  function connectionMenu(){
    if(!state?.current)return
    const thread=state.current.id
    modal(tr('Connections','الاتصالات'),'connectionClose')
    const pane=add(dialog,'div','connectionPane')
    const header=add(pane,'div','','z-row')
    add(header,'strong','','',tr('Local invoices · MCP','الفواتير المحلية · MCP'))
    const refresh=button(header,'connectionRefresh',()=>request('status'),'z-icon',tr('Refresh status','تحديث الحالة'),'retry',true)
    const status=add(pane,'div','connectionStatus')
    status.setAttribute('role','status')
    const samples=['report-01','report-02','report-03']
    const label=add(pane,'label','','',tr('Invoice sample','عينة الفاتورة'))
    const fixture=add(label,'select','connectionFixture')
    fixture.dir='ltr'
    for(const id of samples)fixture.add(new Option(id+'.json',id))
    const limit=add(pane,'label','','',tr('Read access','صلاحية القراءة'))
    const files=add(limit,'select','connectionFiles')
    files.add(new Option(tr('All three samples','العينات الثلاث كلها'),'all'))
    files.add(new Option(tr('Selected sample only','العينة المحددة فقط'),'single'))
    const scope=add(pane,'p','connectionScope')
    function describeFiles(){
      const single=files.value==='single'
      scope.replaceChildren(connected?tr('Read-only access · ','للقراءة فقط · '):tr('Request read-only access · ','طلب إذن بالقراءة فقط · '))
      add(scope,'bdi','','',(single?[fixture.value]:samples).map(id=>id+'.json').join(', ')).dir='ltr'
      if(single)scope.append(tr(' Switching samples revokes access.',' يؤدي تغيير العينة إلى سحب الإذن.'))
      else if(connected)scope.append(tr(' Revoke to change access.',' اسحب الإذن لتغيير الصلاحيات.'))
    }
    const audience=add(pane,'small','connectionAudience')
    audience.append(tr('Only this chat · ','هذه المحادثة فقط · '))
    add(audience,'bdi','','',state.current.bot.name)
    audience.append(tr(' · Switching chats ends access.',' · ينتهي الإذن عند تبديل المحادثات.'))
    const options=add(pane,'fieldset','connectionOptions')
    add(options,'legend','','',tr('Read rows and optionally allow','قراءة البنود مع إمكانية السماح بما يلي'))
    function choice(id,title){
      const label=add(options,'label')
      const input=add(label,'input',id)
      input.type='checkbox'
      label.append(title)
      return input
    }
    const prompts=choice('allowPreview',tr('Preview prompts','معاينة الطلبات'))
    const totals=choice('allowCalculate',tr('Calculate totals','حساب الإجماليات'))
    const connect=button(pane,'connectionConnect',()=>request('connect'),'z-primary',tr('Allow and connect','السماح والاتصال'),'link')
    connect.setAttribute('aria-describedby',scope.id+' '+audience.id)
    const row=add(pane,'div','','z-row')
    const probe=button(row,'connectionProbe',()=>request('probe'),'',tr('Check tools','فحص الأدوات'),'retry')
    const revoke=button(row,'connectionRevoke',()=>request('revoke'),'z-danger',tr('Revoke access','سحب الإذن'))
    const tools=add(pane,'small','connectionTools')
    const source=button(pane,'connectionSource',()=>request('source'),'',tr('Review source rows','مراجعة بنود المصدر'))
    const preview=button(pane,'connectionPreview',()=>request('preview'),'',tr('Preview invoice prompt','معاينة طلب المراجعة'))
    const invoke=button(pane,'connectionInvoke',()=>request('evidence'),'z-primary',tr('Calculate and check rows','حساب البنود والتحقق منها'))
    const cancel=button(pane,'connectionCancel',()=>request('cancel'),'',tr('Cancel request','إلغاء الطلب'),'close')
    const result=add(pane,'div','connectionResult')
    result.setAttribute('role','status')
    files.onchange=describeFiles
    fixture.onchange=()=>{
      result.replaceChildren()
      if(connected&&files.value==='single'){
        scope.replaceChildren()
        void request('revoke')
      }else describeFiles()
    }
    const messages={
      disconnected:tr('Disconnected','غير متصل'),connected:tr('Connected','متصل'),
      revoked:tr('Access revoked','تم سحب الإذن'),cancelled:tr('Request cancelled','أُلغي الطلب'),
      unavailable:tr('Unavailable. Refresh to check again.','غير متاح. حدّث الحالة للتحقق مجددًا.')
    }
    let sequence=0,connected=false,available=false,readable=false,mayRevoke=false
    function controls(pending=''){
      const active=!!pending
      const cancellable=['connect','probe','evidence','source','preview'].includes(pending)
      refresh.disabled=connect.disabled=active
      connect.hidden=connected
      row.hidden=!mayRevoke
      probe.hidden=!connected
      probe.disabled=active||!connected
      revoke.disabled=active&&!cancellable
      fixture.disabled=active
      files.disabled=active||connected
      prompts.disabled=totals.disabled=active||connected
      source.disabled=active||!readable
      preview.disabled=source.disabled||!prompts.checked
      invoke.disabled=source.disabled||!available
      cancel.hidden=!cancellable
    }
    async function request(op){
      const token=++sequence,sample=fixture.value
      result.replaceChildren()
      controls(op)
      delete status.dataset.state
      status.textContent=op==='evidence'?tr('Checking rows and total…','جارٍ التحقق من البنود والإجمالي…'):tr('Checking connection…','جارٍ التحقق من الاتصال…')
      let reply
      try{
        await flush()
        if(token!==sequence||!pane.isConnected||!dialog.open||state.current.id!==thread)return
        const command={op,fixture:sample,language:root.lang}
        if(op==='connect'){
          command.scope=files.value
          command.allow=['source',...(prompts.checked?['preview']:[]),...(totals.checked?['calculate']:[])]
        }
        reply=await api.connection(command,state.revision)
        if(op==='cancel'&&token===sequence&&reply?.state==='cancelled')
          reply=await api.connection({op:'status'},state.revision)
      }
      catch{reply=null}
      // A late reply cannot undo cancellation or replace a newer result.
      if(token!==sequence||!pane.isConnected||!dialog.open)return
      // Cancel can win before dispatch or while the owner holds a result.
      // In both cases the pending preview has been withdrawn.
      const code=op==='cancel'&&['connected','disconnected'].includes(reply?.state)?
        'cancelled':Object.hasOwn(messages,reply?.state)?reply.state:'unavailable'
      connected=reply?.state==='connected'
      if(connected){
        files.value=reply.scope==='single'?'single':'all'
        if(files.value==='single')fixture.value=reply.authorizedFixture
      }
      describeFiles()
      // A cancelled calculation can leave the underlying session connected.
      mayRevoke=connected||code==='cancelled'||code==='unavailable'
      readable=connected&&Array.isArray(reply.allow)&&reply.allow.includes('source')
      prompts.checked=readable&&reply.allow.includes('preview')
      totals.checked=readable&&reply.allow.includes('calculate')
      available=totals.checked&&Array.isArray(reply.tools)&&reply.tools.length===1&&reply.tools[0]==='report_net'
      status.dataset.state=code
      status.textContent=messages[code]+(connected&&code==='cancelled'?' · '+messages.connected:'')
      tools.replaceChildren()
      if(available){
        tools.append(tr('Read-only tool · ','أداة للقراءة فقط · '))
        add(tools,'code','','','report_net').dir='ltr'
      }else if(readable&&!totals.checked)tools.textContent=tr('Calculator off · Revoke to change permissions.','الحاسبة متوقفة · اسحب الإذن لتغييره.')
      else if(connected)tools.textContent=tr('Check tools to find the invoice calculator.','افحص الأدوات للعثور على حاسبة الفواتير.')
      function offerDraft(id,value){
        const append=button(result,id,()=>{
          if(token!==sequence||!dialog.open||!append.isConnected||!connected||sample!==fixture.value||
             state.current.id!==thread||prompt.disabled||busy)return
          appendDraft(value,status)
        },'z-primary',tr('Add to draft','إضافة إلى المسودة'))
        append.disabled=prompt.disabled||busy
        result.scrollIntoView({block:'nearest'})
      }
      if(op==='preview'&&readable&&prompts.checked&&reply.fixture===sample&&typeof reply.preview==='string'){
        add(result,'strong','','',tr('Preview only · Nothing sent to a model','معاينة فقط · لم يُرسل شيء إلى أي نموذج'))
        const text=add(result,'div','connectionPrompt','studio-content',reply.preview)
        text.dir='auto'
        text.tabIndex=0
        offerDraft('connectionAppend',reply.preview)
      }
      if(op==='source'&&readable&&reply.source?.fixture===sample){
        const table=add(result,'table','connectionRows')
        add(table,'caption','','',tr('Checked against the bundled file · ','تمت المطابقة مع الملف المرفق · ')+sample+' · SAR')
        const head=add(add(table,'thead'),'tr')
        for(const title of [tr('Invoice','الفاتورة'),tr('Gross','الإجمالي'),tr('Discount','الخصم')]){
          add(head,'th','','',title).scope='col'
        }
        const body=add(table,'tbody')
        const format=new Intl.NumberFormat(root.lang,{minimumFractionDigits:2,maximumFractionDigits:2})
        for(const [id,gross,discount] of reply.source.rows){
          const row=add(body,'tr')
          add(row,'th','','',id).scope='row'
          for(const value of [gross,discount])add(row,'td','','',format.format(value/100))
        }
      }
      if(op==='evidence'&&connected){
        if(available&&reply.fixture===sample&&reply.source?.fixture===sample&&Number.isSafeInteger(reply.total)){
          const format=new Intl.NumberFormat(root.lang,{minimumFractionDigits:2,maximumFractionDigits:2})
          const amount=value=>format.format(value/100)
          const lines=[sample+'.json · SAR',tr('Gross − discount = net','الإجمالي − الخصم = الصافي'),
            ...reply.source.rows.map(([id,gross,discount])=>id+' · '+amount(gross)+' − '+amount(discount)+' = '+amount(gross-discount)),
            tr('Net total · ','الإجمالي الصافي · ')+amount(reply.total)+' SAR']
          add(result,'strong','','',tr('Checked against source rows','تم التحقق من بنود المصدر'))
          const evidence=add(result,'div','connectionEvidence','studio-content',lines.join('\n'))
          evidence.dir='ltr'
          evidence.tabIndex=0
          add(result,'small','','',tr('Add the source rows to ask about this invoice.','أضف بنود المصدر لطرح سؤال حول هذه الفاتورة.'))
          offerDraft('connectionAddEvidence',invoiceDraft({fixture:sample,currency:'SAR',scale:2,rows:reply.source.rows}))
        }else result.textContent=tr('No matching total. Check tools and retry.','لا توجد نتيجة مطابقة. افحص الأدوات ثم أعد المحاولة.')
      }
      controls()
    }
    void request('status')
  }
  // One exact source representation for W06 attachments and W13 tool evidence.
  // The owner rechecks the fixture independently before answering a net question.
  function invoiceDraft(doc){
    const amount=value=>(value/10**doc.scale).toFixed(doc.scale)
    return [doc.fixture+'.json · '+doc.currency,tr('Invoice | Gross | Discount','الفاتورة | الإجمالي | الخصم'),
      ...doc.rows.map(([invoice,gross,discount])=>[invoice,amount(gross),amount(discount)].join(' | '))].join('\n')
  }
  function attachmentMenu(){
    modal(tr('Add invoice data','إضافة بيانات فاتورة'))
    add(dialog,'p','','',tr('Only the three bundled sample files are supported. Check the imported rows in your draft before sending.','تُقبل فقط ملفات الأمثلة الثلاثة المرفقة. راجع الصفوف في المسودة قبل الإرسال.'))
    const hint=add(dialog,'small')
    hint.setAttribute('role','alert')
    const original=state.current.id
    let pending=false
    async function insert(action){
      if(pending)return
      pending=true
      try{
        const doc=await window.localReport[action]()
        if(!dialog.open||!hint.isConnected||doc?.dismissed||state.current.id!==original)return
        if(!doc?.rows)throw Error('Unsupported')
        appendDraft(invoiceDraft(doc),hint)
      }catch{hint.textContent=tr('Select an unchanged sample invoice.','اختر ملف فاتورة تجريبية غير معدّل.')}
      finally{pending=false}
    }
    button(dialog,'chatExample',()=>insert('example'),'z-primary',tr('Add sample invoice','إضافة فاتورة تجريبية'))
    button(dialog,'chatBrowse',()=>insert('attach'),'',tr('Choose file','اختيار ملف'))
  }
  function field(name,tag,id,value,max){
    const group=add(dialog,'label','','',name)
    const el=add(group,tag,id)
    el.dir='auto'
    if(max)el.maxLength=max
    el.value=value
    return el
  }
  const providers={ollama:'Ollama · 11434','ollama-local':'Ollama · 11435',lmstudio:'LM Studio · 1234'}
  // Keep W11 discovery scoped to the selected server. As in the C12
  // provider registry, a model name alone does not identify a route.
  function localPicker({provider,models,info,refresh,apply,bot}){
    const choices=new Map()
    if(bot.model)choices.set(bot.provider,bot.model)
    let scan=0,server,available=new Set()
    const valid=()=>server===provider.value&&available.has(models.value)
    function choose(){
      apply.disabled=!valid()
      if(apply.disabled)return
      choices.set(server,models.value)
      info.textContent=tr('Selected · ','المحدد · ')+providers[server]+' · '+models.value
    }
    async function discover(){
      const request=++scan,id=provider.value
      server=undefined
      available.clear()
      models.replaceChildren()
      refresh.disabled=models.disabled=apply.disabled=true
      info.textContent=tr('Looking for installed models…','جارٍ البحث عن النماذج المثبتة…')
      try{
        const list=await api.run({op:'models',provider:id})
        if(request!==scan||id!==provider.value)return
        if(!list.length){
          info.textContent=tr('Load a model in the selected server, then try again.','حمّل نموذجًا على الخادم المحدد ثم أعد البحث.')
          return
        }
        const prior=choices.get(id)
        const missing=prior&&!list.includes(prior)
        const confirm=missing||(!prior&&bot.model&&bot.provider!==id)
        if(confirm){
          const placeholder=new Option(tr('Choose a model','اختر نموذجًا'),'')
          placeholder.disabled=true
          models.add(placeholder)
        }
        for(const value of list)models.add(new Option(value,value))
        server=id
        available=new Set(list)
        models.disabled=false
        if(confirm){
          models.value=''
          info.textContent=missing?prior+tr(' is unavailable. Choose a replacement or refresh.',' غير متاح. اختر بديلًا أو أعد البحث.'):
            tr('Choose a model on ','اختر نموذجًا على ')+providers[id]
          return
        }
        models.value=prior||list[0]
        choose()
      }catch(error){
        if(request!==scan||id!==provider.value)return
        switch(error?.message){
          case 'TIMEOUT':
            info.textContent=tr('The server took too long. Wait for it to finish starting, then refresh.','انتهت المهلة. انتظر حتى يكتمل تشغيل الخادم ثم أعد البحث.')
            break
          case 'INVALID_RESPONSE':
            info.textContent=tr('Could not read the model list. Check that the port matches the selected provider.','تعذرت قراءة قائمة النماذج. تأكد من أن المنفذ يطابق المزوّد المحدد.')
            break
          case 'DENIED':
            info.textContent=tr('Check your permission to use this server, then refresh.','تحقق من الإذن باستخدام الخادم ثم أعد البحث.')
            break
          case 'STALE':
            info.textContent=tr('The conversation changed. Close and reopen model settings.','تغيرت المحادثة. أغلق إعدادات النماذج ثم أعد فتحها.')
            break
          default:
            info.textContent=tr('Start the selected server and check the port, then try again.','شغّل الخادم المحدد وتحقق من المنفذ ثم أعد البحث.')
        }
      }finally{if(request===scan)refresh.disabled=false}
    }
    models.onchange=choose
    refresh.onclick=provider.onchange=discover
    void discover()
    return valid
  }
  const historyLabel=n=>n===0?tr('Only the current message','الرسالة الحالية فقط'):
    tr('Up to ','حتى ')+(n??255)+tr(' previous exchanges',' من الرسائل والردود السابقة')
  // The owner returns labels and one-use handles, never endpoints or keys.
  function accountMenu(){
    const source=state
    if(!source?.accountTools||source.running||source.current.disabled||source.current.disconnected)return
    modal(tr('Provider account','حساب المزوّد'),'accountClose')
    add(dialog,'strong','','',source.current.bot.name).dir='auto'
    add(dialog,'p','','',tr('Local account test only. Check sends a fixed sample, without chat messages. Your chat model stays unchanged.',
      'اختبار حساب محلي فقط. يرسل الفحص عينة ثابتة دون رسائل المحادثة. لا يتغير نموذج المحادثة.'))
    const list=field(tr('Account and model','الحساب والنموذج'),'select','accountChoice','')
    const info=add(dialog,'p','accountInfo')
    const note=add(dialog,'p','accountStatus')
    note.setAttribute('role','status')
    const save=button(dialog,'accountSave',()=>update('select'),'z-primary',tr('Use for this bot','استخدام لهذا المساعد'))
    const check=button(dialog,'accountCheck',()=>update('check'),'',tr('Check saved connection','فحص الاتصال المحفوظ'))
    const clear=button(dialog,'accountClear',()=>update('clear'),'z-danger',tr('Disconnect account','فصل الحساب'))
    const refresh=button(dialog,'accountRefresh',()=>update('view'),'',tr('Refresh choices','تحديث الخيارات'))
    let projection
    function show(){
      const item=projection.items.find(x=>x.id===list.value)
      save.disabled=!item||item.selected
      check.disabled=!item?.selected
      clear.disabled=!projection.configured
      info.textContent=item?tr('Context limit · ','حدّ السياق · ')+item.context+tr(' tokens',' رمزًا'):''
    }
    list.onchange=show
    async function update(op){
      const active=()=>dialog.open&&list.isConnected&&state===source
      const command={op}
      if(op==='select')command.choice=list.value
      if(op==='select'||op==='clear')command.revision=projection.revision
      list.disabled=refresh.disabled=save.disabled=clear.disabled=check.disabled=true
      note.textContent=tr('Checking…','جارٍ الفحص…')
      delete note.dataset.result
      const call=command=>api.run({op:'account',id:source.current.id,revision:source.revision,command})
      try{
        await flush()
        if(!active())return
        if(op!=='view'){
          const reply=await call(command)
          if(!active())return
          if(op==='check'?!reply.checked:reply.configured!==(op==='select'))throw Error('Unavailable')
        }
        const result=await call({op:'view'})
        if(!active())return
        projection=result
        list.replaceChildren(new Option(tr('Choose an account','اختر حسابًا'),''))
        for(const item of result.items){
          const option=new Option([item.account,item.provider,item.model].join(' · '),item.id)
          option.dir='auto'
          list.add(option)
          if(item.selected)option.selected=true
        }
        list.disabled=false
        show()
        note.textContent=op==='check'?tr('Connection verified','تم التحقق من الاتصال'):
          result.configured?(list.value?tr('Saved for this bot','محفوظ لهذا المساعد'):tr('Saved route unavailable','المسار المحفوظ غير متاح')):
          tr('No account selected','لم يُحدّد حساب')
        note.dataset.result=op
        list.focus()
      }catch{
        note.textContent=tr('Account unavailable. Refresh and check the lead bot’s selection.','الحساب غير متاح. حدّث الخيارات وتحقّق من حساب المساعد الرئيسي.')
        note.dataset.result='error'
      }finally{refresh.disabled=false}
    }
    update('view')
  }
  function setup(mode,bot=state.current.bot){
    const custom=mode!=='configure'
    modal(mode==='new'?tr('Create bot','إنشاء مساعد'):custom?tr('Edit bot','تعديل المساعد'):tr('Local model','النموذج المحلي'),'chatModelClose')
    if(!custom&&state.accountTools&&!state.running&&!state.current.disabled&&!state.current.disconnected)
      button(dialog,'chatAccounts',accountMenu,'',tr('Provider account','حساب المزوّد'))
    let name,instructions,template
    if(custom){
      // C02 role suggestions seed editable instructions only. Never inherit
      // memory, grants, conversations or the source bot's identity.
      template=mode==='new'?field(tr('Starting point','نقطة البداية'),'select','chatTemplate',''):null
      name=field(tr('Name','الاسم'),'input','chatName',mode==='new'?'':bot.name,80)
      instructions=field(tr('Instructions','التعليمات'),'textarea','chatInstructions',mode==='new'?'':bot.instructions,8192)
      if(template)window.installTemplates({dialog,template,name,instructions,tr,add,bots:state.bots,providers})
    }
    const saved=mode==='new'?null:state.bots.find(item=>item.id===bot.id)
    if(saved?.model){
      const current=add(dialog,'small','chatSavedRoute')
      current.textContent=saved.name+tr(' · Saved model · ',' · النموذج المحفوظ · ')+providers[saved.provider]+' · '+saved.model
      if(saved.disconnected)current.textContent+=tr(' · Disconnected',' · غير متصل')
      if(!custom&&(saved.provider!==bot.provider||saved.model!==bot.model))
        add(dialog,'small','','',tr('This chat uses an earlier model. Saving changes the default for new chats.',
          'تستخدم هذه المحادثة نموذجًا سابقًا. سيغيّر الحفظ النموذج الافتراضي للمحادثات الجديدة.'))
    }
    const provider=field(tr('Local server','الخادم المحلي'),'select','chatProvider','')
    for(const [id,title] of Object.entries(providers))provider.add(new Option(title,id))
    provider.value=bot.provider
    const models=field(tr('Model','النموذج'),'select','chatModels','')
    const history=field(tr('Chat history sent to this model','سجل المحادثة المرسل إلى النموذج'),'select','chatHistoryLimit','')
    for(const n of [0,2,8,32,255])history.add(new Option(historyLabel(n),String(n)))
    history.value=String(mode==='new'?255:bot.historyPairs??255)
    add(dialog,'small','','',tr('Applies to direct chat. Instructions still apply. Earlier chats keep their settings.',
      'للمحادثة المباشرة فقط. تظل التعليمات سارية وتحتفظ المحادثات السابقة بإعداداتها.'))
    const info=add(dialog,'small','chatModelInfo')
    info.setAttribute('role','status')
    models.setAttribute('aria-describedby',info.id)
    const refresh=button(dialog,'chatRefresh',null,'',tr('Find models','البحث عن النماذج'),'retry')
    add(dialog,'p','','',custom||state.messages.length||prompt.value?
      tr('Saving opens a new chat. This conversation and its draft stay in history.','سيفتح الحفظ محادثة جديدة. ستبقى المحادثة الحالية ومسودتها في السجل.'):
      tr('Messages go to the selected server on this device.','تُرسل الرسائل إلى الخادم المحدد على هذا الجهاز.'))
    const apply=button(dialog,'chatApply',()=>{
      if(!valid()){models.focus();return}
      if(custom&&!name.value.trim()){name.focus();return}
      const route={provider:provider.value,model:models.value,historyPairs:Number(history.value)}
      if(!route.model)return
      dialog.close()
      act(custom?{op:'bot',...route,template:mode==='edit'?bot.template:template.value.startsWith('copy/')?'':template.value,name:name.value,instructions:instructions.value,...(mode==='edit'?{id:bot.id}:{})}:{op:'configure',...route})
    },'z-primary',tr('Save model','حفظ النموذج'))
    if(custom)label(apply,tr('Save bot','حفظ المساعد'))
    if(mode!=='new'&&bot.model){
      const balance=add(dialog,'small','botBalance')
      const limits=add(dialog,'details','botAllowance')
      add(limits,'summary','','',tr('Daily local limit','الحد المحلي اليومي'))
      add(limits,'p','','',tr(
        'Applies to this bot across models, existing chats and teams. Each request reserves input bytes plus 2,048 output units. Settled use resets at midnight UTC. Unresolved reservations remain. Zero stops new model requests.',
        'ينطبق على هذا المساعد في جميع النماذج والمحادثات والفرق. يحجز كل طلب بايتات الإدخال و٢٠٤٨ وحدة للإخراج. يتجدد الرصيد عند منتصف الليل بتوقيت UTC وتبقى الحجوزات المعلّقة. الصفر يمنع الطلبات الجديدة للنموذج.'))
      const caption=add(limits,'label','','',tr('Local units per day','الوحدات المحلية يوميًا'))
      const units=add(caption,'input','botDailyLimit')
      units.type='number'
      units.min='0'
      units.step='1'
      units.disabled=true
      const update=button(limits,'botSaveLimit',()=>changeLimit(true),'',tr('Save limit','حفظ الحد'))
      const notice=add(limits,'small','botLimitStatus')
      notice.setAttribute('role','status')
      let policy
      function validateLimit(){
        update.disabled=units.disabled||!units.value||!units.validity.valid||units.valueAsNumber===policy?.limit
      }
      units.oninput=validateLimit
      async function changeLimit(write){
        const source=state
        units.disabled=update.disabled=true
        notice.textContent=''
        try{
          await flush()
          if(source!==state||!limits.isConnected||!dialog.open)return
          const run=command=>api.run({op:'team',command:{...command,id:bot.id},revision:source.revision})
          policy=await run(write?{op:'setAllowance',limit:units.valueAsNumber,revision:policy.revision}:{op:'allowance'})
          const result=await run({op:'usage'})
          if(!limits.isConnected||source!==state||!dialog.open)return
          balance.textContent=tr('Daily local units left · ','الوحدات المحلية المتبقية اليوم · ')+result.remaining+' / '+result.limit+
            tr(' · Unresolved holds · ',' · حجوزات معلّقة · ')+result.held
          units.max=String(policy.maximum)
          units.value=String(policy.limit)
          units.disabled=false
          validateLimit()
          if(write)notice.textContent=tr('Limit saved.','حُفظ الحد.')
        }catch{
          balance.textContent=tr('Usage unavailable','بيانات الاستخدام غير متاحة')
          notice.textContent=tr('Close and reopen settings to check the limit.','أغلق الإعدادات ثم أعد فتحها للتحقق من الحد.')
        }
      }
      void changeLimit(false)
    }
    if(mode==='edit'){
      button(dialog,'chatVersions',()=>versions(bot),'',tr('Compare versions','مقارنة الإصدارات'))
      button(dialog,'chatPauseBot',()=>{
        dialog.close()
        act({op:'pauseBot',id:bot.id,paused:!bot.disabled})
      },'',bot.disabled?tr('Resume assistant','استئناف المساعد'):tr('Pause assistant','إيقاف المساعد مؤقتًا'))
    }
    if(!custom&&bot.model)button(dialog,'chatConnection',()=>{
      dialog.close()
      act({op:state.current.disconnected?'reconnect':'disconnect'})
    },'',state.current.disconnected?tr('Reconnect · ','إعادة الاتصال · ')+bot.model:tr('Disconnect · ','قطع الاتصال · ')+bot.model)
    const valid=localPicker({provider,models,info,refresh,apply,bot})
    ;(name||provider).focus()
  }
  async function versions(bot){
    dialog.close()
    modal(tr('Version history','سجل الإصدارات'),'chatVersionsClose')
    const container=add(dialog,'div','botVersions','studio-panel')
    add(container,'p','','',tr('Restoring creates a new revision and conversation. Existing chats keep their settings. Memory, permissions and pause status stay unchanged.',
      'ينشئ الاسترجاع إصدارًا ومحادثة جديدين. تحتفظ المحادثات السابقة بإعداداتها ولا تتغير الذاكرة والأذونات وحالة الإيقاف.'))
    const list=add(container,'div')
    const older=button(container,'olderVersions',()=>read(),'',tr('Older versions','إصدارات أقدم'))
    let before,current
    async function read(){
      older.disabled=true
      try{
        await flush()
        const page=await api.run({op:'versions',revision:state.revision,id:bot.id,before})
        if(!container.isConnected)return
        for(const item of page.versions){
          before=item.seq
          current??=item.seq
          const prior=item.bot
          const card=add(list,'details')
          card.open=item.seq===current
          add(card,'summary','','','#'+item.seq+' · '+prior.name+(item.seq===current?tr(' · Current',' · الحالي'):''))
          add(card,'small','','',item.created?new Date(item.created).toLocaleString(root.lang):tr('Earlier profile','ملف سابق'))
          const labels={historyPairs:tr('Chat history','سجل المحادثة'),name:tr('Name','الاسم'),provider:tr('Server','الخادم'),model:tr('Model','النموذج'),instructions:tr('Instructions','التعليمات')}
          for(const key of Object.keys(labels)){
            if(item.seq!==current&&prior[key]===bot[key])continue
            add(card,'strong','','',labels[key])
            add(card,'div','','studio-content',(key==='historyPairs'?historyLabel(prior[key]):key==='provider'?providers[prior[key]]:prior[key])||'—').dir='auto'
          }
          if(item.seq!==current)button(card,'',()=>{
            dialog.close()
            act({op:'rollbackBot',id:bot.id,seq:item.seq})
          },'restore-version',tr('Restore as a new version','استعادة كإصدار جديد'))
        }
        older.hidden=before===1||page.versions.length===0
        older.disabled=false
      }catch(e){dialog.close();error(e)}
    }
    await read()
  }
  function findTurns(){
    if(busy||!state||state.running||dialog.open||chat.hidden)return
    const source=state
    modal(tr('Find in this chat','بحث في هذه المحادثة'),'chatFindClose')
    const query=field(tr('Search message text','البحث في نص الرسائل'),'input','chatFindQuery','',256)
    query.type='search'
    const feedback=add(dialog,'small','chatFindStatus')
    feedback.setAttribute('role','status')
    const hits=add(dialog,'div','chatFindHits')
    const pages=add(dialog,'div','','studio-actions')
    const newer=button(pages,'chatFindNewer',()=>scan(-1),'',tr('Newer results','نتائج أحدث'))
    const older=button(pages,'chatFindOlder',()=>scan(1),'',tr('Older results','نتائج أقدم'))
    let epoch=0,timer,next
    const cursors=[undefined]
    function live(ticket){
      return epoch===ticket&&source===state&&dialog.open&&query.isConnected
    }
    async function scan(direction){
      const ticket=++epoch,term=query.value.trim()
      older.disabled=newer.disabled=true
      feedback.textContent=tr('Searching…','جارٍ البحث…')
      hits.replaceChildren()
      try{
        await flush()
        if(!live(ticket))return
        const before=direction===1?next:direction===-1?cursors.at(-2):undefined
        const page=await api.run({op:'findTurns',query:term,before,id:source.current.id,revision:source.revision})
        if(!live(ticket))return
        if(direction===1)cursors.push(before)
        if(direction===-1)cursors.pop()
        newer.disabled=cursors.length===1
        older.disabled=!page.more
        next=page.items.at(-1)?.seq
        feedback.textContent=page.items.length?tr('Results page · ','صفحة النتائج · ')+cursors.length:
          tr('No matching messages','لا توجد رسائل مطابقة')
        for(const hit of page.items){
          const item=button(hits,'',async()=>{
            if(!live(ticket)||busy)return
            const target=++epoch
            try{
              const last=source.lastSeq??(source.offset+source.messages.length)
              const page=await api.run({op:'older',id:source.current.id,revision:source.revision,before:Math.min(last,hit.seq+24)})
              if(!live(target))return
              dialog.close()
              source.lastSeq=last
              source.offset=page.offset
              source.messages=page.messages
              transcript()
              controls()
              const row=messages.querySelectorAll('article')[hit.seq-source.offset-1]
              row.classList.add('z-found')
              row.tabIndex=-1
              row.focus({preventScroll:true})
              row.scrollIntoView({block:'center'})
            }catch(e){if(live(target)){dialog.close();error(e)}}
          },'',(hit.role==='user'?tr('You','أنت'):source.current.bot.name)+' · '+hit.seq)
          add(item,'bdi','','',hit.excerpt).dir='auto'
        }
        hits.scrollTop=0
        if(direction)hits.firstElementChild?.focus()
      }catch(e){if(live(ticket)){dialog.close();error(e)}}
    }
    function change(){
      epoch++
      clearTimeout(timer)
      cursors.length=1
      hits.replaceChildren()
      feedback.textContent=''
      newer.disabled=older.disabled=true
      if(query.value.trim())timer=setTimeout(()=>scan(0),180)
    }
    query.oninput=change
    query.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229||e.repeat)return
      if(e.key==='Enter'||e.key==='ArrowDown'){
        e.preventDefault()
        hits.firstElementChild?.focus()
      }
    }
    dialog.addEventListener('close',()=>{if(!dialog.open||!query.isConnected){clearTimeout(timer);epoch++}},{once:true})
    change()
    query.focus()
  }
  function threadOptions(){
    const t=state.current
    modal(tr('Chat options','خيارات المحادثة'))
    const input=field(tr('Conversation name','اسم المحادثة'),'input','chatRename',t.title,200)
    button(dialog,'chatFind',()=>{dialog.close();findTurns()},'',tr('Find in this chat','بحث في هذه المحادثة'),'search')
    const perform=cmd=>{dialog.close();act(cmd)}
    const rename=button(dialog,'chatRenameSave',()=>{if(input.value.trim())perform({op:'rename',title:input.value})},'z-primary',tr('Rename','إعادة تسمية'),'edit')
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)rename.click()}
    button(dialog,'chatPin',()=>perform({op:'pin'}),'',t.pinned?tr('Unpin','إلغاء التثبيت'):tr('Pin','تثبيت'),'pin')
    button(dialog,'chatArchive',()=>perform({op:'archive'}),'',t.archived?tr('Unarchive','إلغاء الأرشفة'):tr('Archive','أرشفة'),'archive')
    button(dialog,'chatTransfer',()=>{
      dialog.close()
      modal(tr('Transfer chat','نقل المحادثة'),'chatTransferClose')
      add(dialog,'p','','',tr('Test data only. JSON includes the entire conversation and draft in plain text. Review before copying. Limits are 4 MiB and 10,000 messages.','بيانات تجريبية فقط. يتضمن ملف JSON كامل المحادثة والمسودة بنص واضح. راجعه قبل النسخ. الحد ٤ ميبيبايت و١٠ آلاف رسالة.'))
      const area=field(tr('Paste a trusted ZeBot chat or export this one','الصق محادثة موثوقة أو صدّر المحادثة الحالية'),'textarea','chatTransferData','',4194304)
      area.rows=7
      const note=add(dialog,'p','chatTransferNote')
      note.setAttribute('role','status')
      const actions=add(dialog,'div','','z-row')
      async function file(save){
        const value=area.value
        dialog.inert=true
        try{
          await flush()
          const result=await api.run({op:save?'saveChatFile':'openChatFile',id:t.id,revision:state.revision,
            ...(save?{preview:value}:{})})
          if(!dialog.open||!area.isConnected||result.cancelled)return
          if(save){
            note.textContent=tr('Saved and checked the new file.','تم حفظ الملف الجديد والتحقق منه.')
          }else{
            area.value=result.data
            area.oninput()
            note.textContent=!available?tr('Choose a connected model before importing.','اختر نموذجًا متصلًا قبل الاستيراد.'):tr('Review this file before importing.','راجع هذا الملف قبل الاستيراد.')
          }
        }catch{note.textContent=save?tr('Could not confirm save. Check the selected folder for plain text copies before retrying. Use a new name on local storage.','تعذّر تأكيد الحفظ. تحقق من النسخ النصية بالمجلد قبل المحاولة باسم جديد على الجهاز.'):
          tr('Cannot open this file. Check the chat format, size and contents.','لا يمكن فتح الملف. تحقق من التنسيق والحجم والمحتوى.')}
        finally{dialog.inert=false}
      }
      const openFile=button(actions,'chatOpenFile',()=>file(false),'',tr('Open JSON','فتح JSON'))
      const saveFile=button(actions,'chatSaveFile',()=>file(true),'',tr('Save new file','حفظ ملف جديد'))
      saveFile.hidden=true
      const show=button(actions,'chatExport',async()=>{
        openFile.disabled=show.disabled=area.disabled=true
        try{
          await flush()
          const result=await api.run({op:'export',id:t.id,revision:state.revision})
          if(!area.isConnected||!dialog.open)return
          area.value=result.data
          area.readOnly=true
          openFile.hidden=true
          saveFile.hidden=false
          copyButton(actions,result.data)
          note.textContent=tr('Export ready. Copy only to a trusted location.','التصدير جاهز. انسخ إلى مكان موثوق فقط.')
        }catch{
          note.textContent=tr('Export failed. Check size and sensitive content.','تعذّر التصدير. تحقق من الحجم والمحتوى الحساس.')
          openFile.disabled=show.disabled=false
        }finally{area.disabled=false}
      },'',tr('Export this chat','تصدير هذه المحادثة'))
      const restore=button(dialog,'chatImport',()=>perform({op:'import',id:t.id,data:area.value}),'z-primary',
        tr('Import into a new chat with ','استيراد إلى محادثة جديدة مع ')+t.name)
      restore.disabled=true
      const available=!!t.model&&!t.disconnected
      if(!available)note.textContent=tr('Choose a connected model before importing.','اختر نموذجًا متصلًا قبل الاستيراد.')
      area.oninput=()=>{restore.disabled=!available||!area.value.trim();openFile.disabled=show.disabled=!!area.value}
      add(dialog,'small','','',tr('Nothing is sent on import. History available to the local model on future messages · ',
        'لا يتم الإرسال عند الاستيراد. السجل المتاح للنموذج المحلي في الرسائل اللاحقة · ')+historyLabel(t.bot.historyPairs)+' · '+t.model)
    },'',tr('Import or export chat','استيراد أو تصدير المحادثة'))
    button(dialog,'chatDelete',()=>{
      dialog.close()
      modal(tr('Delete chat?','حذف المحادثة؟'))
      add(dialog,'p','','',tr('All messages, the draft and any task history will be removed permanently.','ستُحذف كل الرسائل والمسودة وسجل المهمة نهائيًا.'))
      button(dialog,'chatDeleteConfirm',()=>perform({op:'delete'}),'z-danger',tr('Delete permanently','حذف نهائي'),'trash')
    },'z-danger',tr('Delete chat','حذف المحادثة'),'trash')
    input.select()
  }
  function edit(index){
    const source=state,turn=source.offset+index,expected=source.messages[index].content
    modal(tr('Edit in a new chat','تعديل في محادثة جديدة'),'chatEditClose')
    const text=field(tr('Your original chat will be kept.','ستبقى المحادثة الأصلية محفوظة.'),'textarea','chatEdit',expected,32768)
    const notice=add(dialog,'p')
    notice.setAttribute('role','status')
    const actions=add(dialog,'div','','studio-actions')
    const save=button(actions,'chatSaveEdit',()=>commit(false),'',tr('Save as draft','حفظ كمسودة'))
    const resend=button(actions,'chatResend',()=>commit(true),'z-primary',tr('Send edit','إرسال التعديل'),'send')
    const close=$('chatEditClose')
    const maySend=!source.current.disabled&&!source.current.disconnected&&!!source.current.bot.model
    function available(){
      save.disabled=!text.value.trim()||source!==state
      resend.disabled=save.disabled||!maySend
    }
    text.oninput=available
    available()
    async function commit(send){
      if(save.disabled||(send&&resend.disabled)||source!==state)return
      const value=text.value
      const hold=e=>e.preventDefault()
      dialog.addEventListener('cancel',hold)
      close.disabled=save.disabled=resend.disabled=text.readOnly=true
      notice.textContent=tr('Saving the new draft…','جارٍ حفظ المسودة الجديدة…')
      const ok=await act({op:'branchDraft',id:source.current.id,index:turn,expected,text:value})
      dialog.removeEventListener('cancel',hold)
      close.disabled=text.readOnly=false
      if(!ok){
        notice.textContent=tr('Save not confirmed. Copy your edit before closing. Reload and check the conversation list before trying again.',
          'تعذر تأكيد الحفظ. انسخ التعديل قبل الإغلاق. أعد التحميل وتحقق من قائمة المحادثات قبل المحاولة مجددًا.')
        text.oninput=null
        text.focus()
        return
      }
      if(!text.isConnected||!dialog.open)return
      dialog.close()
      prompt.focus()
      if(send&&state.draft===value&&prompt.value===value)void act({op:'start',text:value})
    }
    text.focus()
  }
  function copyButton(parent,text){
    const b=button(parent,'',async()=>{
      try{
        await navigator.clipboard.writeText(text)
        label(b,tr('Copied','تم النسخ'))
      }catch{label(b,tr('Copy failed','تعذّر النسخ'))}
      setTimeout(()=>label(b,tr('Copy','نسخ'),'copy',true),1600)
    },'z-icon',tr('Copy','نسخ'),'copy',true)
  }
  function markdown(parent,text){
    // Bound DOM creation for unusually long or heavily formatted replies.
    if(text.length>100000||(text.match(/[\n*`]/g)?.length??0)>3000){
      parent.dir='auto'
      parent.classList.add('z-plain')
      parent.textContent=text
      return
    }
    const parts=text.split(/^```/m)
    for(let k=0;k<parts.length;k++){
      const part=parts[k]
      if(k%2){
        const box=add(parent,'div','','z-code')
        box.dir='ltr'
        const head=add(box,'div','','z-row')
        const first=part.indexOf('\n'),code=first<0?part:part.slice(first+1)
        add(head,'bdi','','',first<0?'':part.slice(0,first).slice(0,50))
        copyButton(head,code)
        add(add(box,'pre'),'code','','',code)
        continue
      }
      const lines=part.trim().split(/\n/)
      for(const line of lines){
        const lead=line.match(/^(#{1,6} |[-*] |> )/)
        const block=add(parent,'div','',lead?.[1].startsWith('#')?'z-heading':lead?.[1]==='> '?'z-quote':'')
        block.dir='auto'
        if(lead&&/[-*]/.test(lead[1]))block.append('• ')
        const body=lead?line.slice(lead[0].length):line
        for(const token of body.split(/(\x60[^\x60]+\x60|\*\*[^*]+\*\*)/g)){
          if(token.startsWith('**')&&token.endsWith('**')&&token.length>4)add(block,'strong','','',token.slice(2,-2))
          else if(token.startsWith('`')&&token.endsWith('`')&&token.length>2)add(block,'code','','',token.slice(1,-1))
          else block.append(token)
        }
        if(!line)block.className='z-space'
      }
    }
  }
  function transcript(){
    messages.replaceChildren()
    if(state.offset>0&&!state.running){
      const older=button(messages,'chatOlder',async()=>{
        const source=state
        older.disabled=true
        try{
          await flush()
          if(source!==state||busy)return
          const page=await api.run({op:'older',before:source.offset,id:source.current.id,revision:source.revision})
          if(source!==state||busy||!older.isConnected||dialog.open)return
          // Use the same bounded window as a search jump. Keep the newest
          // cursor so paging never grows the DOM or loses the return path.
          source.lastSeq??=source.offset+source.messages.length
          source.messages=page.messages
          source.offset=page.offset
          transcript()
          controls()
          scroll.scrollTop=scroll.scrollHeight
          const last=messages.querySelector('article:last-of-type')
          if(last){last.tabIndex=-1;last.focus({preventScroll:true})}
        }catch(e){if(source===state)error(e)}
        finally{older.disabled=false}
      },'z-mutate',tr('Load earlier messages','تحميل الرسائل السابقة'))
    }
    let lastUser=-1
    for(const [index,msg] of state.messages.entries()){
      const user=msg.role==='user'
      if(user)lastUser=index
      const row=add(messages,'article','',user?'z-user':'z-bot')
      const heading=add(row,'strong','','',user?tr('You','أنت'):state.current.bot.name)
      if(msg.imported)heading.textContent=user?tr('Imported question','سؤال مستورد'):tr('Imported reply','رد مستورد')
      if(msg.interrupted)heading.append(tr(' · Interrupted',' · انقطع الرد'))
      const body=add(row,'div','','z-content')
      if(user){body.dir='auto';body.textContent=msg.content}
      else markdown(body,msg.content)
      if(!user&&msg.netConflict){
        const warning=add(row,'aside','','z-checked')
        add(warning,'strong','','',tr('Check this reply against the verified net total','قارن هذا الرد بالصافي المتحقق منه'))
        add(warning,'bdi','','','SAR '+msg.netConflict).dir='ltr'
      }
      if(!user&&msg.reference){
        const card=add(row,'aside','','z-reference')
        add(card,'strong','','',tr('Matching lines in your message','سطور مطابقة في رسالتك'))
        if(msg.reference.identifier){
          const exact=add(card,'div','','z-quoted-id',tr('Exact value in quoted text · ','القيمة الحرفية في النص المقتبس · '))
          add(exact,'bdi','','',msg.reference.identifier).dir='ltr'
        }
        for(const {name,line,text} of msg.reference.passages){
          add(card,'small','','',name+' · '+line).dir='auto'
          add(card,'div','','',text).dir='auto'
        }
        if(msg.reference.missing)add(card,'strong','','z-mismatch',tr('Check the numbers. Some do not appear in these lines.','تحقّق من الأرقام. بعضها لا يظهر في هذه السطور.'))
      }
      if(user&&msg.checked){
        const card=add(row,'aside','','z-checked')
        const amount=new Intl.NumberFormat(tr('en','ar'),{style:'currency',currency:'SAR'}).format(msg.checked.minor/100)
        add(card,'strong','','',tr('Verified sample total','إجمالي العينة المتحقق منه')+' · '+amount)
        add(card,'small','','',msg.checked.fixture+' · '+tr('Calculated locally. Model answers can differ.','حساب محلي. قد تختلف إجابة النموذج.'))
      }
      const actions=add(row,'div','','z-actions')
      copyButton(actions,msg.content)
      if(user)button(actions,'',()=>edit(index),'z-icon z-mutate z-edit',tr('Edit in a new chat','تعديل في محادثة جديدة'),'edit',true)
      if(lastUser>=0&&(!user||index===state.messages.length-1)){
        const target=lastUser
        button(actions,'',()=>act({op:'retry',index:state.offset+target}),'z-mutate z-retry',tr('Retry in new chat','إعادة المحاولة في محادثة جديدة'),'retry')
      }
    }
    const shown=state.offset+state.messages.length
    if(!state.running&&shown<state.lastSeq){
      const source=state
      const row=add(messages,'div','chatPageControls','studio-actions')
      const newer=button(row,'chatNewer',()=>move(Math.min(source.lastSeq,shown+50)),'z-mutate',tr('Newer messages','رسائل أحدث'))
      const latest=button(row,'chatLatest',()=>move(source.lastSeq),'z-mutate',tr('Latest messages','أحدث الرسائل'))
      async function move(before){
        newer.disabled=latest.disabled=true
        try{
          await flush()
          if(source!==state||busy||!row.isConnected)return
          const page=await api.run({op:'older',before,id:source.current.id,revision:source.revision})
          if(source!==state||busy||!row.isConnected||dialog.open)return
          source.messages=page.messages
          source.offset=page.offset
          transcript()
          controls()
          if(before===source.lastSeq)prompt.focus()
          else{
            const first=messages.querySelector('article')
            first.tabIndex=-1
            first.focus()
            first.scrollIntoView({block:'start'})
          }
        }catch(e){if(source===state)error(e)}
        finally{newer.disabled=latest.disabled=false}
      }
    }
    stream=null
    if(state.running){
      const row=add(messages,'article','','z-bot')
      add(row,'strong','','',state.current.bot.name)
      stream=add(row,'div','chatStream','z-content',partial)
      stream.dir='auto'
    }
    end()
  }
  function end(){
    scroll.scrollTop=scroll.scrollHeight
    jump.hidden=true
  }
  scroll.onscroll=()=>{jump.hidden=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<60}
  function controls(){
    const locked=busy||!state||state.running
    for(const b of [start,botNew,more,model,...chat.querySelectorAll('#chatSetup,#chatBots button,#chatThreads button,.z-mutate,.z-choices button')])b.disabled=locked
    if(state?.review?.pending)for(const b of messages.querySelectorAll('.z-edit,.z-retry'))b.disabled=true
    followUps.disabled=busy||!state?.current||!!state?.running
    connections.disabled=!state?.current
    prompt.disabled=locked
    send.hidden=!!state?.running
    stop.hidden=!state?.running
    send.disabled=locked||!!state?.review?.pending||!!state?.current.disabled||!!state?.current.disconnected||(!prompt.value.trim()&&!!state?.current.bot.model)
    stop.disabled=busy
    status.textContent=state?.running?tr('Responding…','جارٍ الرد…'):busy?tr('Working…','جارٍ التنفيذ…'):''
    if(state&&!state.current.bot.model)label(send,tr('Choose model','اختيار نموذج'),'settings',true)
  }
  function error(reason){
    problem.replaceChildren()
    if(!reason)return
    if(['STALE','OFFLINE','DENIED'].includes(reason.message??reason)){
      add(problem,'span','','',tr('Session changed. Reload before continuing. Copy any unsaved draft first.','تغيرت الجلسة. انسخ أي مسودة غير محفوظة ثم أعد التحميل.'))
      button(problem,'',()=>location.reload(),'',tr('Reload','إعادة تحميل'))
      return
    }
    const code=reason.message??reason
    if(code==='TEAM_ACTIVE')add(problem,'span','','',tr('Stop the active team task before pausing a bot.','أوقف مهمة الفريق قبل إيقاف مساعد.'))
    else if(code==='TRANSFER')add(problem,'span','','',tr('Import failed. Check the format, size and sensitive content.','تعذر الاستيراد. تحقق من التنسيق والحجم والمحتوى الحساس.'))
    else if(code==='BUDGET')add(problem,'span','','',tr('Daily local limit reached. Unresolved requests still count after midnight UTC.','بلغت الحد المحلي اليومي. تظل الطلبات المعلقة محسوبة بعد منتصف الليل بالتوقيت العالمي.'))
    else if(code==='MODEL_UNAVAILABLE')add(problem,'span','','',tr('The selected model is unavailable. Check the server and find models again.','النموذج المحدد غير متاح. تحقق من الخادم ثم ابحث عن النماذج مجددًا.'))
    else if(code==='TIMEOUT')add(problem,'span','','',tr('The local server took too long. Retry when ready.','استغرق الخادم المحلي وقتًا طويلًا. أعد المحاولة عندما يكون جاهزًا.'))
    else add(problem,'span','','',tr('Could not complete this request. Check the local server and selected model.','تعذّر إكمال الطلب. تحقّق من الخادم المحلي والنموذج المحدد.'))
    if(state&&!state.running)button(problem,'',()=>setup('configure'),'',tr('Model settings','إعدادات النموذج'))
    else button(problem,'',()=>act({op:'state'}),'',tr('Reload','إعادة تحميل'))
  }
  function changed(){
    dirty=true
    clearTimeout(timer)
    timer=setTimeout(()=>flush().catch(error),240)
    controls()
  }
  async function flush(){
    clearTimeout(timer)
    if(!dirty)return saving
    const text=prompt.value
    dirty=false
    const source=state
    saving=saving.catch(()=>{}).then(async()=>{
      if(source!==state)throw Error('STALE')
      const result=await api.run({op:'draft',text,revision:source.revision})
      if(source===state)source.revision=result.revision
    }).catch(e=>{if(source===state)dirty=true;throw e})
    return saving
  }
  let generation=0
  function load(next){
    state=next
    archived=state.current.archived
    dirty=false
    prompt.value=state.draft
    render()
  }
  async function act(command){
    if(busy||state?.running&&!['stop','state'].includes(command.op))return
    busy=true
    const token=++generation
    error(null)
    controls()
    try{
      if(command.op!=='state'){await checkpoint;await flush()}
      if(command.op!=='stop')partial=''
      const next=await api.run({...command,revision:state?.revision})
      if(token!==generation)return
      if(command.op!=='state')search.value=''
      load(next)
      if(narrow.matches)toggleSide(false)
      return true
    }catch(e){if(token===generation&&command.op!=='followUp')error(command.op==='import'&&String(e).includes('INVALID_REQUEST')?'TRANSFER':e)}
    finally{
      busy=false
      controls()
      if(!chat.hidden&&!dialog.open)(state?.running?stop:prompt).focus()
    }
  }
  function submit(){
    if(state.review?.pending)return chat.querySelector('#chatDocuments').click()
    if(state.current.disabled)return
    if(state.current.disconnected||!state.current.bot.model)return setup('configure')
    if(prompt.value.trim())act({op:'start',text:prompt.value})
  }
  prompt.maxLength=32768
  prompt.oninput=changed
  prompt.onblur=()=>{if(dirty)flush().catch(error)}
  prompt.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&!e.repeat){
      e.preventDefault()
      submit()
    }
  }
  window.addEventListener('keydown',e=>{
    if(chat.hidden||e.isComposing||e.keyCode===229)return
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.code==='KeyF'){
      e.preventDefault()
      e.stopPropagation()
      if(!e.repeat)findTurns()
      return
    }
    if((e.ctrlKey||e.metaKey)&&e.shiftKey&&!e.altKey&&e.code==='KeyP'){
      e.preventDefault()
      e.stopPropagation()
      if(!e.repeat)openActions()
      return
    }
    if((e.ctrlKey||e.metaKey)&&['KeyK','KeyN'].includes(e.code)){
      e.preventDefault()
      e.stopPropagation()
      if(dialog.open||e.repeat)return
      if(e.code==='KeyK'){toggleSide(true);search.focus()}
      else start.click()
    }
    if(e.key==='Escape'&&!dialog.open){
      if(narrow.matches&&!sidebar.hidden)toggleSide(false)
      else if(state?.running)stop.click()
    }
  },true)
  api.listen(event=>{
    if(event.error==='OFFLINE'){generation++;error(event.error);return}
    if(typeof event.delta==='string'){
      partial+=event.delta
      if(stream){stream.append(event.delta);if(jump.hidden)end()}
    }else if(event.state){
      generation++
      partial=''
      load(event.state)
      error(event.error)
      if(!chat.hidden&&!dialog.open&&!busy)prompt.focus()
    }
  })
  const scoped=op=>async command=>{
    const source=state
    await flush()
    if(!source||source!==state)throw Error('STALE')
    return api.run({op,command,revision:source.revision})
  }
  // Serialize document checkpoints behind any outstanding draft flush.
  // Keep the chat owner revision in sync even when the dialog closes.
  let checkpoint=Promise.resolve()
  function review(source,command){
    const task=checkpoint.then(async()=>{
      if(source!==state||busy||state.running)throw Error('STALE')
      await flush()
      if(source!==state||busy||state.running)throw Error('STALE')
      const {seq,pending}=source.review
      const next=await api.run({...command,op:'review',id:source.current.id,seq,
        handle:pending?.handle,revision:source.revision})
      if(source!==state)throw Error('STALE')
      source.revision=next.revision
      source.review=next.review
      if(next.draft!==undefined){
        source.draft=next.draft
        prompt.value=next.draft
      }
      documents.refresh()
      controls()
      return command.action==='compare'?next.comparison:command.action==='research'?next.research:next.review
    })
    checkpoint=task.catch(()=>{})
    return task
  }
  const context={chat,review,prepare:flush,appendDraft,sidebar,dialog,modal,button,add,field,tr,getState:()=>state,act,render,
    api:{...api,memoryFile:op=>scoped(op)(),devices:scoped('devices'),team:scoped('team'),memory:scoped('memory')}}
  studio=window.installStudio(context)
  documents=window.installDocuments(context)
  render()
  act({op:'state'})
})()
