import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {localPhone, balance, reviewChannel,frameReview} from '../apps/mobile/index.ts'
import {verifyReport} from '../packages/report/index.ts'

// Exercise the same statements as Expo SQLite. All files and identities are synthetic.
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'ze-phone-'))
  const path=join(root,'phone.db')
  const connections=[]
  t.after(()=>{
    for(const db of connections)if(db.isOpen)db.close()
    rmSync(root,{recursive:true,force:true,maxRetries:4})
  })
  const key={value:null,active:true}
  function open(profile='offline'){
    const db=new DatabaseSync(path)
    connections.push(db)
    const phone=localPhone({
      execSync:sql=>db.exec(sql),
      getFirstSync:(sql,...args)=>db.prepare(sql).get(...args)??null,
      runSync:(sql,...args)=>db.prepare(sql).run(...args)
    },profile,{active:()=>key.active,nonce:randomUUID,store:value=>{key.value=value},read:()=>key.value})
    return {...phone,close:()=>db.close(),db}
  }
  return Object.assign(open,{path,key})
}

for(const language of ['en','ar'])test('R20-Standalone pasted W06 invoices reopen under only the chosen role '+language,t=>{
  const open=fixture(t)
  for(const n of [1,2,3]){
    const text=readFileSync('fixtures/report-0'+n+'.json','utf8').replace(/\r?\n/g,language==='ar'?'\n':'\r\n')
    const a=open('user'+n)
    a.apply({kind:'role',role:'personal'})
    a.apply({kind:'draft',text})
    a.apply({kind:'attach',language,date:'2028-02-29'})
    const job=a.state().personal.invoice
    assert.equal(job.state,'waiting')
    assert.equal(job.text,text)
    a.apply({kind:'calculate',id:job.id})
    a.close()
    const b=open('user'+n)
    const result=b.state().personal.invoice
    assert.equal(result.state,'verified')
    assert.ok(verifyReport(Buffer.from(text),result.report,{language,date:'2028-02-29'}))
    assert.equal(b.state().ze.invoice,undefined)
    assert.equal(open('other').state().personal.invoice,undefined)
    b.apply({kind:'erase'})
    assert.equal(open('user'+n).state().personal.invoice,undefined)
  }
})
test('R01 stop survives reopening and fences a stale worker. Forged totals and altered sources fail closed',t=>{
  const open=fixture(t),a=open()
  const text=readFileSync('fixtures/report-01.json','utf8')
  const attach={kind:'attach',language:'en',date:'2028-02-29'}
  a.apply({kind:'draft',text:text.replace('500,','501,').replace('7000','7999')})
  assert.throws(()=>a.apply(attach))
  a.apply({kind:'draft',text})
  a.apply(attach)
  const id=a.state().ze.invoice.id
  const stale=open()
  a.apply({kind:'stop',id})
  assert.throws(()=>stale.apply({kind:'calculate',id}))
  const b=open()
  assert.equal(b.state().ze.invoice.state,'stopped')
  assert.throws(()=>b.apply({kind:'calculate',id}))
  b.apply({kind:'draft',text})
  b.apply(attach)
  b.apply({kind:'calculate',id:b.state().ze.invoice.id})
  const forged=b.state()
  forged.ze.invoice.report.total++
  b.db.prepare('UPDATE phone SET body=? WHERE profile=?').run(JSON.stringify(forged),'offline')
  assert.throws(()=>open())
})
test('AV3-19 selected timestamp and permitted crop only, membership change consumes review',()=>{
  let epoch=1
  const frame={ms:1250,pixels:[['#ffffff','#000000'],['#ff0000','#ffaa00']]}
  const reviewer=frameReview(()=>({recipient:'ze',epoch,allowed:epoch!==3}))
  const crop={x:0,y:1,width:1,height:1}
  assert.throws(()=>reviewer.select(frame,{...crop,y:0,width:2,height:2}))
  const old=reviewer.select(frame,crop)
  assert.deepEqual(old.pixels,[['#ff0000']])
  epoch++
  assert.equal(reviewer.confirm(old),null)
  const fresh=reviewer.select(frame,crop)
  const receipt=reviewer.confirm(fresh)
  assert.equal(receipt.ms,1250)
  assert.equal(receipt.recipient,'ze')
  assert.equal(JSON.stringify(receipt).includes('#ffffff'),false)
  assert.equal(reviewer.confirm(fresh),null)
  epoch++
  assert.throws(()=>reviewer.select(frame,crop))
})

