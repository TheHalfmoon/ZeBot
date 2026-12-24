import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openOwner} from '../apps/owner/index.ts'
import {DecisionInbox} from '../apps/inbox/index.ts'
import {openConversation} from '../apps/shell/index.ts'

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ze-conversation-'))
  for(const d of ['data','witness'])mkdirSync(join(root,d))
  const workspace='demo', principal='alice'
  const owner=openOwner({database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
    workspace,ownerKey:'demo-key',profile:'profile-synthetic',wallClock:()=>1000})
  const inbox=new DecisionInbox({file:join(root,'inbox.sqlite'),owner,workspace,now:()=>1000,
    authorize:c=>['desktop','controller'].includes(c)?{principal,private:true}:undefined})
  const all=[]
  const open=(override={})=>{
    const store=openConversation({file:join(root,'thread.sqlite'),owner,workspace,principal,account:'one',
      thread:'personal',authorized:()=>true,...override})
    all.push(store)
    return store
  }
  t.after(()=>{all.forEach(s=>s.close());inbox.close();owner.close();rmSync(root,{recursive:true,force:true})})
  return {root,owner,open,view:inbox.view('desktop'),controller:inbox.view('controller')}
}
test('PA06 PA07 PN09 two online controllers correct a scheduled draft without duplicating its slot',t=>{
  const {owner,open,view,controller}=setup(t)
  const a=open(),b=open()
  const slot={...JSON.parse(readFileSync(new URL('../fixtures/W05.json',import.meta.url),'utf8')).schedule,ownerKey:'demo-key'}
  const task=slot.schedule
  const proposal={id:task,agent:'Ze',account:'one',effect:'Schedule local draft',destination:'first',expires:5000,
    inputs:createHash('sha256').update(JSON.stringify(slot)).digest('hex')}
  const first=view.propose(proposal)
  const second=view.correct(first,{...proposal,destination:'second'})
  const third=view.correct(second,{...proposal,destination:'third'})
  a.progress(0,{task,revision:3,phase:'waiting',text:third.destination,dueAt:slot.dueAt})
  assert.deepEqual(controller.list(),[third])
  assert.deepEqual(b.read().events,a.read().events)
  const [observed]=controller.list()
  const fourth=controller.correct(observed,{...proposal,destination:'fourth'})
  // Even before the new progress event reaches A, W08 must refuse its old ticket.
  assert.throws(()=>a.decision(view,third,'approve'))
  b.progress(1,{task,revision:4,phase:'waiting',text:fourth.destination,dueAt:slot.dueAt})
  assert.deepEqual(view.list(),[fourth])
  assert.deepEqual(view.history(task).slice(-2),[third,fourth])
  assert.deepEqual(a.read(1).events.map(e=>[e.revision,e.text]),[[4,'fourth']])
  assert.throws(()=>a.decision(view,third,'approve'))
  assert.equal(owner.occurrence(task,slot.slot),undefined)
  const approved=a.decision(view,fourth,'approve')
  assert.equal(controller.consume(approved).state,'consumed')
  assert.throws(()=>view.consume(approved))
  assert.deepEqual(owner.armOccurrence(slot),{ok:true,duplicate:false,state:'armed'})
  for(const [i,phase] of ['running','checking','stopped'].entries())
    b.progress(2+i,{task,revision:4,phase,text:phase})
  a.close();b.close()
  const resumed=open()
  assert.deepEqual(resumed.timeline(task,5).map(e=>[e.revision,e.phase,e.dueAt]),[
    [3,'waiting',slot.dueAt],[4,'waiting',slot.dueAt],[4,'running',slot.dueAt],
    [4,'checking',slot.dueAt],[4,'stopped',slot.dueAt]])
  assert.deepEqual(owner.armOccurrence(slot),{ok:true,duplicate:true,state:'armed'})
  assert.equal(owner.occurrence(task,slot.slot).state,'armed')
})

