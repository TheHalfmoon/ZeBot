import {test} from 'node:test'
import assert from 'node:assert/strict'
import {voiceSeats} from '../packages/voice/index.ts'

function setup(){
  let clock=10,mic='desk',allowed=true
  const events=[]
  const seats=voiceSeats({now:()=>clock,permit:()=>allowed,microphone:()=>mic,
    inhibit:id=>events.push('stop '+id),silence:id=>events.push('quiet '+id)})
  return {seats,events,advance(ms){clock+=ms},swap(){mic='headset'},deny(){allowed=false}}
}
test('AW20 PH05–08 interrupt playback, correct in Arabic, preview only the final target',()=>{
  const {seats,events}=setup(),a=seats.open('north')
  const first=a.press()
  assert.throws(()=>a.press())
  assert.equal(first.partial('Ze check phones'),undefined)
  assert.equal(first.final('Ze check phones',1).target,'phones')
  const correction=a.press()
  assert.equal(a.preview(),null)
  assert.throws(()=>first.final('Ze check phones',1))
  assert.equal(correction.final('زي افحص اللابتوبات',0.93).target,'laptops')
  assert.deepEqual(a.preview(),{kind:'preview',target:'laptops'})
  assert.deepEqual(events,['quiet north','quiet north'])
  assert.equal(a.press().final('ze check all devices',0.79).kind,'clarify')
  assert.equal(a.preview(),null)
})
test('AW20 echo, microphone replacement, cancellation and permission loss discard callbacks',()=>{
  const f=setup(),a=f.seats.open('desk')
  const first=a.press()
  assert.equal(first.final('Ze check phones',1,true).kind,'clarify')
  const after=a.press()
  f.swap()
  assert.throws(()=>after.final('Ze check phones',1))
  assert.equal(after.signal.aborted,true)
  const next=a.press()
  next.cancel()
  assert.throws(()=>next.final('Ze check phones',1))
  const last=a.press()
  f.deny()
  assert.throws(()=>last.final('Ze check phones',1))
  assert.equal(a.preview(),null)
})
test('PD25 partial Stop and hardware interruption inhibit first, isolate siblings and require handback',()=>{
  const f=setup(),a=f.seats.open('north'),b=f.seats.open('east')
  const north=a.press(),east=b.press()
  const stop=north.partial('زي أوقف الكل')
  assert.equal(north.signal.aborted,true)
  assert.equal(east.signal.aborted,true)
  assert.throws(()=>north.final('Ze check laptops',1))
  assert.deepEqual(f.events.slice(-2).sort(),['stop east','stop north'])
  assert.throws(()=>a.press())
  f.advance(3000)
  a.handback(stop.north)
  b.handback(stop.east)
  const pending=a.press(),other=b.press()
  const proof=a.hardwareStop()
  assert.throws(()=>pending.final('Ze check phones',1))
  assert.equal(other.final('Ze check phones',1).target,'phones')
  f.advance(2999)
  assert.throws(()=>a.handback(proof))
  const latest=a.hardwareStop()
  f.advance(3000)
  assert.throws(()=>a.handback(proof))
  assert.throws(()=>a.press())
  a.handback(latest)
  assert.throws(()=>a.handback(latest))
  assert.equal(a.press().final('Ze check phones',1).target,'phones')
})
test('W20 timer expiry or clock rollback cannot reactivate a prior capture',()=>{
  for(const delta of [-1,300000]){
    const f=setup(),a=f.seats.open('desk'),turn=a.press()
    f.advance(delta)
    assert.throws(()=>turn.final('Ze check phones',1))
    assert.equal(turn.signal.aborted,true)
    assert.equal(a.preview(),null)
  }
})

test('W20 every final releases input and synchronous takeover wins',()=>{
  const a=setup().seats.open('desk')
  for(const phrase of ['Ze check phones','unrecognized']){
    const turn=a.press()
    turn.final(phrase,1)
    assert.equal(turn.signal.aborted,true)
  }
  const turn=a.press()
  turn.signal.addEventListener('abort',()=>a.hardwareStop())
  assert.throws(()=>turn.final('Ze check phones',1))
  assert.equal(a.preview(),null)
  assert.throws(()=>a.press())
})

test('W20 P5 two interleaved simulated seats, local abort and inhibit timing',t=>{
  const {seats,events,advance}=setup(),a=seats.open('a'),b=seats.open('b'),samples=[]
  for(let i=0;i<100;i++){
    const first=a.press(),second=b.press()
    const start=performance.now()
    const tickets=first.partial('Ze stop all')
    assert.ok(first.signal.aborted&&second.signal.aborted)
    assert.deepEqual(events.slice(-2),['stop a','stop b'])
    samples.push(+(performance.now()-start).toFixed(4))
    advance(3000)
    a.handback(tickets.a)
    b.handback(tickets.b)
  }
  t.diagnostic(JSON.stringify({label:'partial-stop-all',p95:samples.toSorted((a,b)=>a-b)[94],samples}))
})