test('AW35 explicit Work intent returns a local receipt only after committed pin or unpin',t=>{
  const open=fixture(t),a=open()
  a.apply({kind:'draft',text:'Invoice'})
  a.apply({kind:'save',mode:'note'})
  assert.throws(()=>a.apply({kind:'pin',id:2}))
  assert.equal(a.openPin(2,1),null)
  for(const [revision,pinned] of [[2,true],[3,false]]){
    const intent=a.openPin(2,revision)
    assert.equal(intent.text,'Invoice')
    assert.equal(intent.pinned,pinned)
    assert.equal(open().state().ze.items[0].pinned,!pinned)
    const receipt=a.confirmPin(intent)
    assert.deepEqual(receipt,{profile:'offline',role:'ze',id:2,pinned,scope:'phone',revision:revision+1})
    assert.equal(open().state().ze.items[0].pinned,pinned)
    assert.equal(a.confirmPin(intent),null)
    assert.ok(!JSON.stringify({receipt,intent}).includes(open.key.value))
  }
})

test('AW35 lost key, stale notification, suspended screen and role switch leave no queued pin',t=>{
  for(const fault of ['loss','replace','notice','background','resume','role','stale','copy','restart']){
    const open=fixture(t),a=open()
    a.apply({kind:'draft',text:'Invoice'})
    a.apply({kind:'save',mode:'note'})
    const intent=a.openPin(2,2)
    assert.ok(intent)
    if(fault==='loss')open.key.value=null
    if(fault==='replace')open.key.value=randomUUID()
    if(fault==='notice')a.dismissReview()
    if(fault==='background')open.key.active=false
    if(fault==='resume'){a.dismissReview();a.reload()}
    if(fault==='role')a.apply({kind:'role',role:'personal'})
    if(fault==='stale')open().apply({kind:'draft',text:'Newer draft'})
    if(fault==='copy')assert.equal(a.confirmPin(structuredClone(intent)),null)
    if(fault==='restart'){a.close();assert.equal(open().confirmPin(intent),null)}
    else assert.equal(a.confirmPin(intent),null,fault)
    open.key.active=true
    const b=open()
    assert.equal(b.state().ze.items[0].pinned,false)
    b.apply({kind:'draft',text:'Still usable'})
    b.apply({kind:'save',mode:'note'})
    assert.equal(open().state()[b.state().role].items.at(-1).text,'Still usable')
  }
})

test('PHONE an abrupt exit after a draft correction retains only the owning profile',t=>{
  const open=fixture(t)
  const script=`
    import {DatabaseSync} from 'node:sqlite'
    import {localPhone} from ${JSON.stringify(new URL('../apps/mobile/index.ts',import.meta.url).href)}
    const db=new DatabaseSync(process.argv[1])
    const phone=localPhone({
      execSync:sql=>db.exec(sql),
      getFirstSync:(sql,...args)=>db.prepare(sql).get(...args)??null,
      runSync:(sql,...args)=>db.prepare(sql).run(...args)
    },'offline')
    phone.apply({kind:'role',role:'personal'})
    phone.apply({kind:'draft',text:'May 4'})
    phone.apply({kind:'draft',text:'May 5'})
    process.exit(42)
  `
  const child=spawnSync(process.execPath,['--input-type=module','-e',script,open.path],
    {encoding:'utf8',timeout:15000,windowsHide:true})
  assert.equal(child.status,42,child.stderr)
  assert.equal(open('other').state().personal.draft,'')
  const restored=open().state()
  assert.equal(restored.role,'personal')
  assert.deepEqual(restored.personal,{draft:'May 5',editing:null,items:[]})
})

