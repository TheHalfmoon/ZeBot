// OpenWorker O01 Composer via labs/owner-spike/ui/view.tsx. Retain IME handling.
// MIT Copyright (c) 2024 Andrew Ng. See labs/owner-spike/ui/notices/OpenWorker-LICENSE.txt.
const byId=id=>document.getElementById(id)
const output=document.querySelector('output')
const labels={
  en:{locale:'العربية',tag:'Local workspace',heading:'Invoice report',intro:'Check the net amount after discounts. This sample stays on your computer.',
    fixture:'Synthetic file',dateLabel:'Report date',slotLabel:'Report number',prepare:'Preview',save:'Save report',cancel:'Cancel',
    open:'Open saved report',recover:'Recover',hint:'To reopen a report, use the same language, date and number. After a cancellation, choose a new number.',
    empty:'Preview the calculation before saving.',busy:'Checking the local report…',error:'No confirmed result. Check the date and report number. For interrupted saves, use Recover.'},
  ar:{locale:'English',tag:'مساحة العمل المحلية',heading:'تقرير الفواتير',intro:'راجِع الصافي بعد الخصم. تبقى بيانات المثال على جهازك.',
    fixture:'ملف تجريبي',dateLabel:'تاريخ التقرير',slotLabel:'رقم التقرير',prepare:'معاينة',save:'حفظ التقرير',cancel:'إلغاء',
    open:'فتح تقرير محفوظ',recover:'استرداد',hint:'لفتح التقرير استخدم اللغة والتاريخ والرقم نفسها. بعد الإلغاء اختر رقمًا جديدًا.',
    empty:'راجِع الحساب قبل الحفظ.',busy:'جارٍ التحقق من التقرير المحلي…',error:'لم نتمكن من تأكيد النتيجة. تحقق من التاريخ والرقم، واستخدم الاسترداد إذا انقطع الحفظ.'}
}
let lang='en',prepared=false,busy=false
const today=new Date()
byId('date').value=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10)
function controls(){
  document.body.ariaBusy=String(busy)
  for(const el of document.querySelectorAll('button,input'))el.disabled=busy
  for(const id of ['save','cancel'])byId(id).disabled=busy||!prepared
}
function reset(){
  prepared=false
  document.documentElement.lang=lang
  document.documentElement.dir=lang==='ar'?'rtl':'ltr'
  for(const [id,text] of Object.entries(labels[lang]))if(byId(id))byId(id).textContent=text
  output.className=''
  output.textContent=labels[lang].empty
  controls()
}
async function send(action){
  if(busy||!byId('date').reportValidity()||!byId('slot').reportValidity())return
  busy=true
  controls()
  output.textContent=labels[lang].busy
  const result=await window.localReport.run(action,lang,byId('date').value,byId('slot').value).catch(()=>null)
  output.className=result?'':'error'
  output.textContent=result||labels[lang].error
  prepared=!!result&&action==='prepare'
  busy=false
  controls()
}
for(const action of ['prepare','save','cancel','open','recover'])byId(action).onclick=()=>send(action)
byId('locale').onclick=()=>{lang=lang==='en'?'ar':'en';reset()}
for(const input of document.querySelectorAll('input')){
  input.oninput=reset
  input.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return
    if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send('prepare')}
  }
}
reset()
