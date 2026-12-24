// OpenWorker O01 Composer via labs/owner-spike/ui/view.tsx. Retain IME handling.
// MIT Copyright (c) 2024 Andrew Ng. See labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt.
const byId=id=>document.getElementById(id)
const output=document.querySelector('output')
const labels={
  en:{activity:'History',activityTitle:'Report history',exitHistory:'Close',findReport:'Search recent activity',
    recent:'Up to 50 recent actions · newest first',noReports:'No report activity yet.',otherSample:'Select this sample first to reopen.',
    timelineLabels:{prepare:'Previewed',pause:'Paused',resume:'Resumed',approve:'Approved and verified',save:'Saved and verified',cancel:'Cancelled'},
    pendingList:'Pending reports',tasksTitle:'Pending reports',exitTasks:'Close',none:'No pending reports for this sample.',pick:'Select a report to review it again.',commands:'Actions',dismiss:'Close',noMatch:'No matching actions',find:'Find an action',decisionTitle:'Review this save',review:'Details',closeReview:'Close',approve:'Approve once',pause:'Pause',resume:'Resume',
    pending:'Waiting for your decision',paused:'Paused · Nothing will be saved',fields:['Action','Account','Destination','Expires','Revision','Operation ID'],locale:'العربية',tag:'On this device',heading:'Invoice review',intro:'Check each discount and the final amount before saving a local report.',
    details:'Report details',resultLabel:'Calculation',fixture:'Test invoice',choose:'Choose file',reset:'Use original sample',
    consent:'Choose one approved sample (report-01, 02 or 03). ZeBot reads only the selected file.',
    dateLabel:'Report date',slotLabel:'Report number',prepare:'Preview report',save:'Save report',cancel:'Cancel',
    open:'Open saved report',recover:'Recover',hint:'Use the same file, language, date and number to reopen. If a save was interrupted, choose Recover.',
    restriction:'Local calculation · No AI model or upload · Test files only',
    empty:'Preview to see the invoice breakdown.',busy:'Checking the local report…',error:'Could not verify this report. Check the file, date and number. Use a new number after cancellation. If the session expired, restart ZeBot and choose Recover.',
    invalid:'Choose an unchanged report sample. Your previous selection is still active.',cancelled:'Request cancelled. Choose a new number to start again.',
    prepared:'Net amount · Preview',verified:'Net amount · Verified',invoice:'Invoice',net:'Net',gross:'Gross',discount:'Discount',
    receipt:'Receipt',terms:'Amounts in SAR. Each row comes from the corresponding invoice in the selected file.',
    dark:'Use dark theme',light:'Use light theme'},
  ar:{activity:'السجل',activityTitle:'سجل التقارير',exitHistory:'إغلاق',findReport:'بحث في النشاط الأخير',
    recent:'آخر ٥٠ إجراءً كحد أقصى · الأحدث أولًا',noReports:'لا توجد تقارير بعد.',otherSample:'اختر هذه العينة أولًا لإعادة الفتح.',
    timelineLabels:{prepare:'تمت المعاينة',pause:'متوقف مؤقتًا',resume:'تم الاستئناف',approve:'تمت الموافقة والتحقق',save:'تم الحفظ والتحقق',cancel:'تم الإلغاء'},
    pendingList:'تقارير معلّقة',tasksTitle:'تقارير معلّقة',exitTasks:'إغلاق',none:'لا توجد تقارير معلّقة لهذه العينة.',pick:'اختر تقريرًا لمراجعته مجددًا.',commands:'إجراءات',dismiss:'إغلاق',noMatch:'لا توجد إجراءات مطابقة',find:'ابحث عن إجراء',decisionTitle:'مراجعة الحفظ',review:'التفاصيل',closeReview:'إغلاق',approve:'موافقة لمرة واحدة',pause:'إيقاف مؤقت',resume:'استئناف',
    pending:'بانتظار قرارك',paused:'متوقف مؤقتاً · لن يتم الحفظ',fields:['الإجراء','الحساب','الوجهة','تنتهي المهلة','المراجعة','معرّف العملية'],locale:'English',tag:'على هذا الجهاز',heading:'مراجعة الفواتير',intro:'راجِع الخصومات والمبلغ النهائي قبل حفظ التقرير على جهازك.',
    details:'تفاصيل التقرير',resultLabel:'نتيجة الحساب',fixture:'فاتورة تجريبية',choose:'اختيار ملف',reset:'استخدام المثال الأصلي',
    consent:'اختر مثالاً معتمداً من الملفات 01 أو 02 أو 03. يقرأ زيبوت الملف المحدد فقط.',
    dateLabel:'تاريخ التقرير',slotLabel:'رقم التقرير',prepare:'معاينة التقرير',save:'حفظ التقرير',cancel:'إلغاء',
    open:'فتح تقرير محفوظ',recover:'استرداد',hint:'لفتح التقرير اختر الملف واللغة والتاريخ والرقم نفسها. إذا انقطع الحفظ، اختر استرداد.',
    restriction:'حساب محلي · دون نموذج ذكاء اصطناعي أو رفع ملفات · ملفات تجريبية فقط',
    empty:'اختر المعاينة لعرض تفاصيل الفواتير.',busy:'جارٍ التحقق من التقرير المحلي…',error:'تعذّر التحقق من التقرير. راجِع الملف والتاريخ والرقم. بعد الإلغاء اختر رقماً جديداً. عند انتهاء الجلسة أعد تشغيل زيبوت واختر استرداد.',
    invalid:'اختر ملفاً تجريبياً دون تعديلات. لم يتغيّر اختيارك السابق.',cancelled:'أُلغي الطلب. اختر رقماً جديداً للبدء من جديد.',
    prepared:'صافي المبلغ · معاينة',verified:'صافي المبلغ · تم التحقق',invoice:'الفاتورة',net:'الصافي',gross:'الإجمالي',discount:'الخصم',
    receipt:'الإيصال',terms:'المبالغ بالريال السعودي. يطابق كل صف فاتورة في الملف المحدد.',
    dark:'استخدام المظهر الداكن',light:'استخدام المظهر الفاتح'}
}
let lang='en',busy=false,reviewKey
const today=new Date()
byId('date').value=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10)
function theme(dark){
  document.documentElement.classList.toggle('dark',dark)
  byId('theme').ariaLabel=byId('theme').title=labels[lang][dark?'light':'dark']
}
byId('theme').onclick=()=>theme(!document.documentElement.classList.contains('dark'))
theme(matchMedia('(prefers-color-scheme: dark)').matches)
function controls(state){
  busy=state
  document.body.ariaBusy=String(busy)
  for(const el of document.querySelectorAll('button,input'))el.disabled=busy
}
function show(message,error=false){
  output.className=error?'error':''
  output.textContent=message
  byId('breakdown').hidden=byId('confirm').hidden=true
  byId('emptyArt').hidden=false
}
function reset(){
  reviewKey=undefined
  document.documentElement.lang=lang
  document.documentElement.dir=lang==='ar'?'rtl':'ltr'
  for(const [id,text] of Object.entries(labels[lang]))if(byId(id))byId(id).textContent=text
  theme(document.documentElement.classList.contains('dark'))
  show(labels[lang].empty)
}
// O02 InboxItemCard and O03 ApprovalCard. Render one parked operation with a single-use approval.
const inbox=byId('inbox')
byId('review').onclick=()=>inbox.showModal()
byId('closeReview').onclick=()=>inbox.close()
function decisionCard(d){
  reviewKey=d.reviewKey
  const t=labels[lang],paused=d.state==='paused'
  const list=byId('ticket')
  list.replaceChildren()
  const action=lang==='ar'?d.effect.replace(/^Save /,'حفظ '):d.effect
  const values=[action,d.account,d.destination,new Date(d.expires).toLocaleTimeString(lang),d.revision,d.digest]
  t.fields.forEach((label,i)=>{
    const name=document.createElement('dt'),value=document.createElement('dd')
    name.textContent=label
    const body=document.createElement(i===5?'code':'bdi')
    body.textContent=values[i]
    value.append(body)
    list.append(name,value)
  })
  byId('decisionStatus').textContent=t[d.state]
  byId('review').textContent=paused?t.resume:t.review
  byId('save').hidden=byId('approve').hidden=byId('pause').hidden=paused
  byId('resume').hidden=!paused
}
function display({state,report,receipt,decision}){
  const t=labels[lang]
  if(decision)decisionCard(decision)
  if(state==='paused'||state==='pending')return
  if(state==='cancelled')return show(t.cancelled)
  show(t[state])
  const amount=document.createElement('strong')
  amount.textContent=report.display
  output.append(amount)
  const body=document.querySelector('tbody')
  body.replaceChildren()
  for(const row of report.citations){
    const tr=body.insertRow()
    tr.title=row.source
    for(const value of [row.invoice,row.gross,row.discount,row.net]){
      const cell=tr.insertCell()
      cell.textContent=typeof value==='number'?(value/100).toFixed(2):value
      if(cell.cellIndex===0){
        const source=document.createElement('small')
        source.dir='ltr'
        source.textContent=row.source
        cell.append(source)
      }
    }
  }
  byId('receipt').textContent=receipt?t.receipt+' · '+receipt.receiptRef:t.terms
  byId('emptyArt').hidden=true
  byId('breakdown').hidden=false
  byId('confirm').hidden=state!=='prepared'
}
async function send(action){
  const choosing=['choose','reset'].includes(action)
  if(busy||(!choosing&&(!byId('date').reportValidity()||!byId('slot').reportValidity())))return
  controls(true)
  const t=labels[lang]
  const previous=output.cloneNode(true)
  if(!inbox.open)output.textContent=t.busy
  try{
    if(choosing){
      const selection=await window.localReport[action]()
      if(selection?.dismissed){output.replaceChildren(...previous.childNodes);return}
      if(!selection?.fixture)throw Error()
      byId('filename').textContent=selection.fixture+'.json'
      byId('reset').hidden=action==='reset'
      reset()
    }else{
      const result=await window.localReport.run(action,lang,byId('date').value,byId('slot').value,['approve','pause','resume','cancel','save'].includes(action)?reviewKey:undefined)
      if(!result)throw Error()
      if(action==='pause'||action==='resume')output.replaceChildren(...previous.childNodes)
      if(action==='approve')inbox.close()
      display(result)
    }
  }catch{inbox.close();show(choosing?t.invalid:t.error,true)}
  finally{
    controls(false)
    if(inbox.open)byId(byId('resume').hidden?'approve':'resume').focus()
    else byId(byId('confirm').hidden?(choosing?'choose':'prepare'):(byId('save').hidden?'review':'save')).focus()
  }
}
for(const action of ['prepare','save','cancel','open','recover','choose','reset','pause','resume','approve'])byId(action).onclick=()=>send(action)
byId('locale').onclick=()=>{lang=lang==='en'?'ar':'en';reset()}
for(const input of document.querySelectorAll('.fields input')){
  input.oninput=reset
  input.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return
    if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send('prepare')}
  }
}
reset()

