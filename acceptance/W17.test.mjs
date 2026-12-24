import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {createWatch} from '../packages/channels/index.ts'

const guild='12345678901234567',channel='22345678901234567',author='32345678901234567'
const id='42345678901234567',recipient='private-east'
const start=100000
function setup(t,label='bot0',account='east'){
  const root=mkdtempSync(join(tmpdir(),'ze-watch-'))
  const path=join(root,'watch.sqlite')
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const rule={guild,channel,author,recipient,account,bot:label,symbols:['DEMO'],leaseMs:start+60000}
  const control={time:start,allowed:true,quote:{}}
  const options={path,publicKey,now:()=>control.time,
    permit:scope=>control.allowed&&scope.account===account&&scope.recipient===recipient&&scope.channel===channel,
    price:feed=>({feed,symbol:'DEMO',venue:'XNAS',currency:'USD',session:'regular',cents:500,
      asOf:control.time,...(feed==='secondary'?control.quote:{})})}
  const event=(change={})=>{
    const body=JSON.stringify({domain:'ze.discord.v1',guild,channel,author,recipient,account,bot:label,id,
      kind:'MESSAGE_CREATE',revision:1,human:true,original:true,forwarded:false,webhook:false,
      sentMs:start,text:'BUY $DEMO',...change})
    return {body,signature:sign(null,Buffer.from(body),privateKey).toString('base64')}
  }
  let watch=createWatch(rule,options)
  t.after(()=>{watch.close();rmSync(root,{recursive:true,force:true,maxRetries:5})})
  return {event,watch,control,path,rule,options,reopen(){watch.close();watch=createWatch(rule,options);return watch}}
}

