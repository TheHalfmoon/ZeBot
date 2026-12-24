import test from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {SimulatedDevices} from '../packages/devices/simulator.ts'

test('W19 a frozen counter selection requires every proof and original grant before mutating any counter',t=>{
  let denied=''
  const sim=new SimulatedDevices(id=>id!==denied)
  t.after(()=>sim.close())
  const register=()=>{
    const {id}=sim.register('Tablet')
    sim.consent(id,'bell',true)
    return id
  }
  const a=register(),b=register(),c=register()
  const counts=()=>sim.list().map(row=>row.bells)
  for(const invalid of [[],[a],[a,a],[a,'absent']])assert.throws(()=>sim.reviewCounters(invalid))
  const held=sim.reviewCounters([a,b])
  denied=b
  assert.throws(held.finish,/denied/)
  denied=''
  assert.throws(held.finish,/spent/)
  assert.deepEqual(counts(),[0,0,0])
  const rotated=sim.reviewCounters([a,b])
  sim.consent(b,'bell',false)
  sim.consent(b,'bell',true)
  assert.throws(rotated.finish,/stale/)
  const revoked=sim.reviewCounters([a,b])
  sim.revoke(b)
  const replacement=register()
  assert.throws(revoked.finish,/stale/)
  assert.deepEqual(counts(),[0,0,0])
  const changed=sim.reviewCounters([a,c])
  sim.probe(c,'bell')
  assert.throws(changed.finish,/stale/)
  assert.deepEqual(counts(),[0,1,0])
  const selected=[replacement,a]
  const valid=sim.reviewCounters(selected)
  selected[1]=c
  assert.deepEqual(valid.finish().map(row=>row.id),[replacement,a])
  assert.throws(valid.finish,/spent/)
  assert.deepEqual(counts(),[1,1,1])
})

test('W19 a delayed final proof cannot extend a frozen counter review',t=>{
  t.mock.timers.enable({apis:['Date'],now:1700000000000})
  let delay=false
  const sim=new SimulatedDevices(id=>{
    if(delay&&id==='2')t.mock.timers.tick(30000)
    return true
  })
  t.after(()=>sim.close())
  const ids=['Desk','Tablet'].map(name=>sim.register(name).id)
  for(const id of ids)sim.consent(id,'bell',true)
  const pending=sim.reviewCounters(ids)
  delay=true
  assert.throws(pending.finish,/expired selection/)
  assert.deepEqual(sim.list().map(d=>d.bells),[0,0])
})

// Adapt W30.channel.test.mjs isolated worker and private authority reply.
test('W19 desktop requires explicit frozen order, cancellation and one authenticated confirmation',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-counters-'))
  const worker=fork(new URL('../apps/shell/chat-worker.mjs',import.meta.url),[root],{
    windowsHide:true,execArgv:['--permission','--allow-fs-read='+process.cwd(),'--allow-fs-read='+root,'--allow-fs-write='+root]
  })
  const exited=once(worker,'exit')
  t.after(async()=>{
    if(worker.connected)worker.disconnect()
    await exited
    rmSync(root,{recursive:true,force:true,maxRetries:4})
  })
  let serial=0
  const send=command=>new Promise((resolve,reject)=>{
    const id=++serial
    const receive=frame=>{
      if(frame.authorityCheck)return worker.send({authorityReply:frame.authorityCheck})
      if(frame.id!==id)return
      worker.off('message',receive)
      resolve(frame)
    }
    exited.then(()=>reject(Error('Worker exit')))
    worker.on('message',receive)
    worker.send({id,command})
  })
  const revision=(await send({op:'state'})).value.revision
  let state
  const call=(op,args={})=>send({op:'devices',revision,command:{op,revision:state?.revision,...args}})
  async function step(op,args){
    const frame=await call(op,args)
    assert.ok(frame.value,frame.error)
    state=frame.value
  }
  await step('list')
  for(const name of ['Desk','Desk','Spare']){
    await step('register',{name})
    await step('consent',{id:state.items.at(-1).id,scope:'bell',allow:true})
  }
  const [a,b,c]=state.items
  const review={ids:[b.id,a.id],scope:'bell'}
  await step('reviewCounters',review)
  assert.deepEqual(state.pending.targets.map(t=>t.fingerprint),[b.fingerprint,a.fingerprint])
  assert.ok((await call('confirmCounter',{...review,ids:[b.id,c.id]})).error)
  await step('cancelCounter',review)
  assert.deepEqual(state.items.map(t=>t.bells),[0,0,0])
  await step('reviewCounters',review)
  await step('consent',{id:a.id,scope:'bell',allow:false})
  assert.equal(state.pending,undefined)
  await step('consent',{id:a.id,scope:'bell',allow:true})
  assert.ok((await call('confirmCounter',review)).error)
  await step('reviewCounters',review)
  const replay={...review,revision:state.revision}
  await step('confirmCounter',review)
  assert.deepEqual(state.receipt.targets.map(t=>t.id),review.ids)
  assert.deepEqual(state.items.map(t=>t.bells),[1,1,0])
  assert.equal((await call('confirmCounter',replay)).error,'STALE')
})