test('R01 local SAR entries survive process loss, accept Arabic digits and preserve discount signs',t=>{
  const open=fixture(t), phone=open()
  phone.apply({kind:'draft',text:'70 - 5 + 30 = 100'})
  const receipt=phone.apply({kind:'save',mode:'sar'})
  assert.deepEqual(receipt,{profile:'offline',role:'ze',revision:2,mode:'sar',scope:'phone'})
  phone.close()
  const next=open()
  const [entry]=next.state().ze.items
  assert.deepEqual(balance(entry.text),{total:9500,left:500})
  next.apply({kind:'edit',id:entry.id})
  next.apply({kind:'draft',text:'٧٠ − ٥ + ٣٠ + ٨ = ١٠٠'})
  next.apply({kind:'save',mode:'sar'})
  const items=open().state().ze.items
  assert.equal(items.length,1)
  assert.deepEqual(balance(items[0].text),{total:10300,left:-300})
  assert.deepEqual(balance('۰٫۱۰ + ٠٫٢٠ = ٠٫٣٠'),{total:30,left:0})
  assert.deepEqual(balance('70 + 5 + 30 = 100'),{total:10500,left:-500})
  for(const bad of ['70 - -5','١٫٢٣٤','7e3','5 = -2','5 +','10 / 2','1 + 2 = 3 = 4','10 SAR junk'])
    assert.throws(()=>balance(bad))
})

test('PHONE scoped draft, pinned exception, role isolation and stale writer after erasure',t=>{
  const open=fixture(t), a=open()
  a.apply({kind:'draft',text:'Friday except May 1'})
  a.apply({kind:'save',mode:'note'})
  const [entry]=a.state().ze.items
  assert.ok(a.confirmPin(a.openPin(entry.id,a.state().revision)))
  a.apply({kind:'edit',id:entry.id})
  a.apply({kind:'draft',text:'Friday except May 8'})
  a.apply({kind:'role',role:'personal'})
  a.apply({kind:'draft',text:'لا ترسل إلى Sam'})
  a.close()
  const b=open()
  assert.equal(b.state().role,'personal')
  assert.equal(b.state().personal.draft,'لا ترسل إلى Sam')
  assert.equal(open('another').state().personal.draft,'')
  b.apply({kind:'role',role:'ze'})
  assert.equal(b.state().ze.draft,'Friday except May 8')
  b.apply({kind:'save',mode:'note'})
  assert.equal(b.state().ze.items[0].pinned,true)
  assert.equal(b.state().ze.items[0].text,'Friday except May 8')
  const stale=open()
  b.apply({kind:'erase'})
  assert.throws(()=>stale.apply({kind:'save',mode:'note'}),/changed|empty/)
  assert.throws(()=>stale.apply({kind:'draft',text:'resurrect'}),/changed/)
  const restored=open().state()
  assert.deepEqual(restored.ze,{draft:'',editing:null,items:[]})
  assert.equal(restored.personal.draft,'لا ترسل إلى Sam')
})

test('W35 failed save leaves the draft intact and invalid storage is never silently overwritten',t=>{
  const open=fixture(t), phone=open()
  phone.apply({kind:'draft',text:'70 -'})
  assert.throws(()=>phone.apply({kind:'save',mode:'sar'}))
  assert.equal(phone.state().ze.draft,'70 -')
  phone.db.exec('PRAGMA query_only=ON')
  assert.throws(()=>phone.apply({kind:'erase'}))
  assert.equal(phone.state().ze.draft,'70 -')
  const other=open()
  assert.equal(other.state().ze.draft,'70 -')
  other.db.exec("UPDATE phone SET body='{}'")
  assert.throws(()=>open())
})