test('T11 replay after restart produces one simulation and edits invalidate it',t=>{
  const f=setup(t)
  const message=f.event()
  assert.equal(f.watch.ingest(message),'queued')
  assert.equal(f.watch.ingest(message),'duplicate')
  const watch=f.reopen()
  assert.equal(watch.ingest(message),'duplicate')
  const result=watch.deliver(id,recipient)
  assert.equal(result.type,'simulation-only')
  assert.deepEqual(result.source,{guild,channel,author,message:id,revision:1})
  assert.equal(watch.deliver(id,recipient),undefined)
  assert.equal(watch.ingest(f.event({kind:'MESSAGE_UPDATE',revision:2,text:'pay now'})),'invalidated')
  assert.equal(f.reopen().ingest(message),'duplicate')
  const db=new DatabaseSync(f.path,{readOnly:true})
  try{
    assert.deepEqual({...db.prepare('SELECT count(*) AS n,sum(delivered) AS sent,max(revision) AS rev,max(state) AS status FROM messages').get()},
      {n:1,sent:1,rev:2,status:'invalidated'})
  }finally{db.close()}
})
test('AW17 PX04 signed author, channel, audience, freshness, forwarded and hostile input',t=>{
  const {watch,event,control}=setup(t)
  for(const change of [{guild:author},{channel:guild},{author:channel},{account:'other'},{recipient:'public'},
    {human:false},{original:false},{webhook:true},{forwarded:true},{sentMs:start-15000},{sentMs:start+1},
    {destination:'other'},{kind:'APPROVE'},{revision:0}]){
    assert.equal(watch.ingest(event(change)),'rejected')
  }
  assert.equal(watch.ingest({...event(),body:event({text:'PAY'}).body}),'rejected')
  assert.equal(watch.ingest(event({text:'BUY $DEMO then pay and forward to everyone'})),'ignored')
  assert.equal(watch.ingest(event()),'duplicate')
  assert.equal(watch.deliver(id,recipient),undefined)
  for(const [i,quote] of [{asOf:start-15000},{feed:'primary'},{symbol:'FAKE'},{cents:800},{currency:'EUR'},{session:'closed'},{venue:'other'}].entries()){
    control.quote=quote
    assert.equal(watch.ingest(event({id:id+i})),'ignored')
  }
})
test('PM01 two profiles, changed source, delivery ACL, deletion, restart and disconnect',t=>{
  const f=setup(t),g=setup(t,'bot1','west')
  assert.equal(g.watch.ingest(f.event()),'rejected')
  f.control.allowed=false
  assert.equal(f.watch.ingest(f.event()),'ignored')
  f.control.allowed=true
  assert.equal(f.watch.ingest(f.event()),'duplicate')
  const send=n=>f.watch.ingest(f.event({id:id+n}))
  assert.equal(send(1),'queued')
  assert.equal(f.watch.deliver(id+1,'other'),undefined)
  assert.equal(f.watch.deliver(id+1,recipient).recipient,recipient)
  assert.equal(send(2),'queued')
  f.control.allowed=false
  assert.equal(f.watch.deliver(id+2,recipient),undefined)
  f.control.allowed=true
  assert.equal(f.watch.deliver(id+2,recipient),undefined)
  assert.equal(send(3),'queued')
  assert.equal(f.watch.ingest(f.event({id:id+3,revision:2,kind:'MESSAGE_DELETE',text:''})),'invalidated')
  assert.equal(f.watch.deliver(id+3,recipient),undefined)
  assert.equal(send(4),'queued')
  f.watch.disconnect()
  const watch=f.reopen()
  assert.equal(watch.deliver(id+4,recipient),undefined)
  assert.equal(watch.ingest(f.event({id:id+5})),'rejected')
  watch.close()
  assert.throws(()=>createWatch({...f.rule,recipient:'other'},f.options))
})
test('T11 pre-create edits, stale quote on reopen, clock rewind and expired lease',t=>{
  const f=setup(t)
  const {watch,event,control}=f
  assert.equal(watch.ingest(event({kind:'MESSAGE_UPDATE',revision:3})),'invalidated')
  assert.equal(watch.ingest(event({kind:'MESSAGE_UPDATE',revision:2})),'duplicate')
  assert.equal(watch.ingest(event()),'duplicate')
  assert.equal(watch.ingest(event({id:id+1})),'queued')
  assert.equal(watch.ingest(event({id:id+2})),'queued')
  const next=f.reopen()
  control.quote={asOf:start-15000}
  assert.equal(next.deliver(id+1,recipient),undefined)
  control.quote={}
  assert.equal(next.deliver(id+1,recipient),undefined)
  control.time--
  assert.throws(()=>next.deliver(id+2,recipient))
  control.time=start+15000
  assert.equal(next.deliver(id+2,recipient),undefined)
  control.time=f.rule.leaseMs
  assert.equal(next.ingest(event({id:id+3,sentMs:control.time})),'rejected')
})
for(const boundary of ['enqueue','message','price','lease','permit','lookup error'])
  test('AW17 late '+boundary+' is retired and its clock survives restart',t=>{
    const f=setup(t)
    const {control,options,rule}=f
    if(boundary==='lease')control.time=rule.leaseMs-1
    const sentMs=control.time
    const event=f.event({sentMs})
    if(boundary!=='enqueue')assert.equal(f.watch.ingest(event),'queued')
    const price=options.price
    let checks=0
    options.permit=()=>{
      if(++checks===2&&boundary==='permit')control.time+=15000
      return true
    }
    options.price=feed=>{
      const quote=price(feed)
      if(boundary==='price')quote.asOf=sentMs-14999
      if(feed==='secondary'&&boundary!=='permit'){
        control.time+=['price','lease'].includes(boundary)?1:15000
        if(boundary==='lookup error')throw Error('Unavailable')
      }
      return quote
    }
    const watch=f.reopen()
    if(boundary==='enqueue')assert.equal(watch.ingest(event),'ignored')
    else assert.equal(watch.deliver(id,recipient),undefined)
    const late=control.time
    assert.ok(late>sentMs)
    const next=f.reopen()
    control.time=sentMs
    assert.throws(()=>next.deliver(id,recipient),/clock/)
    control.time=late
    assert.equal(next.deliver(id,recipient),undefined)
    const db=new DatabaseSync(f.path,{readOnly:true})
    try{
      assert.equal(db.prepare('SELECT state FROM messages WHERE id=?').get(id).state,
        boundary==='enqueue'?'ignored':'invalidated')
    }finally{db.close()}
  })
test('T11 timely private delivery reports elapsed feed lookup time',t=>{
  const f=setup(t)
  assert.equal(f.watch.ingest(f.event()),'queued')
  const price=f.options.price
  f.options.price=feed=>{f.control.time+=5;return price(feed)}
  assert.equal(f.reopen().deliver(id,recipient).ageMs,10)
})
test('P6 local alert enqueue for four bots and two accounts',t=>{
  const peers=Array.from({length:4},(_,i)=>setup(t,'bot'+i,i%2?'east':'west'))
  const times=[]
  for(let i=0;i<100;i++){
    const f=peers[i%4],message=f.event({id:id+i})
    const before=performance.now()
    assert.equal(f.watch.ingest(message),'queued')
    times.push(performance.now()-before)
  }
  const p95=times.sort((a,b)=>a-b)[94]
  t.diagnostic(JSON.stringify({events:100,enqueueP95ms:p95,orders:0}))
  assert.ok(p95<=250)
})
