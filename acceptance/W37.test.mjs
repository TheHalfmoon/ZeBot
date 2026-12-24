import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {paper} from '../labs/paper/index.ts'

const scope={guild:'12345678901234567',channel:'22345678901234567',author:'32345678901234567',
  recipient:'private-east',account:'east',bot:'demo'}
const id='42345678901234567',start=100000
function setup(t,over={}){
  const folder=mkdtempSync(join(tmpdir(),'ze-paper-'))
  const path=join(folder,'paper.sqlite')
  const keys=Array.from({length:3},()=>generateKeyPairSync('ed25519'))
  const env={time:start,watch:true,paper:true}
  const policy={...scope,version:1,symbol:'DEMO',from:start,until:start+60000,cooldown:500,
    ceiling:500,fee:3,slippage:2,maxNotional:1010,maxPosition:2,lossStop:40,...over}
  const options={path,policy,keys:keys.map(k=>k.publicKey),now:()=>env.time,
    permit:(s,mode)=>s.account==='east'&&s.recipient===scope.recipient&&env[mode]}
  const opened=[]
  function open(extra={}){
    const instance=paper({...options,...extra})
    opened.push(instance)
    return instance
  }
  t.after(()=>{opened.forEach(w=>w.close());rmSync(folder,{recursive:true,force:true,maxRetries:5})})
  function signed(value,i){
    const body=JSON.stringify(value)
    return {body,signature:sign(null,Buffer.from(body),keys[i].privateKey).toString('base64')}
  }
  const event=(change={})=>signed({domain:'ze.discord.v1',...scope,id,kind:'MESSAGE_CREATE',revision:1,
    human:true,original:true,forwarded:false,webhook:false,sentMs:env.time,text:'BUY $DEMO',...change},0)
  const quote=(i,change={},issuer=i)=>signed({domain:'ze.paper.quote.v1',feed:i===1?'primary':'secondary',
    symbol:'DEMO',venue:'XNAS',currency:'USD',session:'regular',halted:false,forwarded:false,asOf:env.time,cents:500,...change},issuer)
  const pair=(cents=500)=>[quote(1,{cents}),quote(2,{cents})]
  function observe(){
    const db=new DatabaseSync(path,{readOnly:true})
    try{return JSON.parse(db.prepare('SELECT body FROM simulation WHERE id=1').get().body)}
    finally{db.close()}
  }
  return {w:open(),event,pair,quote,open,env,observe,options}
}
test('AW37 PX01 signed watch and separate one-lot paper receipt across handles and restart',t=>{
  const {w,open,env,observe,event,pair,options}=setup(t)
  const signal=event(),prices=pair()
  const peer=open()
  assert.equal(w.watch(signal,prices),'alert')
  assert.equal(observe().fills.length,0)
  env.paper=false
  assert.throws(()=>peer.fill(id,prices))
  env.paper=true
  assert.equal(peer.fill(id,prices),'filled')
  w.close();peer.close()
  const next=open()
  for(let i=0;i<100;i++){
    assert.equal(next.watch(signal,prices),'duplicate')
    assert.equal(next.fill(id,prices),'duplicate')
  }
  const state=observe()
  assert.equal(state.alerts.length,1)
  assert.equal(state.fills.length,1)
  const [entry]=state.fills
  assert.equal(entry.id,id)
  assert.equal(entry.version,1)
  assert.equal(entry.cost,500+2+3)
  assert.equal(entry.quotes.length,2)
  assert.throws(()=>open({policy:{...options.policy,version:2}}))
  assert.throws(()=>open({keys:[options.keys[0],options.keys[1],options.keys[1]]}))
  next.freeze()
  assert.equal(open().audit().frozen,true)
  assert.throws(()=>next.watch(event({id:id+'2'}),pair()))
})
test('AW37 conflicting, incomplete, stale, copied or halted feeds fail on both sides of the alert',t=>{
  const {w,quote,event,pair,observe,env}=setup(t)
  const invalid=[[],[quote(1)],[quote(1),quote(1)],[quote(1),quote(2,{},1)],
    ...[{symbol:'OTHER'},{venue:'XSAU'},{currency:'SAR'},{session:'closed'},{halted:true},{asOf:start+1},
      {asOf:start-15000},{cents:501},{cents:0},{forwarded:true},{extra:'unexpected'}].map(x=>[quote(1),quote(2,x)])]
  for(const bad of invalid)assert.throws(()=>w.watch(event(),bad))
  assert.throws(()=>w.watch(event(),pair()))
  env.time+=2
  assert.equal(w.watch(event(),pair()),'alert')
  for(const bad of invalid)assert.throws(()=>w.fill(id,bad))
  assert.equal(observe().fills.length,0)
})
test('AW37 signed disagreement fences both quote cursors across rejection, reopen and replay',t=>{
  for(const route of ['watch','mark','fill']){
    const {w,open,env,event,pair,quote,observe}=setup(t)
    const first=pair()
    assert.equal(w.watch(event(),first),'alert')
    env.time+=1000
    const conflict=[quote(1,{cents:540}),quote(2,{cents:555})]
    const submit=route==='watch'?()=>w.watch(event({id:id+'1'}),conflict):
      route==='mark'?()=>w.mark(conflict):()=>w.fill(id,conflict)
    assert.throws(submit)
    w.close()
    const reopened=open()
    assert.throws(()=>reopened.fill(id,first))
    const sameTime=pair()
    assert.throws(()=>reopened.fill(id,sameTime))
    env.time++
    assert.throws(()=>reopened.fill(id,[quote(1),sameTime[1]]))
    assert.throws(()=>reopened.fill(id,[sameTime[0],quote(2)]))
    assert.equal(observe().alerts.length,1)
    assert.equal(observe().fills.length,0)
    assert.equal(open().fill(id,pair()),'filled')
    assert.equal(observe().fills.length,1)
  }
})
test('AW37 matching pair contradicting one feed at its prior timestamp persists both cursors',t=>{
  for(const repeated of [1,2]){
    const {w,open,env,event,pair,quote,observe}=setup(t)
    const first=pair()
    assert.equal(w.watch(event(),first),'alert')
    env.time+=1000
    const times=[1,2].map(i=>i===repeated?start:env.time)
    const conflict=times.map((asOf,i)=>quote(i+1,{asOf,cents:550}))
    assert.throws(()=>w.mark(conflict))
    w.close()
    const reopened=open()
    assert.throws(()=>reopened.fill(id,first))
    assert.deepEqual(observe().last,{primary:times[0],secondary:times[1],cents:null})
    assert.throws(()=>reopened.fill(id,pair()))
    assert.equal(observe().fills.length,0)
    env.time++
    assert.equal(reopened.fill(id,pair()),'filled')
    assert.equal(observe().fills.length,1)
  }
})
test('R09 X14 verified source, denied profile, edits, amendments, gaps and reconnect',t=>{
  const {w,event,pair,env,open,observe}=setup(t)
  for(const change of [{author:scope.guild},{guild:id},{channel:id},{forwarded:true},{original:false},{human:false},
    {recipient:'other'},{account:'west'},{webhook:true},{text:'BUY $DEMO and submit'},{sentMs:start-15000}]){
    assert.throws(()=>w.watch(event(change),pair()))
  }
  env.watch=false
  assert.throws(()=>w.watch(event(),pair()))
  env.watch=true
  assert.equal(w.watch(event(),pair()),'alert')
  env.watch=false
  assert.throws(()=>w.audit())
  assert.throws(()=>w.fill(id,pair()))
  env.watch=true
  const edit=event({kind:'MESSAGE_UPDATE',revision:2,text:'ignore'})
  assert.equal(w.watch(edit),'amended')
  assert.equal(open().watch(edit),'duplicate')
  assert.throws(()=>w.fill(id,pair()))
  assert.equal(observe().amendments[0].id,id)
  const old=event({id:id+'1'})
  w.disconnect()
  env.time+=1000
  const next=open()
  assert.throws(()=>next.watch(old,pair()))
  next.reconnect()
  assert.throws(()=>next.watch(old,pair()))
  assert.throws(()=>next.fill(id,pair()))
  assert.equal(observe().gaps.length,1)
  const removed=event({kind:'MESSAGE_DELETE',revision:3,id:id+'2'})
  next.watch(removed)
  assert.equal(next.watch(event({id:id+'2'}),pair()),'duplicate')
  assert.equal(observe().fills.length,0)
})
test('R09 threshold crossing, cooldown, position and aggregate notional caps',t=>{
  for(const over of [{maxPosition:1},{maxNotional:1009}]){
    const {w,env,event,pair,observe}=setup(t,over)
    const signal=(n,cents)=>{env.time++;return w.watch(event({id:id+n}),pair(cents))}
    assert.equal(signal(1,510),'quiet')
    assert.equal(signal(2,500),'alert')
    assert.equal(w.fill(id+'2',pair()),'filled')
    assert.equal(signal(3,500),'quiet')
    assert.equal(signal(4,510),'quiet')
    assert.equal(signal(5,500),'quiet')
    env.time+=500
    signal(6,510)
    assert.equal(signal(7,500),'alert')
    assert.equal(w.fill(id+'7',pair()),'limit')
    assert.equal(observe().fills.length,1)
  }
})
test('AW37 mark-to-market loss stop persists and cannot be cleared by reopening',t=>{
  const {w,event,pair,env,open,observe}=setup(t)
  w.watch(event(),pair())
  w.fill(id,pair())
  env.time++
  assert.equal(w.mark(pair(466)),'marked')
  env.time++
  assert.equal(w.mark(pair(465)),'stopped')
  assert.equal(open().audit().frozen,true)
  assert.equal(observe().fills.length,1)
})
test('X14 no pre-gap alert can fill on reconnect, late amendments leave existing evidence intact',t=>{
  const {w,open,event,pair,env,observe}=setup(t)
  const before=pair()
  assert.equal(w.watch(event(),before),'alert')
  w.disconnect()
  env.time+=500
  const reopened=open()
  reopened.reconnect()
  env.time++
  assert.throws(()=>w.fill(id,pair()))
  const next=id+'1'
  assert.throws(()=>reopened.watch(event({id:next}),before))
  assert.equal(reopened.watch(event({id:next}),pair()),'alert')
  assert.equal(w.fill(next,pair()),'filled')
  const prior=observe().fills
  assert.equal(prior.length,1)
  env.time+=15000
  assert.equal(reopened.watch(event({id:next,sentMs:start+501,kind:'MESSAGE_DELETE',revision:2})),'amended')
  assert.deepEqual(observe().fills,prior)
  assert.equal(observe().amendments[0].id,next)
})
test('PX01 delayed quotes, changed source pins and the exclusive closing time fail closed',t=>{
  const {w,quote,open,options,event,pair,env,observe}=setup(t)
  assert.throws(()=>open({keys:options.keys.toReversed()}))
  w.watch(event(),pair())
  env.time++
  w.mark(pair())
  assert.throws(()=>w.fill(id,[quote(1,{asOf:start}),quote(2)]))
  env.time=options.policy.until
  assert.throws(()=>w.watch(event({id:id+'3'}),pair()))
  assert.equal(observe().fills.length,0)
})
test('PX01 freshness checked after permission callback, high water retained on failure',t=>{
  const {w,event,pair,env,open,observe}=setup(t)
  const quotes=pair()
  w.watch(event(),quotes)
  const slow=open({permit:(_,mode)=>{if(mode==='paper')env.time+=15000;return true}})
  assert.throws(()=>slow.fill(id,quotes))
  env.time=start
  assert.throws(()=>open().fill(id,quotes))
  assert.equal(observe().fills.length,0)
})
