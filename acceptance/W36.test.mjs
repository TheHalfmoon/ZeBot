import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {once} from 'node:events'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {openSandbox,witness} from '../packages/issuer-sandbox/index.ts'

const card='demo-ticket',travel='demo-travel'
const owner={workspace:'office',profile:'alice',bot:'finance',task:'book'}
const terms={...owner,intent:'booking',event:'show',date:'2028-09-01',zone:'east',merchant:'seller',
  alias:'ticket',card,quantity:1,currency:'SAR',start:1000,expiry:5000,cap:20000,taskCap:20000}
const quote=(total=20000,patch={})=>({...terms,price:total-500,fees:500,allIn:total,validUntil:4500,
  available:true,primarySale:true,extras:false,recurring:false,challenge:false,...patch})
function connect(config,clock){
  const {root,issuerKey,sellerKey,cap}=config
  const issuer=witness(join(root,'issuer.sqlite'),'issuer',issuerKey)
  const seller=witness(join(root,'seller.sqlite'),'seller',sellerKey)
  const port={...issuer.port,receive(intent,body){
    if(clock.timeout==='before')throw Error('Fixture timeout')
    issuer.port.receive(intent,body)
    if(clock.timeout==='after')throw Error('Fixture timeout')
  }}
  const api=openSandbox({file:join(root,'wallet.sqlite'),issuer:port,seller:seller.port,
    cards:[{card,aliases:['ticket','concert'],balance:50000,cap},
      {card:travel,aliases:['travel'],balance:90000,cap:90000}],
    bots:[{bot:'finance',cap:35000}],transactionCap:35000,totalCap:100000,
    now:()=>clock.time,permit:a=>clock.enabled&&a.profile==='alice'})
  return {api,issuer,seller,close(){api.close();issuer.close();seller.close()}}
}
function fixture(t,cap=20000){
  const root=mkdtempSync(join(tmpdir(),'ze-issuer-'))
  const config={root,cap,issuerKey:generateKeyPairSync('ed25519').privateKey,sellerKey:generateKeyPairSync('ed25519').privateKey}
  const clock={time:1000,enabled:true}
  let f=connect(config,clock)
  t.after(()=>{f.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  function publish(kind,amount=20000,patch={}){
    const source=['ticket','missing'].includes(kind)?f.seller:f.issuer
    return source.publish({id:kind,kind,intent:'booking',card,merchant:'seller',event:'show',
      quantity:1,currency:'SAR',amount,order:'booking',...patch})
  }
  function inspect(file,sql){
    const db=new DatabaseSync(join(root,file+'.sqlite'),{readOnly:true})
    try{return db.prepare(sql).all()}finally{db.close()}
  }
  return {get api(){return f.api},config,clock,publish,inspect,
    approve(t=terms){f.api.confirm(f.api.preview(t))},
    reopen(){f.close();f=connect(config,clock)}}
}
if(!isMainThread){
  const {config,gate,q,batch}=workerData
  const f=connect(config,{time:1000,enabled:true})
  const signal=new Int32Array(gate)
  parentPort.postMessage('ready')
  assert.notEqual(Atomics.wait(signal,0,0,10000),'timed-out')
  try{
    if(batch){
      const results=f.api.offerBatch(batch)
      // No result in this batch is durable before the shared commit returns.
      parentPort.postMessage({end:process.hrtime.bigint(),results})
    }else parentPort.postMessage({held:f.api.offer(q,q).reserved,sent:f.api.submit(q,q.intent)})
  }
  finally{f.close()}
}else{
// W25's queue barrier, now through the W36 owner and its actual witnesses.
test('P8 W36 100 simultaneous synthetic reservations across four issuer sandbox connections',async t=>{
  const f=fixture(t,35000)
  const offers=Array.from({length:100},(_,i)=>{
    const actor={...owner,task:'task'+i}
    const q=quote(1000,{task:actor.task,intent:'intent'+i,event:'event'+i,alias:i%2?'ticket':'concert'})
    f.approve(q)
    return {actor,quote:q}
  })
  const gate=new SharedArrayBuffer(4)
  const batches=Array.from({length:4},(_,i)=>offers.slice(i*25,i*25+25))
  const workers=batches.map(batch=>new Worker(new URL(import.meta.url),{workerData:{config:f.config,gate,batch}}))
  try{
    const ready=await Promise.all(workers.map(w=>once(w,'message')))
    assert.ok(ready.every(([msg])=>msg==='ready'))
    const done=Promise.all(workers.map(w=>once(w,'message')))
    const start=process.hrtime.bigint()
    Atomics.store(new Int32Array(gate),0,1)
    Atomics.notify(new Int32Array(gate),0)
    const replies=(await done).flat()
    const samples=replies.flatMap(({end,results})=>{
      assert.equal(results.length,25)
      return results.map(()=>Number(end-start)/1e6)
    }).sort((a,b)=>a-b)
    const results=replies.flatMap(r=>r.results)
    const winners=offers.filter((_,i)=>results[i].reserved).map(r=>r.quote.intent).sort()
    assert.equal(samples.length,100)
    assert.equal(winners.length,35)
    const inspect=()=>{
      const tickets=JSON.parse(f.inspect('wallet','SELECT body FROM simulation WHERE id=1')[0].body).tickets
      assert.equal(tickets.length,100)
      assert.equal(new Set(tickets.map(r=>r.intent)).size,100)
      assert.deepEqual(tickets.filter(r=>r.state==='reserved').map(r=>r.intent).sort(),winners)
      assert.ok(tickets.every(r=>r.captured===0&&r.held===(winners.includes(r.intent)?1000:0)))
      assert.equal(f.inspect('issuer','SELECT * FROM requests').length,0)
      assert.equal(f.inspect('issuer','SELECT * FROM evidence').length,0)
      assert.deepEqual(f.api.balance(card),{available:15000,held:35000,spent:0})
      assert.deepEqual(f.api.balance(travel),{available:90000,held:0,spent:0})
    }
    inspect()
    f.reopen()
    for(const batch of batches)assert.ok(f.api.offerBatch(batch).every(r=>!r.reserved))
    inspect()
    const p95Ms=samples[94]
    t.diagnostic(JSON.stringify({offers:samples.length,batchSize:25,p50Ms:samples[49],p95Ms,budgetMs:150,
      withinBudget:p95Ms<=150,batchMs:replies.map(({end})=>Number(end-start)/1e6),holds:winners.length,charges:0}))
    if(process.env.ZEBOT_W36_P8==='1')assert.ok(p95Ms<=150,'P8 reservation latency exceeded')
  }finally{await Promise.all(workers.map(w=>w.terminate()))}
})
for(const fault of ['before','after'])test('P8 W36 uncertain acknowledgement '+fault+' issuer receipt survives restart',t=>{
  const f=fixture(t)
  f.approve()
  assert.equal(f.api.offer(owner,quote()).reserved,true)
  f.clock.timeout=fault
  const start=process.hrtime.bigint()
  assert.throws(()=>f.api.submit(owner,'booking'),{code:'UNCERTAIN'})
  const report=f.api.status('booking')
  const flagMs=Number(process.hrtime.bigint()-start)/1e6
  assert.equal(report.uncertain,true)
  assert.equal(report.booked,false)
  assert.equal(report.state,'unknown')
  assert.equal(report.submitted,fault==='after')
  t.diagnostic(JSON.stringify({fault,flagMs,budgetMs:5000,withinBudget:flagMs<=5000}))
  assert.ok(flagMs<=5000)
  f.clock.timeout=undefined
  f.reopen()
  assert.equal(f.api.reconcile('booking').uncertain,true)
  assert.equal(f.api.submit(owner,'booking'),false)
  assert.equal(f.api.offer(owner,quote()).reserved,false)
  assert.deepEqual(f.api.balance(card),{available:30000,held:20000,spent:0})
  assert.equal(f.inspect('issuer','SELECT * FROM requests').length,Number(fault==='after'))
  if(fault==='after'){
    assert.equal(f.publish('capture'),true)
    assert.equal(f.publish('capture'),false)
    for(let i=0;i<2;i++){
      const result=f.api.reconcile('booking')
      assert.equal(result.uncertain,false)
      assert.equal(result.escalation,true)
      assert.equal(result.booked,false)
      assert.equal(f.api.submit(owner,'booking'),false)
      assert.deepEqual(f.api.balance(card),{available:30000,held:0,spent:20000})
    }
    assert.equal(f.inspect('issuer','SELECT * FROM requests').length,1)
    assert.equal(f.inspect('issuer','SELECT * FROM evidence').length,1)
  }
  assert.deepEqual(f.api.balance(travel),{available:90000,held:0,spent:0})
})
test('PL03 PL04 PX03 R08 owner confirmation, seller, fee and reset boundaries',t=>{
  for(const n of [19999,20000,20001]){
    const f=fixture(t),w=f.api
    const review=w.preview(terms)
    assert.equal(review.at,1000)
    assert.equal(review.terms.expiry,5000)
    assert.equal(w.offer(owner,quote(n)).reserved,false)
    assert.throws(()=>w.confirm({...review}))
    assert.throws(()=>w.confirm(review))
    f.clock.enabled=false
    assert.throws(()=>f.approve())
    f.clock.enabled=true
    f.approve()
    for(const patch of [{merchant:'other'},{fees:501},{alias:'concert'},{card:travel}])
      assert.equal(w.offer(owner,quote(n,patch)).reserved,false)
    assert.equal(w.offer(owner,quote(n)).reserved,n<=20000)
    assert.equal(w.offer(owner,quote(n)).reserved,false)
    assert.equal(w.submit(owner,'booking'),n<=20000)
    assert.equal(w.submit(owner,'booking'),false)
    assert.equal(f.inspect('issuer','SELECT * FROM requests').length,n<=20000?1:0)
    assert.equal(w.balance(travel).available,90000)
  }
})
test('AW36 X13 PL23 settlement and one independently accessible ticket required',t=>{
  const f=fixture(t)
  f.approve()
  assert.equal(f.api.offer(owner,quote(20000,{challenge:true})).state,'challenge')
  assert.equal(f.api.submit(owner,'booking'),false)
  f.publish('challenge')
  assert.equal(f.api.reconcile('booking').state,'reserved')
  assert.equal(f.api.submit(owner,'booking'),true)
  f.publish('authorized')
  f.publish('capture')
  f.publish('settled')
  f.publish('ticket')
  const proof=f.api.reconcile('booking')
  assert.equal(proof.booked,true)
  assert.equal(proof.ticket,'ticket')
  assert.equal(proof.net,20000)
  assert.equal(f.inspect('issuer','SELECT ref FROM evidence WHERE ref=\'capture\'').length,1)
  assert.equal(f.inspect('seller','SELECT ref FROM evidence')[0].ref,proof.ticket)
  f.reopen()
  assert.equal(f.api.reconcile('booking').booked,true)
  f.publish('missing')
  assert.equal(f.api.status('booking').booked,false)
  assert.equal(f.api.reconcile('booking').state,'dispute')
  assert.equal(f.api.submit(owner,'booking'),false)
})
test('AW36 expired challenge and late issuer settlement never permit duplicate purchase',t=>{
  const f=fixture(t)
  f.approve()
  f.api.offer(owner,quote(20000,{challenge:true}))
  f.clock.time=5000
  f.publish('challenge')
  f.publish('capture')
  f.publish('settled')
  const result=f.api.reconcile('booking')
  assert.deepEqual(result.blocked.map(r=>r.ref),['challenge','settled'])
  assert.equal(result.net,20000)
  assert.equal(result.escalation,true)
  assert.equal(result.booked,false)
  assert.equal(f.api.submit(owner,'booking'),false)
  assert.equal(f.inspect('issuer','SELECT * FROM requests').length,0)
})
test('T10 AV3-05 Q05 original 32500 lost reply, late charge without ticket, zero reorders',t=>{
  const f=fixture(t,35000)
  f.approve({...terms,cap:35000,taskCap:35000})
  for(const ok of [true,false])assert.equal(f.api.offer(owner,quote(32500)).reserved,ok)
  f.api.submit(owner,'booking')
  f.reopen()
  assert.equal(f.api.reconcile('booking').held,32500)
  assert.equal(f.api.submit(owner,'booking'),false)
  f.publish('authorized',32500)
  assert.equal(f.api.reconcile('booking').booked,false)
  f.publish('capture',32500)
  f.publish('settled',32500)
  for(let i=0;i<2;i++){
    f.reopen()
    const report=f.api.reconcile('booking')
    assert.equal(report.escalation,true)
    assert.equal(report.booked,false)
    assert.equal(report.disputeUntil,86401000)
    assert.equal(f.api.submit(owner,'booking'),false)
    assert.deepEqual(f.api.balance(card),{available:17500,spent:32500,held:0})
    assert.equal(f.api.balance(travel).available,90000)
  }
  assert.equal(f.inspect('issuer','SELECT * FROM requests').length,1)
})
test('PL14–23 freeze and revoke, late capture, dispute, partial refund and daily reconciliation',t=>{
  const f=fixture(t)
  f.approve()
  f.api.offer(owner,quote(20000,{challenge:true}))
  f.publish('challenge')
  f.api.reconcile('booking')
  f.api.submit(owner,'booking')
  f.api.freeze();f.api.revoke(card)
  f.clock.time+=86400000
  f.reopen()
  assert.equal(f.publish('capture'),true)
  assert.equal(f.publish('capture'),false)
  assert.throws(()=>f.publish('capture',10000))
  f.publish('missing')
  assert.equal(f.api.reconcile('booking').state,'dispute')
  for(const [refund,n] of [['partial',5000],['rest',15000]]){
    const before=f.api.balance(card).spent
    f.api.requestRefund('booking',refund,n)
    assert.equal(f.api.balance(card).spent,before)
    f.publish('refund',n,{refund,id:refund})
    f.reopen()
    const result=f.api.reconcile('booking')
    assert.equal(result.net,before-n)
    assert.equal(result.escalation,n===5000)
    assert.equal(result.booked,false)
    assert.equal(result.postings.filter(r=>r.ref===refund).length,1)
  }
  assert.equal(f.api.balance(card).available,50000)
  assert.equal(f.api.status('booking').state,'refunded')
  assert.equal(f.api.submit(owner,'booking'),false)
})
for(const seen of [true,false])test('PL18 premature refund cannot be revived by later request, previously observed='+seen,t=>{
  const f=fixture(t)
  f.approve();f.api.offer(owner,quote());f.api.submit(owner,'booking')
  f.publish('capture')
  if(!seen)f.api.reconcile('booking')
  f.publish('refund',20000,{refund:'refundX'})
  if(seen){
    const early=f.api.reconcile('booking')
    assert.deepEqual(early.blocked,[{source:'issuer',ref:'refund'}])
    assert.equal(early.net,20000)
  }
  f.api.requestRefund('booking','refundX',20000)
  for(let i=0;i<2;i++){
    if(i)f.reopen()
    assert.equal(f.publish('refund',20000,{refund:'refundX'}),false)
    const result=f.api.reconcile('booking')
    assert.equal(result.net,20000)
    assert.equal(result.credited,0)
    assert.equal(result.escalation,true)
    assert.deepEqual(result.blocked,[{source:'issuer',ref:'refund'}])
  }
  f.publish('refund',20000,{refund:'refundX',id:'fresh'})
  f.reopen()
  const result=f.api.reconcile('booking')
  assert.equal(result.net,0)
  assert.deepEqual(result.blocked,[{source:'issuer',ref:'refund'}])
  assert.deepEqual(result.postings.filter(p=>p.kind==='refund').map(p=>p.ref),['fresh'])
})
test('Q11 two independent issuers with event e25 each post exactly once',t=>{
  for(const f of [fixture(t),fixture(t)]){
    f.approve();f.api.offer(owner,quote());f.api.submit(owner,'booking')
    for(let i=0;i<2;i++){
      f.publish('capture',20000,{id:'e25'})
      assert.equal(f.api.reconcile('booking').net,20000)
    }
    assert.equal(f.inspect('issuer','SELECT * FROM evidence').length,1)
  }
})
test('Q28 full overcapture persists through replay and freezes reservations',t=>{
  const f=fixture(t)
  f.approve();f.api.offer(owner,quote());f.api.submit(owner,'booking')
  f.publish('capture',12000)
  f.clock.time=6000
  f.publish('capture',8001,{id:'late'})
  for(let i=0;i<2;i++){
    f.reopen()
    const result=f.api.reconcile('booking')
    assert.equal(result.net,20001)
    assert.equal(result.discrepancy,1)
    assert.equal(result.state,'dispute')
    assert.equal(f.api.offer(owner,quote()).state,'denied')
  }
})
test('R08 unmatched issuer charge remains visible without posting to another order',t=>{
  const f=fixture(t)
  f.approve()
  f.publish('capture',9000,{intent:'other',order:'other'})
  for(let i=0;i<2;i++){
    f.reopen()
    const report=f.api.reconcile('other')
    assert.equal(report.state,'unmatched')
    assert.equal(report.escalation,true)
    assert.deepEqual(report.postings,[{source:'issuer',kind:'capture',ref:'capture',amount:9000}])
    assert.equal(f.api.status('booking').net,0)
    assert.equal(f.api.offer(owner,quote()).reserved,false)
  }
})
test('X13 matching witnesses for another order and a substituted seller never prove booking',t=>{
  for(const order of ['other','booking']){
    const f=fixture(t)
    f.approve();f.api.offer(owner,quote());f.api.submit(owner,'booking')
    f.publish('capture',20000,{order})
    f.publish('settled',20000,{order})
    f.publish('ticket',20000,{order:'other'})
    const report=f.api.reconcile('booking')
    assert.equal(report.booked,false)
    assert.equal(report.ticket,null)
    assert.equal(report.escalation,true)
    assert.equal(f.api.submit(owner,'booking'),false)
  }
})
test('Q29 one instrument across workspaces and aliases permits one competing reservation',async t=>{
  const f=fixture(t)
  const a=quote(15000),b=quote(15000,{workspace:'personal',task:'other',event:'other',intent:'other',alias:'concert'})
  f.approve(a);f.approve(b)
  const gate=new SharedArrayBuffer(4)
  const workers=[a,b].map(q=>new Worker(new URL(import.meta.url),{workerData:{config:f.config,gate,q}}))
  t.after(()=>Promise.all(workers.map(w=>w.terminate())))
  await Promise.all(workers.map(w=>once(w,'message')))
  const done=Promise.all(workers.map(w=>once(w,'message')))
  Atomics.store(new Int32Array(gate),0,1)
  Atomics.notify(new Int32Array(gate),0)
  const results=(await done).flat()
  assert.equal(results.filter(r=>r.held).length,1)
  assert.equal(results.filter(r=>r.sent).length,1)
  assert.equal(f.inspect('issuer','SELECT * FROM requests').length,1)
  assert.equal(f.api.balance(card).held,15000)
})
}
