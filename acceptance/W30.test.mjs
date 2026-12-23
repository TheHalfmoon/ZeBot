import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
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
    authorize:c=>c==='desktop'?{principal,private:true}:undefined})
  const all=[]
  const open=(override={})=>{
    const store=openConversation({file:join(root,'thread.sqlite'),owner,workspace,principal,account:'one',
      thread:'personal',authorized:()=>true,...override})
    all.push(store)
    return store
  }
  t.after(()=>{all.forEach(s=>s.close());inbox.close();owner.close();rmSync(root,{recursive:true,force:true})})
  return {root,owner,open,view:inbox.view('desktop')}
}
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
