import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {CapabilityCeiling,GrantBook} from '../packages/policy/grants.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {LeaseWindow} from '../packages/fencing/index.ts'
import {authorizedDevices} from '../packages/devices/authorized.ts'
import {voiceSeats} from '../packages/voice/index.ts'
import {prepareHandoff} from '../packages/voice/handoff.ts'

// Adapt W19 PD27. The isolated owner retains its W04 session during a simulated
// transport outage. The observer reads the inventory separately from dispatch.
function setup(t){
  const clock={now:1000},events=[]
  const seats=voiceSeats({now:()=>clock.now,permit:()=>true,microphone:id=>id,
    inhibit:id=>events.push('inhibit '+id),silence:()=>{}})
  function create(id){
    const actor={principal:'alice',workspace:'office',account:'local',subject:'operator',bot:'ze',botRevision:'2',epoch:'7'}
    const identity={...actor,handle:id,channel:'desktop',generation:'1',applicationKeyRef:'oskey:app',
      osAccount:'alice',profileUnlocked:true,displayName:'Alice'}
    const connections=new ConnectionRegistry(()=>clock.now),sessions=new SessionTable([identity])
    const ring=new Keyring([{ref:'oskey:app',owner:'alice',locked:false}])
    const connection=connections.issue('alice','desktop')
    const grants=new GrantBook(),lease=new LeaseWindow()
    lease.accept(1,1000,20000,1000,0)
    const rules=['bell','status'].map(operation=>({capability:'simulation',operation}))
    const service=authorizedDevices({...actor,identity,connections,connection,sessions,ring,grants,lease,
      generation:'1',currentEpoch:()=>actor.epoch,ceiling:new CapabilityCeiling(rules),now:()=>clock.now,
      owner:{privateViewAllowed:(w,p)=>w===actor.workspace&&p===actor.principal}})
    t.after(()=>service.close())
    const peer=service.register('Notebook')
    grants.importState({...grants.exportState(),grants:rules.map(rule=>({...actor,...rule,id:rule.operation,
      version:'1',scope:peer.scope,startsAt:new Date(0).toISOString(),expiresAt:new Date(19000).toISOString(),state:'active'}))})
    const consent=(op='bell',allow=true)=>service.consent(peer.id,op,allow,op)
    consent();consent('status')
    let online=true,drop=false
    const transport={
      prepare:service.prepare,
      consent(...args){
        events.push('stop '+id)
        if(!online)throw Error('disconnected')
        const result=service.consent(...args)
        if(drop){online=false;throw Error('lost remote acknowledgement')}
        return result
      },
      probe(...args){
        if(!online)throw Error('disconnected')
        return service.probe(...args)
      },
      list:service.list
    }
    const seat=seats.open(id),handoff=prepareHandoff(seat,transport,peer)
    return {seat,handoff,service,peer,consent,ring,grants,sessions,lease,connection,connections,
      observe:()=>service.list()[0].bells,lose(){drop=true},disconnect(){online=false},
      reconnect(){online=true;drop=false}}
  }
  return {clock,events,a:create('north'),b:create('east')}
}

test('PD25 local stop precedes lost remote reply, unrelated seat continues and dependent input waits for signed proof',t=>{
  const {a,b,events,clock}=setup(t)
  const pending=a.service.prepare(a.peer.id,'bell')
  const turn=a.seat.press(),other=b.seat.press()
  turn.partial('Ze check phones')
  assert.equal(a.observe(),0)
  a.handoff.dispatch()
  a.lose()
  assert.equal(a.handoff.interrupt(),'unconfirmed')
  assert.equal(turn.signal.aborted,true)
  assert.deepEqual(events,['inhibit north','stop north'])
  assert.throws(()=>turn.final('Ze check phones',1))
  assert.throws(()=>a.handoff.dispatch())
  assert.throws(()=>a.handoff.readback())
  assert.throws(()=>a.handoff.handback(undefined))
  assert.equal(other.final('Ze check laptops',1).target,'laptops')
  b.handoff.dispatch()
  assert.deepEqual([a.observe(),b.observe()],[1,1])
  a.reconnect()
  const proof=a.handoff.readback()
  assert.throws(()=>a.handoff.handback({...proof}))
  assert.throws(()=>a.handoff.handback(proof)) // no renewed consent
  a.consent()
  assert.throws(pending)
  clock.now+=2999
  assert.throws(()=>a.handoff.handback(proof))
  assert.equal(a.observe(),1)
  clock.now++
  a.handoff.handback(proof)
  assert.throws(()=>a.handoff.handback(proof))
  assert.deepEqual([a.observe(),b.observe()],[2,1])
})

