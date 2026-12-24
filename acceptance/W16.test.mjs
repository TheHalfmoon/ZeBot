import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openBriefing,statement} from '../packages/briefing/index.ts'
import {followUpBrief} from '../packages/briefing/delta.ts'

const hour=3600000
const stock={kind:'stock',id:'p',title:'Notebook',price:7000,quantity:0}
const request={kind:'mail',id:'invite',title:'Invite',answered:false}
const calendar={kind:'calendar',id:'meet',title:'Planning',due:Date.parse('2026-11-02T15:00Z')}
function setup(t,quiet=false){
  const dir=mkdtempSync(join(tmpdir(),'ze-watch-'))
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const clock={now:Date.parse('2026-11-01T04:30Z'),allowed:true}
  const scope={workspace:'work',account:'local',owner:'alice',epoch:3,author:'peer'}
  const config={...scope,publicKey,file:join(dir,'watch.db'),zone:'America/New_York',
    quietStart:quiet?22:0,quietEnd:quiet?3:0,now:()=>clock.now,
    authorize:()=>clock.allowed}
  let watch=openBriefing(config)
  t.after(()=>{watch.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  const window=(cursor,rows,overrides={})=>({...scope,cursor,from:clock.now-hour,to:clock.now,
    sent:clock.now,rescue:clock.now+8*hour,rows,...overrides})
  const submit=(event,signature=sign(null,statement(event),privateKey))=>watch.accept(event,signature)
  const show=(language='en')=>watch.deliver(watch.compose('alice'),'alice',language)
  return {configKey:privateKey,clock,config,window,submit,show,get watch(){return watch},
    reopen(){watch.close();watch=openBriefing(config)}}
}

test('T02 AW16 unchanged stock, answered mail and repeated calendar reminders yield one update after the DST fold',t=>{
  const f=setup(t,true)
  const first=f.window(1,[stock,request,calendar])
  f.submit(first)
  assert.equal(f.show(),null)
  for(let cursor=2;cursor<=3;cursor++){
    f.clock.now+=hour // 01:30 EDT then 01:30 EST
    const event=f.window(cursor,[stock,{...request,answered:true},calendar])
    assert.equal(f.submit(event),true)
    assert.equal(f.submit(event),false)
    assert.equal(f.show(),null)
  }
  f.reopen()
  f.clock.now=Date.parse('2026-11-01T08:00Z')
  const brief=f.show()
  assert.equal(brief.lines.length,1)
  assert.match(brief.lines[0],/Planning/)
  assert.doesNotMatch(JSON.stringify(brief),/Notebook|Invite/)
  f.reopen()
  assert.equal(f.show(),null)
})

test('PE06 PE07 PM11–13 only fresh signed and scoped changes reach one recipient',t=>{
  const f=setup(t)
  const event=f.window(1,[stock])
  for(const patch of [{author:'wrong'},{account:'other'},{owner:'bob'},{epoch:2},{sent:event.sent-15000},{sent:event.sent+1}])
    assert.throws(()=>f.submit({...event,...patch}))
  assert.throws(()=>f.submit(event,Buffer.alloc(64)))
  f.submit(event)
  assert.equal(f.show(),null)
  f.clock.now+=hour
  f.submit(f.window(2,[{...stock,price:6500,quantity:2}]))
  assert.throws(()=>f.watch.compose('bob'))
  const ticket=f.watch.compose('alice')
  assert.throws(()=>f.watch.deliver(ticket,'bob','en'))
  const brief=f.show('ar')
  assert.equal(brief.owner,'alice')
  assert.equal(brief.lines.length,1)
  assert.match(brief.lines[0],/65\.00/)
  assert.match(brief.lines[0],/الكمية/)
  assert.equal(f.show(),null)
})

test('PN01 PN02 five updates and three local preparation drafts once, zero sends',t=>{
  const f=setup(t)
  const rows=Array.from({length:5},(_,i)=>({...calendar,id:'c'+i,title:'Visit '+i,prepare:i<3}))
  f.submit(f.window(1,rows))
  const brief=f.show()
  assert.equal(brief.lines.length,5)
  assert.equal(brief.drafts.length,3)
  assert.equal(new Set(brief.lines).size,5)
  assert.match(brief.drafts[0],/Visit 0/)
  assert.equal(f.show(),null)
  f.clock.now+=hour
  f.submit(f.window(2,rows))
  assert.equal(f.show(),null)
})

test('Q07 revoke before display invalidates content across reconnect and rejects a different account',t=>{
  const f=setup(t)
  f.submit(f.window(1,[request]))
  const ticket=f.watch.compose('alice')
  assert.doesNotMatch(JSON.stringify(ticket),/Invite|alice/)
  f.clock.allowed=false
  assert.throws(()=>f.watch.deliver(ticket,'alice','en'))
  f.clock.allowed=true
  assert.throws(()=>f.watch.deliver(ticket,'alice','en'))
  f.watch.close()
  assert.throws(()=>openBriefing({...f.config,account:'other'}))
  assert.throws(()=>openBriefing(f.config))
})

test('W16 pause keeps the cursor, a later quiet check preserves missed intervals and rescue deadline',t=>{
  const f=setup(t)
  const initial=f.window(1,[stock])
  f.submit(initial)
  f.watch.pause()
  f.reopen()
  assert.equal(f.watch.status().cursor,1)
  f.clock.now+=hour
  assert.throws(()=>f.submit(f.window(2,[stock])))
  f.watch.resume()
  f.clock.now+=hour
  const late=f.window(3,[stock])
  f.submit(late)
  f.clock.now+=hour
  f.submit(f.window(4,[stock]))
  const status=f.watch.status()
  assert.deepEqual(status.missed,[{from:initial.to,to:late.from,rescue:initial.rescue}])
  assert.deepEqual(status.observed,[late.to,f.clock.now])
  assert.equal(f.show(),null)
})

test('W16 corrected changes replace held previews and expired observations never reach the brief',t=>{
  const f=setup(t)
  f.submit(f.window(1,[stock]))
  f.clock.now+=hour
  f.submit(f.window(2,[{...stock,price:1000}]))
  const ticket=f.watch.compose('alice')
  f.clock.now+=hour
  f.submit(f.window(3,[stock]))
  assert.throws(()=>f.watch.deliver(ticket,'alice','en'))
  assert.equal(f.show(),null)
  f.clock.now+=hour
  f.submit(f.window(4,[request]))
  f.clock.now+=8*hour
  assert.equal(f.show(),null)
})

test('W16 a fresh envelope cannot refresh an old observation and rewinding the clock cannot reopen it',t=>{
  const f=setup(t)
  const old=f.window(1,[request])
  f.clock.now+=15000
  assert.throws(()=>f.submit({...old,sent:f.clock.now}))
  f.reopen()
  f.clock.now-=15000
  assert.throws(()=>f.submit(old))
  f.clock.now+=15000
  assert.equal(f.watch.status().cursor,0)
  assert.equal(f.show(),null)
})

test('PE06 PE07 final authorization cannot extend observation freshness or rewind it on restart',t=>{
  const f=setup(t)
  const event=f.window(1,[request])
  let checks=0
  f.config.authorize=()=>{
    if(++checks===3)f.clock.now+=15000 // reopen, initial access, final authorization
    return true
  }
  f.reopen()
  assert.throws(()=>f.submit(event))
  f.reopen()
  f.clock.now=event.to
  assert.throws(()=>f.submit(event))
  f.clock.now+=15000
  assert.equal(f.watch.status().cursor,0)
  assert.equal(f.show(),null)
})
for(const boundary of ['calendar','rescue','quiet'])test('AW16 final authorization crosses '+boundary+' boundary',t=>{
  const f=setup(t,boundary==='quiet')
  if(boundary==='quiet')f.clock.now=Date.parse('2026-11-02T02:59:59.999Z') // 21:59 in New York
  const initial=f.clock.now
  const row=boundary==='calendar'?{...calendar,due:initial+1,prepare:true}:request
  f.submit(f.window(1,[row],boundary==='rescue'?{rescue:initial+1}:{}))
  let checks=0
  f.config.authorize=()=>{
    if(++checks===5)f.clock.now++ // last permission check during delivery
    return true
  }
  f.reopen()
  const ticket=f.watch.compose('alice')
  assert.ok(ticket)
  assert.equal(f.watch.deliver(ticket,'alice','en'),null)
  f.reopen()
  f.clock.now=initial
  assert.throws(()=>f.show())
  f.clock.now=initial+1
  assert.equal(f.show(),null)
  if(boundary==='quiet'){
    f.clock.now+=5*hour
    assert.deepEqual(f.show().lines,['Awaiting reply · Invite'])
    assert.equal(f.show(),null)
  }
})
test('W16 desktop follow-up brief stays local, chronological and bilingual',()=>{
  const rows=[{title:'Later',phase:'checking',dueAt:2000},{title:'Finished',phase:'done',dueAt:1},
    {title:'First',phase:'waiting',dueAt:1}]
  for(const lang of ['en','ar']){
    const brief=followUpBrief(rows,1000,lang,'UTC')
    assert.equal(brief.lines.length,2)
    assert.match(brief.lines[0],lang==='en'?/Overdue.*First/:/متأخرة.*First/)
    assert.match(brief.lines[1],/Later/)
    assert.equal(rows[0].title,'Later')
  }
})

test('W16 local measurement · signed feed receipt to durable local acceptance',async t=>{
  const f=setup(t)
  const ms=[]
  for(let i=0;i<100;i++){
    f.clock.now+=hour
    const event=f.window(i+1,[{...request,id:'invite'+i}])
    const signature=sign(null,statement(event),f.configKey)
    const start=performance.now()
    assert.equal(f.submit(event,signature),true)
    ms.push(+(performance.now()-start).toFixed(4))
  }
  const sorted=ms.toSorted((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W16',cost:0,p50:sorted[49],p95:sorted[94],ms}))
})