test('PHONE AW35 changed plan survives restart without carrying confirmation or notification authority',t=>{
  const open=fixture(t),a=open()
  a.apply({kind:'draft',text:'Meet Thursday'})
  a.apply({kind:'save',mode:'note'})
  const id=a.state().ze.items[0].id
  assert.ok(a.confirmPin(a.openPin(id,a.state().revision)))
  a.apply({kind:'edit',id})
  a.apply({kind:'draft',text:'Meet Friday'})
  const before=a.openReview()
  a.close()
  const b=open()
  assert.equal(open('other').openReview(),null)
  assert.equal(b.confirmEdit(before),null)
  const current=b.openReview()
  assert.equal(current.summary,'Meet Friday')
  b.dismissReview()
  assert.equal(b.confirmEdit(current),null)
  const copy=b.openReview()
  assert.equal(b.confirmEdit({...copy}),null)
  assert.equal(b.confirmEdit(copy),null)
  assert.equal(open().state().ze.items[0].text,'Meet Thursday')
  const reviewed=b.openReview()
  assert.deepEqual(b.confirmEdit(reviewed),{profile:'offline',role:'ze',revision:6,mode:'note',scope:'phone'})
  assert.equal(b.confirmEdit(reviewed),null)
  assert.equal(open().openReview(),null)
  assert.deepEqual(open().state().ze.items,[{id,mode:'note',text:'Meet Friday',pinned:true}])
})
test('Q17 concurrent correction, role switch and erasure invalidate the displayed local review',t=>{
  const open=fixture(t),a=open()
  a.apply({kind:'draft',text:'Thursday'})
  a.apply({kind:'save',mode:'note'})
  a.apply({kind:'edit',id:a.state().ze.items[0].id})
  a.apply({kind:'draft',text:'Friday'})
  const stale=a.openReview()
  const writer=open()
  writer.apply({kind:'draft',text:'Saturday'})
  assert.equal(a.confirmEdit(stale),null)
  assert.equal(a.reload().ze.draft,'Saturday')
  assert.equal(a.openReview().summary,'Saturday')
  const prior=a.openReview()
  a.apply({kind:'role',role:'personal'})
  assert.equal(a.openReview(),null)
  assert.equal(a.confirmEdit(prior),null)
  a.apply({kind:'role',role:'ze'})
  const erased=a.openReview()
  open().apply({kind:'erase'})
  assert.equal(a.confirmEdit(erased),null)
  assert.equal(a.reload().ze.items.length,0)
})
test('PHONE changed SAR total is validated and a failed local write consumes only the review',t=>{
  const open=fixture(t),phone=open()
  phone.apply({kind:'draft',text:'٧٠ + ٣٠ = ١٠٠'})
  phone.apply({kind:'save',mode:'sar'})
  phone.apply({kind:'edit',id:phone.state().ze.items[0].id})
  phone.apply({kind:'draft',text:'٧٠ +'})
  assert.throws(()=>phone.openReview())
  phone.apply({kind:'draft',text:'٧٠ − ٥ + ٣٠ = ١٠٠'})
  const current=phone.openReview()
  assert.equal(balance(current.summary).left,500)
  phone.db.exec('PRAGMA query_only=ON')
  assert.throws(()=>phone.confirmEdit(current))
  phone.db.exec('PRAGMA query_only=OFF')
  assert.equal(phone.confirmEdit(current),null)
  const reopened=open()
  assert.equal(balance(reopened.state().ze.items[0].text).left,0)
  assert.equal(reopened.state().ze.draft,current.summary)
  assert.equal(reopened.confirmEdit(reopened.openReview()).scope,'phone')
  assert.equal(balance(open().state().ze.items[0].text).left,500)
})
test('AW35 Q17 notification cannot approve, lost key and offline decisions are never queued',()=>{
  let current={device:'phone',epoch:2,revision:3,request:'job',summary:'Review memo'}
  const approvals=[]
  const channel=reviewChannel(()=>current,review=>{approvals.push(review);return true})
  const old=channel.open()
  assert.equal(channel.confirm({...old,source:'notification'}),false)
  const disconnected=channel.open()
  current=null
  assert.equal(channel.confirm(disconnected),false)
  assert.equal(channel.open(),null)
  current={...old,revision:4,summary:'Corrected memo'}
  assert.equal(channel.confirm(disconnected),false)
  const latest=channel.open()
  assert.equal(latest.revision,4)
  assert.equal(channel.confirm(old),false)
  const beforeRevocation=channel.open()
  current={...current,epoch:3}
  assert.equal(channel.confirm(beforeRevocation),false)
  const replaced=channel.open()
  current={...current,device:'tablet'}
  assert.equal(channel.confirm(replaced),false)
  const valid=channel.open()
  assert.deepEqual(approvals,[])
  assert.equal(channel.confirm(valid),true)
  assert.equal(channel.confirm(valid),false)
  assert.deepEqual(approvals,[valid])
})