// Local projection of available controls. No permission, save or approval shortcuts.
const palette=byId('palette'),query=byId('query'),matches=byId('matches')
function filterCommands(){
  matches.replaceChildren()
  const term=query.value.trim().toLocaleLowerCase(lang)
  for(const id of ['choose','prepare','review','pendingList','activity','open','recover','reset','theme','locale']){
    const target=byId(id)
    if(!target.getClientRects().length||target.disabled)continue
    const text=target.title||target.textContent
    if(!text.toLocaleLowerCase(lang).includes(term))continue
    const item=document.createElement('button')
    item.textContent=text
    item.onclick=()=>{
      palette.close()
      if(!busy&&!inbox.open&&target.getClientRects().length)target.click()
    }
    matches.append(item)
  }
  byId('noMatch').hidden=!!matches.childElementCount
}
function openCommands(){
  if(busy||inbox.open||palette.open)return
  query.placeholder=query.ariaLabel=labels[lang].find
  query.value=''
  filterCommands()
  palette.showModal()
  query.focus()
}
byId('commands').onclick=openCommands
byId('dismiss').onclick=()=>palette.close()
query.oninput=filterCommands
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229||e.altKey||e.shiftKey)return
  if(e.ctrlKey||e.metaKey){
    if(e.code==='KeyK'){e.preventDefault();openCommands()}
    return
  }
  if(!palette.open)return
  if(e.target===query&&e.key==='Enter'){
    e.preventDefault()
    matches.firstElementChild?.click()
  }else if(['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault()
    const items=[query,...matches.children]
    const i=items.indexOf(document.activeElement)
    items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
  }
})