test('PD25 readback is scoped to one installation and stop, including identical names, IDs and counters',t=>{
  const {a,b,clock}=setup(t)
  for(const s of [a,b]){
    s.handoff.dispatch()
    assert.equal(s.handoff.interrupt(),'acknowledged')
  }
  const old=a.handoff.readback(),wrong=b.handoff.readback()
  assert.notEqual(a.peer.scope,b.peer.scope)
  a.handoff.interrupt()
  const current=a.handoff.readback()
  a.consent()
  clock.now+=3000
  assert.throws(()=>a.handoff.handback(old))
  assert.throws(()=>a.handoff.handback(wrong))
  assert.equal(a.observe(),1)
  a.handoff.handback(current)
  assert.equal(a.observe(),2)
})

test('PD25 interruption before delivery or an intervening operation never supplies positive readback',t=>{
  const {a,b}=setup(t)
  a.handoff.interrupt()
  assert.throws(()=>a.handoff.dispatch())
  assert.throws(()=>a.handoff.readback())
  b.handoff.dispatch()
  b.service.probe(b.peer.id,'bell')
  b.handoff.interrupt()
  assert.throws(()=>b.handoff.readback())
  assert.deepEqual([a.observe(),b.observe()],[0,2])
})

test('PD25 a stop that never reached the peer remains unconfirmed even with one observed input',t=>{
  const {a,clock}=setup(t)
  a.handoff.dispatch()
  a.disconnect()
  assert.equal(a.handoff.interrupt(),'unconfirmed')
  a.reconnect()
  clock.now+=3000
  assert.equal(a.observe(),1)
  assert.throws(()=>a.handoff.readback(),/held/)
  assert.throws(()=>a.handoff.handback(undefined),/held/)
  assert.throws(()=>a.seat.press())
  assert.equal(a.observe(),1)
})

test('PD25 consent, session, key, lease and second takeover rechecked after readback',t=>{
  for(const revoke of [a=>a.consent('bell',false),a=>a.consent('status',false),
    a=>a.grants.get('bell').state='revoked',a=>a.sessions.revokeNewGenerations(),
    a=>a.connections.close(a.connection),a=>a.ring.lock('oskey:app'),a=>a.lease.revoke(),
    a=>a.service.revoke(a.peer.id),a=>a.seat.hardwareStop()]){
    const {a,b,clock}=setup(t)
    a.handoff.dispatch()
    a.handoff.interrupt()
    const proof=a.handoff.readback()
    a.consent()
    clock.now+=3000
    revoke(a)
    assert.throws(()=>a.handoff.handback(proof))
    b.handoff.dispatch()
    assert.equal(b.observe(),1)
  }
})

test('PD25 a direct Stop retires prepared input even after handback',t=>{
  const {a,b,clock}=setup(t)
  const ticket=a.seat.hardwareStop()
  assert.throws(()=>a.handoff.dispatch())
  clock.now+=3000
  a.seat.handback(ticket)
  assert.throws(()=>a.handoff.dispatch())
  b.handoff.dispatch()
  assert.deepEqual([a.observe(),b.observe()],[0,1])
})

test('PD25 partial Stop All retires every outstanding dispatch, including one first tried after release',t=>{
  const {a,b,clock}=setup(t)
  const tickets=b.seat.press().partial('Ze stop all')
  assert.throws(()=>a.handoff.dispatch())
  assert.throws(()=>prepareHandoff(b.seat,b.service,b.peer))
  clock.now+=3000
  b.seat.handback(tickets.east)
  assert.throws(()=>b.handoff.dispatch())
  assert.deepEqual([a.observe(),b.observe()],[0,0])
})