test('Offline invoice picker retains original bytes and uses the local calendar across UTC midnight',async()=>{
  const {invoiceSamples,invoiceDay}=await import('../apps/mobile/index.ts')
  assert.equal(invoiceDay(new Date(2028,1,29,0,1)),'2028-02-29')
  assert.equal(invoiceDay(new Date(2027,11,31,23,59)),'2027-12-31')
  assert.throws(()=>invoiceDay(new Date(NaN)))
  assert.deepEqual(invoiceSamples.map(x=>x.name),['report-01','report-02','report-03'])
  for(const {name,text} of invoiceSamples){
    assert.equal(text,readFileSync('fixtures/'+name+'.json','utf8').replaceAll('\r\n','\n'))
    assert.ok(text.length<=2048)
  }
})

test('Work search is role-local, handles Arabic marks and keeps the chosen language after restart',async t=>{
  const {workEntries}=await import('../apps/mobile/index.ts')
  const open=fixture(t),phone=open()
  phone.apply({kind:'draft',text:'الرِّياض · CAFÉ'})
  phone.apply({kind:'save',mode:'note'})
  phone.apply({kind:'draft',text:'Other'})
  phone.apply({kind:'save',mode:'note'})
  phone.apply({kind:'draft',text:'keep this draft'})
  const stale=open()
  phone.apply({kind:'language',language:'ar'})
  assert.throws(()=>stale.apply({kind:'language',language:'en'}))
  const saved=open().state()
  assert.equal(saved.language,'ar')
  assert.equal(saved.ze.draft,'keep this draft')
  assert.equal(workEntries(saved,'cafe')[0].text,'الرِّياض · CAFÉ')
  assert.deepEqual(workEntries(saved,'الرياض'),workEntries(saved,'cafe'))
  assert.equal(workEntries(saved,'missing').length,0)
  assert.equal(workEntries(saved,'')[0].text,'Other')
  const first=saved.ze.items[0]
  first.pinned=true
  assert.deepEqual(workEntries(saved,'',true),[first])
  assert.deepEqual(workEntries(saved,'Other',true),[])
  assert.deepEqual(workEntries(saved,'الرياض',true),[first])
  assert.equal(workEntries(saved,'')[0].id,first.id)
  phone.apply({kind:'role',role:'personal'})
  assert.deepEqual(workEntries(phone.state(),'الرياض'),[])
  assert.equal(open('other').state().language,undefined)
  assert.throws(()=>phone.apply({kind:'language',language:'fr'}))
  phone.apply({kind:'erase'})
  assert.equal(open().state().language,'ar')
})

test('W35 removal preserves other work, refuses stale confirmation and never removes the active edit',t=>{
  const open=fixture(t),phone=open()
  for(const text of ['first','ثاني']){
    phone.apply({kind:'draft',text})
    phone.apply({kind:'save',mode:'note'})
  }
  const [first,second]=phone.state().ze.items
  assert.ok(phone.confirmPin(phone.openPin(first.id,phone.state().revision)))
  const stale=open()
  const remove=()=>({kind:'remove',role:'ze',revision:phone.state().revision,id:first.id})
  const previous=remove()
  phone.apply({kind:'draft',text:'unfinished'})
  assert.throws(()=>phone.apply(previous))
  assert.throws(()=>stale.apply(previous))
  assert.throws(()=>phone.apply({...remove(),role:'personal'}))
  phone.apply(remove())
  const thread=open().state().ze
  assert.deepEqual(thread.items,[second])
  assert.equal(thread.draft,'unfinished')
  phone.apply({kind:'cancel'})
  phone.apply({kind:'edit',id:second.id})
  assert.throws(()=>phone.apply({...remove(),id:second.id}))
  assert.equal(open().state().ze.editing,second.id)
})