test('PN04 a second synthetic application hashes the artifact independently before resuming',t=>{
  const {root,open,owner}=setup(t)
  const first=open()
  const path=join(root,'invoice.csv')
  const original='invoice,amount\nA,42\n'
  writeFileSync(path,original)
  const bytes=readFileSync(path)
  const digest=createHash('sha256').update(bytes).digest('hex')
  assert.equal(digest,'ee5e62c28f3370f09ff6b978871e727a167f1d658fefb9c42dd92dbac6483b7a')
  first.attach(0,{kind:'file',handle:'invoice',digest,total:bytes.length,received:bytes.length})
  const turn=first.send(1).seq
  const artifact={turn,handle:'invoice',digest}
  first.progress(2,{task:'invoice',revision:1,phase:'checking',text:'Verify invoice',artifact})
  first.close()
  // Only one process may own W05. Transfer no grant, handle, or expected hash.
  owner.close()
  const run=()=>{
    const result=spawnSync(process.execPath,[fileURLToPath(new URL('../fixtures/W30.resume.mjs',import.meta.url)),root],
      {encoding:'utf8',windowsHide:true,timeout:15000})
    assert.equal(result.status,0,result.stderr)
    return JSON.parse(result.stdout)
  }
  const expected={artifact,task:'invoice',revision:1,phase:'checking'}
  assert.deepEqual(run(),expected)
  writeFileSync(path,original.replace('42','43'))
  assert.deepEqual(run(),{refused:true})
  writeFileSync(path,original)
  assert.deepEqual(run(),expected)
  const revoked=openOwner({database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
    workspace:'demo',ownerKey:'demo-key',profile:'profile-synthetic',wallClock:()=>1000})
  try{revoked.revokeSession('alice')}finally{revoked.close()}
  assert.deepEqual(run(),{refused:true})
})
test('AW30 PA01-05 one thread retains handles through locale change and reconnect at seq 12',t=>{
  const {open,owner}=setup(t)
  const a=open(),b=open()
  const text='زيبوت، احسب التقرير'
  a.draft(0,text,'ar')
  const invoice={kind:'file',handle:'invoice',digest:'a'.repeat(64),total:20}
  for(let n=1;n<=10;n++)a.attach(n,{...invoice,received:n})
  const english=b.draft(11,text,'en')
  assert.equal(english.seq,12)
  assert.equal(english.draft.attachments.length,1)
  assert.throws(()=>a.send(11))
  assert.throws(()=>a.send(12))
  a.close()
  const c=open()
  assert.equal(c.read(12).draft.attachments[0].received,10)
  assert.throws(()=>c.attach(12,{...invoice,received:20,digest:'b'.repeat(64)}))
  c.attach(12,{...invoice,received:20})
  b.attach(13,{...invoice,handle:'screen',kind:'screen',digest:'b'.repeat(64),received:20})
  const turn=c.send(14).events.at(-1)
  assert.equal(turn.kind,'user')
  assert.equal(turn.direction,'rtl')
  assert.equal(turn.language,'en')
  assert.equal(turn.text,text)
  assert.equal(turn.attachments.length,2)
  b.draft(15,'Continue in English','en')
  b.send(16)
  assert.deepEqual(c.read(15).events.map(e=>e.seq),[16,17])
  assert.equal(c.search('English').length,1)
  assert.equal(open({account:'other'}).read().seq,0)
  assert.deepEqual(open({thread:'second'}).search('English'),[])
  owner.revokeSession('alice')
  assert.throws(()=>c.read())
})

test('PA01-05 a second view preserves ar-SA, directional turns and exact context through locale changes',t=>{
  const {open}=setup(t)
  const first=open(),second=open()
  const selected=[
    {kind:'file',handle:'english-invoice',digest:'a'.repeat(64),total:10,received:10},
    {kind:'image',handle:'selected-crop',digest:'b'.repeat(64),total:15,received:15}
  ]
  first.draft(0,'زيبوت، راجع الملف','ar','ar-SA')
  first.attach(1,selected[0])
  first.attach(2,selected[1])
  second.send(3)
  first.close()
  assert.throws(()=>second.draft(4,'Continue','en','ar-SA'))
  second.draft(4,'Continue','en','en-US')
  second.send(5)
  const {events}=open().read()
  const turns=events.filter(e=>e.kind==='user')
  assert.deepEqual(turns.map(e=>[e.locale,e.direction]),[['ar-SA','rtl'],['en-US','ltr']])
  assert.deepEqual(turns[0].attachments,selected)
  assert.deepEqual(turns[1].attachments,[])
  assert.ok(events.filter(e=>e.kind!=='user').every(e=>!e.text&&!e.attachments.length))
})