// A held key must never activate a newly focused confirmation.
document.addEventListener('keydown',event=>{
  if(event.repeat&&event.key==='Enter'){
    event.preventDefault()
    event.stopImmediatePropagation()
  }
},true)
const tasks=byId('tasks')
byId('exitTasks').onclick=()=>tasks.close()
byId('pendingList').onclick=async()=>{
  if(busy||inbox.open||tasks.open)return
  const t=labels[lang],list=byId('taskRows')
  list.replaceChildren()
  controls(true)
  try{
    const rows=await window.localReport.pending()
    byId('taskInfo').textContent=!rows?t.error:rows.length?t.pick:t.none
    for(const row of rows??[]){
      const item=document.createElement('button')
      item.textContent=[row.date,'#'+row.slot,row.language.toUpperCase(),t[row.state]].join(' · ')
      item.onclick=()=>{
        tasks.close()
        lang=row.language
        byId('date').value=row.date
        byId('slot').value=row.slot
        reset()
        void send('prepare')
      }
      list.append(item)
    }
  }finally{controls(false)}
  tasks.showModal()
}

// OpenWorker O05 ordered activity, scoped to local controlled report observations.
const timeline=byId('timeline'),filterHistory=byId('filterHistory')
byId('exitHistory').onclick=()=>timeline.close()
timeline.onclose=()=>{
  byId('events').replaceChildren()
  filterHistory.oninput=null
  filterHistory.value=''
}
byId('activity').onclick=async()=>{
  if(busy||inbox.open||tasks.open||timeline.open)return
  const t=labels[lang],list=byId('events'),info=byId('activityInfo')
  controls(true)
  let history
  try{history=await window.localReport.history()}catch{history=null}finally{controls(false)}
  const rows=history?.events?.slice().reverse()
  filterHistory.placeholder=filterHistory.ariaLabel=t.findReport
  filterHistory.hidden=!rows?.length
  function render(){
    const term=filterHistory.value.trim().toLocaleLowerCase(lang)
    list.replaceChildren()
    for(const row of rows??[]){
      if(!Object.hasOwn(t.timelineLabels,row.action))continue
      const label=t.timelineLabels[row.action]
      const caption=[row.fixture+'.json',row.date,'#'+row.slot,row.language.toUpperCase()].join(' · ')
      if(!(label+' '+caption).toLocaleLowerCase(lang).includes(term))continue
      const item=document.createElement('li'),details=document.createElement('div')
      const title=document.createElement('strong'),meta=document.createElement('small')
      title.textContent=label
      if(Number.isSafeInteger(row.total)){
        const amount=document.createElement('bdi')
        amount.textContent=new Intl.NumberFormat(lang,{style:'currency',currency:'SAR'}).format(row.total/100)
        title.append(' · ',amount)
      }
      meta.dir='ltr'
      meta.textContent=caption
      details.append(title,meta)
      item.append(details)
      if(row.action==='approve'||row.action==='save'){
        item.className='saved'
        if(byId('filename').textContent===row.fixture+'.json'){
          const reopen=document.createElement('button')
          reopen.textContent=t.open
          reopen.onclick=()=>{
            timeline.close()
            lang=row.language
            byId('date').value=row.date
            byId('slot').value=row.slot
            reset()
            void send('open')
          }
          item.append(reopen)
        }else{
          const note=document.createElement('small')
          note.textContent=t.otherSample
          details.append(note)
        }
      }
      list.append(item)
    }
    info.textContent=!rows?t.error:!rows.length?t.noReports:!list.childElementCount?t.noMatch:t.recent
    list.scrollTop=0
  }
  filterHistory.oninput=render
  render()
  timeline.showModal()
}
