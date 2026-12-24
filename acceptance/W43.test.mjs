import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {notifications,statement,channels} from '../packages/notifications/index.ts'

function fixture(t,channel='feed',account='work'){
  const root=mkdtempSync(join(tmpdir(),'ze-alert-')),file=join(root,'watch.sqlite')
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const scope={profile:'alex',account,channel,bot:'ze',source:'inbox',author:'author',
    recipient:'owner',watch:'stock',generation:1,release:'a'.repeat(64)}
  let generation=scope.generation
  const clock=new Proxy({now:1000,listen:true,private:true},{
    set(target,key,value){
      if((key==='listen'||key==='private')&&value!==target[key])generation++
      return Reflect.set(target,key,value)
    }
  })
  const options={file,key:publicKey,scope,now:()=>clock.now,deadline:100000,lastUseful:90000,
    authorityGeneration:()=>generation,
    permit:(s,access)=>{clock.onCheck?.(access);return clock[access]&&s.account===account}}
  let watch=notifications(options)
  t.after(()=>{watch.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  const update=(revision,quantity=revision)=>({id:'item',revision,kind:'update',text:'private note',quantity})
  const event=(cursor,change=update(cursor),over={})=>({scope,cursor,from:clock.now-100,to:clock.now,sent:clock.now,change,...over})
  const send=(e,key=privateKey)=>watch.ingest(e,sign(null,statement(e),key))
  const deliver=(revision,recipient='owner')=>watch.deliver(recipient,'item',revision)
  function inspect(){
    const db=new DatabaseSync(file,{readOnly:true})
    try{return {inbox:db.prepare('SELECT * FROM inbox').all(),notices:db.prepare('SELECT * FROM notices').all(),
      owner:db.prepare('SELECT * FROM owner').get()}}
    finally{db.close()}
  }
  return {options,clock,scope,send,event,update,deliver,inspect,get watch(){return watch},
    reopen(){watch.close();watch=notifications(options)}}
}

assert.deepEqual(channels,['telegram','whatsapp','email','slack','teams','calendar',
  'notifications','messaging','feed','discord'])
for(const [i,channel] of channels.entries())test((i===9?'AW43':'PM'+String(i+2).padStart(2,'0'))+
  ' '+channel+' replay and signed edit deliver only the current private delta',t=>{
  const f=fixture(t,channel)
  const first=f.event(1)
  assert.equal(f.send(first),'queued')
  assert.equal(f.send(first),null)
  assert.equal(f.send(f.event(2)),'queued')
  assert.equal(f.deliver(1),null)
  assert.equal(f.deliver(2,'other'),null)
  assert.equal(f.inspect().inbox.length,0)
  const delivered=f.deliver(2)
  assert.deepEqual(delivered.privateView,{text:'private note',quantity:2})
  assert.equal(delivered.lockScreen,'New update')
  assert.equal(delivered.mode,'alert')
  f.reopen()
  assert.equal(f.send(f.event(2)),null)
  assert.equal(f.deliver(2),null)
  assert.equal(f.send(f.event(3,f.update(3,2))),'unchanged')
  assert.equal(f.deliver(3),null)
  assert.equal(f.send(f.event(4)),'queued')
  assert.equal(f.deliver(4).mode,'replace')
  const snapshot=f.inspect()
  assert.equal(snapshot.inbox.length,1)
  assert.equal(snapshot.inbox[0].revision,4)
  assert.equal(snapshot.inbox[0].binding,delivered.receipt.binding)
  assert.ok(!JSON.stringify(snapshot.inbox).includes('private note'))
  const blocked=fixture(t,channel,'personal')
  blocked.clock.listen=false
  assert.equal(blocked.send(blocked.event(1)),null)
  assert.equal(blocked.deliver(1),null)
  assert.equal(blocked.inspect().notices.length,0)
})

test('AW43 PE04 PE05 false author, substituted account, changed watch and stale timestamps',t=>{
  const f=fixture(t)
  const e=f.event(1)
  assert.equal(f.send(e,generateKeyPairSync('ed25519').privateKey),null)
  for(const patch of [{account:'personal'},{bot:'another'},{source:'other'},{recipient:'public'},
    {generation:2},{release:'b'.repeat(64)},{author:'other'},{watch:'other'},{channel:'email'}]){
    assert.equal(f.send({...e,scope:{...f.scope,...patch}}),null)
    assert.throws(()=>notifications({...f.options,scope:{...f.scope,...patch}}))
  }
  assert.equal(f.send({...e,change:{...e.change,approve:true}}),null)
  assert.equal(f.watch.cursor(),0)
  f.clock.now=16000
  assert.equal(f.send(e),'retired')
  assert.equal(f.deliver(1),null)
  assert.equal(f.send(f.event(2)),'queued')
  assert.equal(f.send(f.event(3,{id:'item',revision:3,kind:'cancel'})),'retired')
  assert.equal(f.deliver(2),null)
  assert.equal(f.send(f.event(4,f.update(2))),null)
  assert.equal(f.inspect().inbox.length,0)
  assert.equal(f.inspect().notices[0].payload,null)
})

test('AW43 delayed cancellation after a later heartbeat suppresses the old pending notice',t=>{
  const f=fixture(t)
  f.send(f.event(1))
  const cancel=f.event(2,{id:'item',revision:2,kind:'cancel'})
  f.clock.now+=100
  f.send(f.event(3,null))
  f.send(cancel)
  f.reopen()
  assert.equal(f.watch.cursor(),3)
  assert.equal(f.deliver(1),null)
  assert.equal(f.inspect().inbox.length,0)
  assert.equal(f.inspect().notices[0].payload,null)
})

test('AW43 delayed cancellation of an unseen item survives restart and fences stale revisions',t=>{
  const f=fixture(t)
  f.send(f.event(3,null))
  f.send(f.event(2,{id:'item',revision:2,kind:'cancel'}))
  f.reopen()
  assert.equal(f.watch.cursor(),3)
  assert.equal(f.send(f.event(4,f.update(1))),null)
  assert.equal(f.deliver(1),null)
  assert.equal(f.inspect().inbox.length,0)
  assert.equal(f.inspect().notices[0].revision,2)
  assert.equal(f.send(f.event(5,f.update(3))),'queued')
  f.send(f.event(2,{id:'item',revision:2,kind:'cancel'}))
  assert.equal(f.deliver(3).privateView.quantity,3)
})

test('AW43 losing listen permission inside the private check prevents release and persists revocation',t=>{
  const f=fixture(t)
  f.send(f.event(1))
  f.clock.onCheck=access=>{if(access==='private')f.clock.listen=false}
  assert.equal(f.deliver(1),null)
  assert.equal(f.inspect().inbox.length,0)
  assert.equal(f.inspect().notices[0].payload,null)
  f.reopen()
  f.clock.onCheck=undefined
  f.clock.listen=true
  assert.equal(f.deliver(1),null)
  assert.equal(f.send(f.event(2)),null)
  assert.equal(f.watch.cursor(),1)
})

for(const restore of [false,true])test('AW43 private permission changes during final listen check, restored='+restore,t=>{
  const f=fixture(t)
  f.send(f.event(1))
  let listen=0
  f.clock.onCheck=access=>{
    if(access==='listen'&&++listen===2){
      f.clock.private=false
      if(restore)f.clock.private=true
    }
  }
  assert.equal(f.deliver(1),null)
  assert.equal(listen,2)
  assert.equal(f.inspect().inbox.length,0)
  assert.equal(f.inspect().notices[0].payload,null)
  f.clock.private=true
  f.reopen()
  assert.equal(f.deliver(1),null)
  assert.equal(f.inspect().owner.revoked,1)
})

test('AW43 delayed delivery checks time after permission and retains the clock across restart',t=>{
  const f=fixture(t)
  f.send(f.event(1))
  f.clock.onCheck=access=>{if(access==='private')f.clock.now=16000}
  assert.equal(f.deliver(1),null)
  f.reopen()
  f.clock.now=1000
  assert.throws(()=>f.deliver(1))
  assert.equal(f.inspect().inbox.length,0)
})

test('AW43 permission loss and unsubscribe purge private data while retaining the cursor',t=>{
  for(const fault of ['listen','private','unsubscribe']){
    const f=fixture(t)
    f.send(f.event(1))
    f.deliver(1)
    f.send(f.event(2))
    if(fault==='unsubscribe')f.watch.unsubscribe()
    else f.clock[fault]=false
    assert.equal(f.deliver(2),null)
    f.clock.listen=f.clock.private=true
    f.reopen()
    assert.equal(f.watch.cursor(),2)
    assert.equal(f.send(f.event(3)),null)
    assert.equal(f.deliver(2),null)
    assert.equal(f.inspect().inbox.length,0)
    assert.equal(f.inspect().notices[0].payload,null)
  }
})

test('X03 AV3-02 quiet intervals, missed window, recovery, independent rescue and cutoff',t=>{
  const f=fixture(t,'calendar')
  const coverage=()=>f.watch.coverage('owner')
  assert.equal(coverage().uncovered,true)
  assert.equal(f.send(f.event(1,null)),'observed')
  f.clock.now=1500
  f.send(f.event(2,null,{from:1000}))
  assert.deepEqual(coverage().observed,{from:900,to:1500})
  f.clock.now=30000
  assert.equal(coverage().uncovered,true)
  f.send(f.event(3,null,{from:29000}))
  f.reopen()
  const status=coverage()
  assert.deepEqual(status.missed,[{from:1500,to:29000}])
  assert.deepEqual(status.observed,{from:29000,to:30000})
  assert.equal(status.checkedAt,30000)
  assert.equal(status.uncovered,false)
  assert.equal(status.alarmScheduled,false)
  assert.equal(status.lastUseful,90000)
  assert.equal(status.deadline,100000)
  f.clock.now=89999
  f.send(f.event(4))
  f.clock.now++
  assert.equal(f.deliver(4),null)
  assert.equal(coverage().uncovered,true)
  assert.equal(f.inspect().inbox.length,0)
})

test('P4 local enqueue observations for 100 signed feed deltas',t=>{
  const f=fixture(t)
  const samples=Array.from({length:100},(_,i)=>{
    const event=f.event(i+1,{...f.update(1,i),id:'item'+i})
    const start=performance.now()
    assert.equal(f.send(event),'queued')
    return performance.now()-start
  }).sort((a,b)=>a-b)
  assert.equal(f.inspect().notices.length,100)
  assert.equal(f.inspect().inbox.length,0)
  t.diagnostic(JSON.stringify({n:100,p50Ms:samples[49],p95Ms:samples[94],maxMs:samples[99],budgetMs:250}))
})