test('PA06-07 PN09 stale approvals stay invalid after reconnect and correction',t=>{
  const {open,view}=setup(t)
  let online=true
  const a=open({authorized:()=>online}),b=open()
  const original={id:'task',agent:'Ze',effect:'Preview',destination:'report',account:'one',inputs:'c'.repeat(64),expires:5000}
  const old=view.propose(original)
  a.progress(0,{task:'task',revision:1,phase:'waiting',text:'Awaiting decision'})
  online=false
  assert.throws(()=>a.decision(view,old,'approve'))
  const next=view.correct(old,{...original,destination:'new'})
  b.progress(1,{task:'task',revision:2,phase:'waiting',text:'Changed'})
  online=true
  assert.throws(()=>a.decision(view,old,'approve'))
  assert.throws(()=>a.progress(2,{task:'task',revision:1,phase:'checking',text:'stale'}))
  assert.equal(a.decision(view,next,'approve').state,'approved')
  for(const [i,phase] of ['running','checking','stopped'].entries())
    b.progress(2+i,{task:'task',revision:2,phase,text:phase})
  assert.deepEqual(open().read().events.map(e=>e.phase),['waiting','waiting','running','checking','stopped'])
})

test('PA06 PA07 PN03 PN04 PN09 two views follow revision four and resume only the selected artifact',t=>{
  const {open,view,owner}=setup(t)
  const desktop=open()
  let online=true
  const controller=open({authorized:()=>online})
  const invoice={kind:'file',handle:'invoice',digest:'a'.repeat(64),received:20,total:20}
  const crop={...invoice,handle:'crop',kind:'image',digest:'b'.repeat(64)}
  desktop.draft(0,'زيبوت، راجع الفاتورة','ar')
  desktop.attach(1,invoice)
  desktop.attach(2,crop)
  const turn=desktop.send(3).seq
  const artifact={turn,handle:invoice.handle,digest:invoice.digest}
  const proposal={id:'schedule',agent:'Ze',effect:'Preview',destination:'desk',account:'one',inputs:invoice.digest,expires:5000}
  const first=view.propose(proposal)
  const second=view.correct(first,{...proposal,destination:'desk2'})
  const old=view.correct(second,{...proposal,destination:'desk3'})
  const task=old.id
  const previous={task,revision:3,phase:'waiting',text:'Check invoice',dueAt:900,artifact}
  for(const patch of [{turn:1},{handle:crop.handle},{digest:crop.digest}]){
    assert.throws(()=>desktop.progress(4,{...previous,artifact:{...artifact,...patch}}))
  }
  desktop.progress(4,previous)
  assert.deepEqual(controller.overdue(900),[])
  assert.deepEqual(controller.resumeTask(task,5,invoice.digest).artifact,artifact)
  assert.throws(()=>controller.resumeTask(task,5,crop.digest))
  online=false
  const next=view.correct(old,{...proposal,destination:'desk4'})
  assert.equal(next.revision,4)
  const current={...previous,revision:4,dueAt:950,text:'Updated schedule'}
  desktop.progress(5,current)
  assert.throws(()=>controller.overdue(1000))
  assert.throws(()=>controller.timeline(task,6))
  assert.throws(()=>controller.resumeTask(task,6,invoice.digest))
  online=true
  assert.throws(()=>controller.decision(view,old,'approve'))
  assert.throws(()=>controller.resumeTask(task,5,invoice.digest))
  assert.throws(()=>controller.timeline(task,5))
  assert.throws(()=>controller.progress(6,{...current,phase:'running',dueAt:800}))
  assert.throws(()=>controller.progress(6,{...current,phase:'running',artifact:{turn,handle:crop.handle,digest:crop.digest}}))
  controller.progress(6,{task:'later',revision:1,phase:'waiting',text:'Future',dueAt:1200})
  controller.progress(7,{task:'done',revision:1,phase:'stopped',text:'Closed',dueAt:100})
  const [selected,...others]=controller.overdue(1000)
  assert.deepEqual(others,[])
  assert.equal(selected.revision,4)
  assert.deepEqual(controller.timeline(selected.task,selected.seq).map(e=>e.revision),[3,4])
  assert.equal(controller.decision(view,next,'approve').state,'approved')
  for(const [i,phase] of ['running','checking','stopped'].entries())
    desktop.progress(8+i,{task,revision:4,phase,text:phase})
  controller.close()
  const resumed=open()
  const history=resumed.timeline(task,11)
  assert.deepEqual(history.map(e=>e.phase),['waiting','waiting','running','checking','stopped'])
  assert.deepEqual(history.map(e=>e.dueAt),[900,950,950,950,950])
  assert.ok(history.every(e=>e.artifact.digest===invoice.digest))
  assert.ok(!JSON.stringify(history).includes(crop.digest))
  assert.deepEqual(resumed.overdue(1000),[])
  assert.throws(()=>resumed.resumeTask(task,11,invoice.digest))
  assert.throws(()=>open({account:'other'}).timeline(task,11))
  owner.revokeSession('alice')
  assert.throws(()=>resumed.timeline(task,11))
})

