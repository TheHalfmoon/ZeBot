import {createInterface} from 'node:readline'
import {SimulatedDevices} from './simulator.ts'

const help={
  en:`ZeBot · Simulated devices only · This session clears on exit
pair NAME        Register with no permissions
list             Inspect IDs, fingerprints and permissions
allow ID SCOPE   Grant one permission
deny ID SCOPE    Remove one permission
try ID SCOPE     Test a signed request
revoke ID        Remove a device and its permissions
status reads simulated state. bell increments a local counter.
Example: pair Desk → allow 1 bell → try 1 bell
ar / en          Change language       exit   Close`,
  ar:`زي بوت · أجهزة محاكاة فقط · تُمسح الجلسة عند الخروج
اقتران اسم        تسجيل جهاز دون أذونات
عرض               عرض المعرّفات والبصمات والأذونات
سماح رقم إذن      منح إذن واحد
منع رقم إذن       إزالة إذن واحد
اختبر رقم إذن     تجربة طلب موقّع
إلغاء رقم         إزالة الجهاز وأذوناته
status لقراءة حالة المحاكاة وbell لزيادة عداد محلي
مثال: اقتران مكتب ← سماح 1 bell ← اختبر 1 bell
ar / en           تغيير اللغة          خروج     إنهاء`
}
const aliases=new Map([['اقتران','pair'],['عرض','list'],['سماح','allow'],['منع','deny'],
  ['اختبر','try'],['إلغاء','revoke'],['خروج','exit']])

if(import.meta.main){
  const preview=process.argv[3]==="--preview"
  const sim=preview?await SimulatedDevices.withPreview():new SimulatedDevices()
  let ar=process.argv[2]==='ar'
  const instructions=()=>console.log(ar?help.ar:help.en,preview?(ar?"\npreview لمعاينة تقرير تجريبي دون حفظ":"\npreview reads report-01 without saving"):"")
  const print=(row:ReturnType<SimulatedDevices['register']>)=>{
    console.log('#'+row.id,'·',row.name,'·',row.fingerprint,'·',ar?'الأذونات':'Permissions',
      row.permissions.join(', ')||(ar?'لا شيء':'none'),'·',ar?'الرنات':'Bells',row.bells)
  }
  const lines=createInterface({input:process.stdin,output:process.stdout,crlfDelay:Infinity})
  instructions()
  try{
    for await(const line of lines){
      const [raw='',...args]=line.trim().split(/\s+/u)
      const command=aliases.get(raw)??raw
      const [id='',permission='']=args
      try{
        if(!args.length && command==='exit') break
        if(!args.length && (command==='ar'||command==='en')){ar=command==='ar';instructions()}
        else if(!args.length && command==='list'){
          const rows=sim.list()
          if(!rows.length) console.log(ar?'لا أجهزة مقترنة':'No devices paired')
          rows.forEach(print)
        }else if(command==='pair') print(sim.register(args.join(' ')))
        else if(args.length===2 && (command==='allow'||command==='deny')) print(sim.consent(id,permission,command==='allow'))
        else if(args.length===2 && command==='try') {
          const row=sim.probe(id,permission)
          print(row)
          if(row.preview) console.log(ar? "معاينة فقط":"Preview only",row.preview.display)
        }
        else if(args.length===1 && command==='revoke'){
          sim.revoke(id)
          console.log(ar?'أُلغي الاقتران':'Revoked','#'+id)
        }else instructions()
      }catch(error){
        if(error instanceof Error && error.message==='dispatch denied')
          console.log(ar?'الإذن مرفوض':'Permission denied')
        else console.log(ar?'تعذّر التنفيذ. تحقق من الاسم والرقم والإذن.':'Action failed. Check the name, ID and permission.')
      }
    }
  }finally{lines.close();sim.close()}
}
