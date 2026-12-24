import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {labWallet} from '../labs/wallet/zebot-zecard-lab.mjs'
import {openWallet,statement} from '../labs/wallet/index.ts'

const card='demo-ticket',travel='demo-travel'
const actor={workspace:'office',profile:'alice',bot:'finance',task:'purchase'}
const terms={...actor,intent:'booking',event:'show',date:'2028-09-01',zone:'east',merchant:'seller',
  alias:'ticket',card,quantity:1,currency:'SAR',start:1000,expiry:5000,cap:20000,taskCap:20000}
const quote={...terms,price:19000,fees:1000,allIn:20000,validUntil:4500,available:true,
  primarySale:true,extras:false,recurring:false,challenge:false}
function setup(t,changes={}){
  const dir=mkdtempSync(join(tmpdir(),'wallet-lab-'))
  const issuer=generateKeyPairSync('ed25519'),seller=generateKeyPairSync('ed25519')
  const config={file:join(dir,'sim.sqlite'),issuer:issuer.publicKey,seller:seller.publicKey,
    totalCap:100000,transactionCap:35000,
    cards:[{card,aliases:['ticket','concert'],balance:50000,cap:35000},
      {card:travel,aliases:['travel'],balance:90000,cap:90000}],
    bots:[{bot:'finance',cap:35000},{bot:'assistant',cap:35000}],...changes}
  const clock={now:1000,allowed:true}
  const open=()=>openWallet({...config,now:()=>clock.now,permit:a=>{
    clock.onPermit?.()
    return clock.allowed&&a.profile==='alice'
  }})
  let wallet=open()
  t.after(()=>{wallet.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  let counter=0
  const evidence=(kind,patch={})=>{
    const event={id:'e'+(++counter),kind,intent:'booking',card,merchant:'seller',event:'show',quantity:1,
      currency:'SAR',amount:20000,order:'order',...patch}
    const signer=['ticket','missing'].includes(kind)?seller:issuer
    return ()=>wallet.observe(event,sign(null,statement(event),signer.privateKey))
  }
  return {config,clock,evidence,get wallet(){return wallet},reopen(){wallet.close();wallet=open()}}
}
if(!isMainThread){
  const {config,gate,offers}=workerData
  const w=openWallet({...config,now:()=>1000,permit:()=>true})
  const signal=new Int32Array(gate)
  parentPort.postMessage('ready')
  assert.notEqual(Atomics.wait(signal,0,0,10000),'timed-out')
  try{
    const results=workerData.batch?w.offerBatch(offers.map(q=>({actor:q,quote:q})))
      .map(outcome=>({...outcome,end:process.hrtime.bigint()})):offers.map(q=>{
      const outcome=w.offer(q,q)
      return workerData.measure?{...outcome,end:process.hrtime.bigint()}:outcome
    })
    parentPort.postMessage(results)
  }finally{w.close()}
}else{

// Same W25 barrier and SQLite owner as the two-worker correctness test.
// All 100 offers are queued before release. Include queue time in latency.
for(const batch of [false,true])test((batch?'P8 local burst':'W25 unbatched baseline')+
  ' of 100 queued offers across four synthetic owners',async t=>{
  const {wallet,config}=setup(t)
  const requests=Array.from({length:100},(_,i)=>({...quote,task:'t'+i,intent:'i'+i,event:'e'+i,
    price:999,fees:1,allIn:1000,alias:i%2?'concert':'ticket',bot:i%2?'assistant':'finance'}))
  for(const q of requests)wallet.arm(q)
  const gate=new SharedArrayBuffer(4)
  const workers=Array.from({length:4},(_,i)=>new Worker(new URL(import.meta.url),{
    workerData:{gate,config,offers:requests.slice(i*25,(i+1)*25),measure:true,batch}}))
  t.after(()=>Promise.all(workers.map(worker=>worker.terminate())))
  const ready=await Promise.all(workers.map(w=>once(w,'message')))
  assert.ok(ready.every(([msg])=>msg==='ready'))
  const responses=Promise.all(workers.map(w=>once(w,'message')))
  const start=process.hrtime.bigint()
  Atomics.store(new Int32Array(gate),0,1)
  Atomics.notify(new Int32Array(gate),0)
  const rows=(await responses).flat(2)
  const samples=rows.map(r=>Number(r.end-start)/1e6).sort((a,b)=>a-b)
  assert.equal(rows.length,100)
  assert.equal(rows.filter(r=>r.reserved).length,35)
  assert.deepEqual(wallet.balance(card),{available:15000,held:35000,spent:0})
  assert.equal(wallet.balance(travel).available,90000)
  t.diagnostic(JSON.stringify({batchSize:batch?25:1,p95Ms:samples[94],budgetMs:150,withinBudget:samples[94]<=150,samples}))
})

test('W25 bounded queue checks actors, duplicate intents and caps against staged holds',t=>{
  const {wallet}=setup(t)
  const other={...quote,task:'other',event:'other',intent:'other'}
  wallet.arm(terms)
  wallet.arm(other)
  const first={actor,quote}
  assert.throws(()=>wallet.offerBatch([]))
  assert.throws(()=>wallet.offerBatch(Array(26).fill(first)))
  const result=wallet.offerBatch([{actor:other,quote},first,first,{actor:other,quote:other}])
  assert.deepEqual(result.map(row=>row.reserved),[false,true,false,false])
  assert.equal(wallet.balance(card).held,quote.allIn)
  assert.equal(wallet.submit(actor,terms.intent),true)
  assert.equal(wallet.submit(actor,terms.intent),false)
})

for(const fault of ['expiry','revoke','error'])test('W25 queued '+fault+' retains clock without partial reservation',t=>{
  const f=setup(t)
  const other={...quote,task:'other',event:'other',intent:'other',price:9000,allIn:10000}
  f.wallet.arm(terms)
  f.wallet.arm(other)
  let calls=0
  f.clock.onPermit=()=>{
    if(++calls===4){
      f.clock.now=3000
      if(fault==='revoke')f.clock.allowed=false
      if(fault==='error')throw Error('Authority unavailable')
    }
  }
  const first=fault==='expiry'?{...quote,validUntil:3000}:quote
  assert.throws(()=>f.wallet.offerBatch([{actor,quote:first},{actor:other,quote:other}]))
  assert.equal(calls,4)
  delete f.clock.onPermit
  f.clock.allowed=true
  f.reopen()
  f.clock.now=2999
  assert.throws(()=>f.wallet.balance(card))
  f.clock.now=3000
  assert.equal(f.wallet.balance(card).held,0)
  assert.equal(f.wallet.status(terms.intent).state,'watching')
  assert.equal(f.wallet.status(other.intent).state,'watching')
})

test('W25 frozen C06 simulator preserves the original inclusive single-ticket baseline',()=>{
  const w=labWallet(':memory:',()=>1000)
  try{
    w.addCard(card,'Tickets',50000)
    w.arm(terms)
    assert.equal(w.offer(actor.task,actor.bot,quote),'simulated')
    assert.equal(w.offer(actor.task,actor.bot,quote),'simulated')
    assert.equal(w.status(card).balance,30000)
  }finally{w.close()}
})

test('PL01 PL02 PL05–13 fee-inclusive ceilings, alias, merchant, quantity and exclusive time',t=>{
  for(const total of [19999,20000,20001]){
    const {wallet:w}=setup(t)
    w.arm(terms)
    const q={...quote,price:total-1000,allIn:total}
    for(const bad of [{merchant:'other'},{alias:'concert'},{card:travel},{currency:'USD'},{quantity:2},
      {validUntil:1000},{date:'2028-09-02'},{zone:'west'},{event:'other'},{available:false},
      {extras:true},{recurring:true},{primarySale:false},{fees:undefined},{fees:1001},{fees:-1},{price:1.2}])
      assert.equal(w.offer(actor,{...q,...bad}).reserved,false)
    assert.equal(w.offer(actor,q).reserved,total<=20000)
    assert.equal(w.offer(actor,q).reserved,false)
    assert.equal(w.balance(card).held,total<=20000?total:0)
    assert.equal(w.balance(travel).available,90000)
  }
  for(const changes of [{transactionCap:19999},{totalCap:19999},{bots:[{bot:'finance',cap:19999}]},
    {cards:[{card,aliases:['ticket'],cap:19999,balance:30000}]},
    {cards:[{card,aliases:['ticket'],cap:30000,balance:19999}]}]){
    const f=setup(t,changes)
    f.wallet.arm(terms)
    assert.equal(f.wallet.offer(actor,quote).reserved,false)
  }
  const f=setup(t)
  f.wallet.arm({...terms,taskCap:19999})
  assert.equal(f.wallet.offer(actor,quote).reserved,false)
})

for(const replay of [true,false])test('AW25 separate SQLite connections race '+(replay?'one business intent':'two offers under one shared card cap'),async t=>{
  const {wallet,config}=setup(t)
  const one={...quote,cap:35000,taskCap:35000,price:32000,fees:500,allIn:32500}
  const two=replay?{...one}:{...one,workspace:'other',bot:'assistant',alias:'concert',task:'second',intent:'second',event:'concert'}
  wallet.arm(one)
  if(!replay)wallet.arm(two)
  const gate=new SharedArrayBuffer(4)
  const workers=[one,two].map(q=>new Worker(new URL(import.meta.url),{workerData:{gate,config,offers:[q]}}))
  t.after(()=>Promise.all(workers.map(worker=>worker.terminate())))
  const ready=await Promise.all(workers.map(worker=>once(worker,'message')))
  assert.ok(ready.every(([message])=>message==='ready'))
  const responses=Promise.all(workers.map(worker=>once(worker,'message')))
  Atomics.store(new Int32Array(gate),0,1)
  Atomics.notify(new Int32Array(gate),0)
  const wins=(await responses).flat(2).filter(r=>r.reserved)
  assert.equal(wins.length,1)
  assert.deepEqual(wallet.balance(card),{available:17500,held:32500,spent:0})
  assert.equal(wallet.balance(travel).available,90000)
  if(replay){
    assert.equal(wallet.submit(actor,'booking'),true)
    assert.equal(wallet.submit(actor,'booking'),false)
    assert.equal(wallet.offer(actor,two).state,'unknown')
  }
})

test('PB07 a permitted caller cannot reserve another actor’s quote',t=>{
  const {wallet}=setup(t)
  wallet.arm(terms)
  for(const patch of [{workspace:'other'},{profile:'other'},{bot:'assistant'},{task:'other'}]){
    assert.deepEqual(wallet.offer(actor,{...quote,...patch}),{reserved:false,state:'denied'})
    assert.equal(wallet.submit(actor,terms.intent),false)
    assert.equal(wallet.balance(card).held,0)
  }
  assert.equal(wallet.offer(actor,quote).reserved,true)
  assert.equal(wallet.offer(actor,{...quote,profile:'other'}).state,'denied')
})

test('PB07 profile and task authority, challenge interruption, freeze and expiry',t=>{
  const f=setup(t)
  const w=f.wallet
  f.clock.allowed=false
  assert.throws(()=>w.arm(terms))
  f.clock.allowed=true
  w.arm(terms)
  for(const patch of [{profile:'other'},{task:'other'},{workspace:'other'},{bot:'assistant'}])
    assert.equal(w.offer({...actor,...patch},quote).reserved,false)
  assert.equal(w.offer(actor,{...quote,challenge:true}).state,'challenge')
  assert.equal(w.submit(actor,'booking'),false)
  f.reopen()
  assert.equal(f.wallet.submit(actor,'booking'),false)
  f.evidence('challenge')()
  f.clock.allowed=false
  assert.equal(f.wallet.submit(actor,'booking'),false)
  f.clock.allowed=true
  f.clock.now=4500
  assert.equal(f.wallet.submit(actor,'booking'),false)
  f.clock.now=1000
  assert.throws(()=>f.wallet.submit(actor,'booking'))
  f.clock.now=5000
  f.wallet.freeze()
  assert.equal(f.wallet.submit(actor,'booking'),false)
})

for(const phase of ['arm','offer','submit','denied','exception']){
  test('W25 late authority at '+phase+' retains expiry across restart',t=>{
    const f=setup(t)
    const until=phase==='arm'?terms.expiry:quote.validUntil
    if(phase!=='arm')f.wallet.arm(terms)
    if(!['arm','offer'].includes(phase))assert.equal(f.wallet.offer(actor,quote).reserved,true)
    f.clock.onPermit=()=>{
      f.clock.now=until
      if(phase==='denied')f.clock.allowed=false
      if(phase==='exception')throw Error('Lost authority')
    }
    if(phase==='arm')assert.throws(()=>f.wallet.arm(terms))
    else if(phase==='offer')assert.equal(f.wallet.offer(actor,quote).reserved,false)
    else if(phase==='exception')assert.throws(()=>f.wallet.submit(actor,terms.intent),/Lost authority/)
    else assert.equal(f.wallet.submit(actor,terms.intent),false)
    delete f.clock.onPermit
    f.clock.allowed=true
    f.reopen()
    f.clock.now=until-1
    assert.throws(()=>f.wallet.status(terms.intent))
    f.clock.now=until
    const expected=phase==='arm'?undefined:phase==='offer'?'watching':'reserved'
    assert.equal(f.wallet.status(terms.intent)?.state,expected)
    assert.equal(f.wallet.balance(card).held,expected==='reserved'?quote.allIn:0)
    assert.equal(f.wallet.submit(actor,terms.intent),false)
  })
}

test('AW25 unknown charge survives freeze, expiry and reopen. Missing ticket requires dispute and confirmed refund',t=>{
  const f=setup(t)
  const w=f.wallet
  w.arm(terms)
  assert.equal(w.offer(actor,quote).reserved,true)
  assert.equal(w.submit(actor,'booking'),true)
  assert.equal(w.submit(actor,'booking'),false)
  w.freeze()
  f.clock.now=9000
  f.reopen()
  const next=f.wallet
  assert.equal(next.status('booking').state,'unknown')
  assert.equal(next.balance(card).held,20000)
  assert.equal(next.offer(actor,quote).reserved,false)
  assert.throws(()=>next.observe({},Buffer.alloc(64)))
  f.evidence('authorized')()
  const charge=f.evidence('capture')
  assert.equal(charge(),true)
  assert.equal(charge(),false)
  f.evidence('settled')()
  f.evidence('ticket')()
  assert.equal(next.status('booking').state,'fulfilled')
  f.evidence('missing')()
  assert.equal(next.status('booking').state,'dispute')
  assert.ok(next.status('booking').disputeUntil>f.clock.now)
  next.requestRefund('booking','part',5000)
  assert.equal(next.balance(card).spent,20000)
  const refund=f.evidence('refund',{refund:'part',amount:5000})
  assert.equal(refund(),true)
  assert.equal(refund(),false)
  assert.deepEqual(next.balance(card),{available:35000,held:0,spent:15000})
  assert.equal(next.balance(travel).available,90000)
  assert.equal(next.submit(actor,'booking'),false)
})

test('W25 final absence alone can release submitted funds. Overcapture posts the full discrepancy',t=>{
  for(const kind of ['absent','capture']){
    const f=setup(t)
    const w=f.wallet
    w.arm(terms);w.offer(actor,quote);w.submit(actor,'booking')
    if(kind==='absent'){
      f.evidence('absent',{amount:0})()
      assert.equal(w.balance(card).available,50000)
      assert.equal(w.submit(actor,'booking'),false)
    }else{
      f.evidence('capture',{amount:20100})()
      assert.equal(w.status('booking').state,'dispute')
      assert.equal(w.balance(card).available,29900)
      assert.equal(w.balance(card).spent,20100)
      assert.equal(w.status('booking').excess,100)
    }
  }
})

test('W25 issuer reference replay, seller mismatch and cumulative capture across an interrupted challenge',t=>{
  const f=setup(t),w=f.wallet
  w.arm(terms)
  assert.equal(w.offer(actor,{...quote,challenge:true}).state,'challenge')
  f.evidence('challenge')()
  assert.equal(w.submit(actor,'booking'),true)
  f.evidence('authorized')()
  const partial=f.evidence('capture',{amount:5000,id:'portion'})
  partial()
  assert.equal(partial(),false)
  assert.deepEqual(w.balance(card),{available:30000,held:15000,spent:5000})
  assert.throws(f.evidence('capture',{amount:10000,id:'portion'}))
  f.evidence('capture',{amount:15000})()
  f.evidence('settled')()
  assert.equal(w.status('booking').state,'settled')
  assert.throws(()=>w.requestRefund('booking','tooMuch',20001))
  f.evidence('ticket',{order:'wrong'})()
  assert.equal(w.status('booking').state,'dispute')
  assert.equal(w.audit().length,6)
  assert.deepEqual(w.balance(card),{available:30000,held:0,spent:20000})
})

test('W25 per-instrument revocation persists and cannot move the mandate to a different card',t=>{
  const f=setup(t)
  f.wallet.arm(terms)
  f.wallet.revoke(card)
  f.reopen()
  assert.equal(f.wallet.offer(actor,quote).reserved,false)
  assert.equal(f.wallet.offer(actor,{...quote,card:travel,alias:'travel'}).reserved,false)
  assert.equal(f.wallet.balance(travel).available,90000)
})
}