test('A delayed waiting phase cannot re-enable an approval after checking',t=>{
  const {open,view}=setup(t)
  const a=open(),b=open()
  const original={id:'review',agent:'Ze',effect:'Review',destination:'desk',account:'one',inputs:'a'.repeat(64),expires:5000}
  const first=view.propose(original)
  const second=view.correct(first,{...original,destination:'desk2'})
  const ticket=view.correct(second,{...original,destination:'desk3'})
  assert.equal(ticket.revision,3)
  const update=phase=>({task:ticket.id,revision:3,phase,text:phase})
  a.progress(0,update('waiting'))
  b.progress(1,update('running'))
  a.progress(2,update('checking'))
  assert.throws(()=>b.progress(3,update('waiting')))
  assert.throws(()=>b.progress(3,update('running')))
  assert.throws(()=>b.decision(view,ticket,'approve'))
  assert.equal(view.history(ticket.id).at(-1).state,'pending')
  assert.equal(open().read().seq,3)
})

test('The waiting check holds the conversation writer through W08 authorization',t=>{
  const {open,view}=setup(t)
  const b=open()
  const ticket=view.propose({id:'race',agent:'Ze',effect:'Review',destination:'desk',account:'one',inputs:'a'.repeat(64),expires:5000})
  b.progress(0,{task:'race',revision:1,phase:'waiting',text:'waiting'})
  let attempts=0,contend=false
  const a=open({authorized:()=>{
    if(contend && ++attempts===2){
      assert.throws(()=>b.progress(1,{task:'race',revision:1,phase:'checking',text:'checking'}),
        error=>error.errcode===5)
    }
    return true
  }})
  contend=true
  assert.equal(a.decision(view,ticket,'approve').state,'approved')
  assert.ok(attempts>=2)
  assert.equal(b.progress(1,{task:'race',revision:1,phase:'checking',text:'checking'}).seq,2)
})

test('W30 indexed last 50 of 100k turns, exclusive pagination and stale scope',async t=>{
  const {root,open,owner}=setup(t)
  const thread=open()
  thread.draft(0,'sample','en')
  thread.send(1)
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(join(root,'thread.sqlite'))
  try{
    db.exec(`BEGIN;
      WITH RECURSIVE n(i) AS (VALUES(3) UNION ALL SELECT i+1 FROM n WHERE i<100000)
      INSERT INTO turns SELECT scope,i,json_set(payload,'$.seq',i) FROM turns,n WHERE seq=2;
      UPDATE drafts SET seq=100000;
      COMMIT`)
  }finally{db.close()}
  const ms=[]
  for(let i=0;i<100;i++){
    const start=performance.now()
    const page=thread.recent()
    ms.push(performance.now()-start)
    assert.equal(page.events.length,50)
    assert.equal(page.events[0].seq,99951)
    assert.equal(page.events.at(-1).seq,100000)
  }
  t.diagnostic('100 page reads in ms '+JSON.stringify(ms.map(x=>+x.toFixed(3))))
  t.diagnostic('nearest rank p95 ms '+ms.toSorted((a,b)=>a-b)[94])
  assert.equal(thread.recent(99951).events.at(-1).seq,99950)
  assert.deepEqual(thread.recent(1).events,[])
  assert.throws(()=>thread.recent(100002))
  assert.deepEqual(open({thread:'other'}).recent().events,[])
  owner.revokeSession('alice')
  assert.throws(()=>thread.recent())
})

test('W30 overdue and history bound tied deadlines and revisions to exclusive pages',t=>{
  const {open}=setup(t)
  const client=open()
  const update={revision:1,phase:'waiting',text:'Review',dueAt:20}
  for(let i=0;i<52;i++)client.progress(i,{...update,task:'task'+i})
  const first=client.overdue(21)
  assert.equal(first.length,50)
  assert.deepEqual(client.overdue(21,first.at(-1)).map(x=>x.seq),[51,52])
  assert.throws(()=>client.overdue(21,{dueAt:20,seq:-1}))
  for(let i=0;i<51;i++)client.progress(52+i,{...update,task:'task0',revision:i+2})
  const changes=client.timeline('task0',103)
  assert.equal(changes.length,50)
  assert.deepEqual(client.timeline('task0',103,changes.at(-1).seq).map(x=>x.revision),[51,52])
  assert.throws(()=>client.timeline('task0',103,104))
  assert.equal(client.overdue(21)[0].task,'task1')
})
