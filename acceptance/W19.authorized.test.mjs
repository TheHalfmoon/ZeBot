import test from 'node:test'
import assert from 'node:assert/strict'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {CapabilityCeiling,GrantBook} from '../packages/policy/grants.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {LeaseWindow} from '../packages/fencing/index.ts'
import {authorizedDevices} from '../packages/devices/authorized.ts'

// Reuse W13.authority.test.mjs owner fixture and W46 lease windows.
function setup(t){
  const actor={principal:'alice',workspace:'office',account:'local',subject:'operator',bot:'ze',botRevision:'2',epoch:'7'}
  const identity={...actor,handle:'session',channel:'desktop',generation:'1',applicationKeyRef:'oskey:app',
    osAccount:'alice',profileUnlocked:true,displayName:'Alice'}
  const connections=new ConnectionRegistry(Date.now),sessions=new SessionTable([identity])
  const ring=new Keyring([{ref:'oskey:app',owner:'alice',locked:false}])
  const rule={capability:'simulation',operation:'bell'}
  const grants=new GrantBook(),lease=new LeaseWindow()
  lease.accept(1,1000,5000,1000,0)
  const clock={now:1000,allowed:true}
  const access={...actor,connections,connection:connections.issue('alice','desktop'),identity,sessions,ring,
    generation:'1',currentEpoch:()=> '7',grants,ceiling:new CapabilityCeiling([rule]),lease,
    owner:{privateViewAllowed:(w,p)=>w==='office'&&p==='alice'&&clock.allowed},now:()=>clock.now}
  const service=authorizedDevices(access)
  t.after(()=>service.close())
  const {id,scope}=service.register('Notebook')
  const grant={...actor,...rule,id:'g1',version:'1',scope,startsAt:new Date(0).toISOString(),
    expiresAt:new Date(4000).toISOString(),state:'active'}
  grants.importState({...grants.exportState(),grants:[grant]})
  return {service,id,scope,clock,access}
}
test('W19 a grant belongs to one registration and consent is still required',t=>{
  const {service,id}=setup(t)
  const second=service.register('Other')
  assert.throws(()=>service.consent(second.id,'bell',true,'g1'))
  assert.throws(()=>service.prepare(id,'bell'))
  assert.throws(()=>service.consent(id,'status',true,'g1'))
  service.consent(id,'bell',true,'g1')
  const perform=service.prepare(id,'bell')
  assert.equal(perform().bells,1)
  assert.throws(perform)
  service.consent(id,'bell',false)
  assert.throws(()=>service.probe(id,'bell'))
})
test('W19 deferred requests recheck consent, session, owner, grant and continuity',t=>{
  for(const revoke of [f=>f.clock.allowed=false,f=>f.clock.now=5001,f=>f.clock.now=4001,
    f=>f.clock.now=999,f=>f.access.ring.lock('oskey:app'),f=>f.access.connections.close(f.access.connection),
    f=>f.access.grants.get('g1').state='revoked',f=>f.service.revoke(f.id),f=>f.service.close()]){
    const f=setup(t)
    f.service.consent(f.id,'bell',true,'g1')
    const perform=f.service.prepare(f.id,'bell')
    revoke(f)
    assert.throws(perform)
  }
})
test('W19 restart cannot inherit a prior device grant or session generation',t=>{
  const {access,id,scope,service}=setup(t)
  assert.throws(()=>authorizedDevices({...access,generation:'2'}))
  const next=authorizedDevices(access)
  t.after(()=>next.close())
  const other=next.register('Notebook')
  assert.equal(other.id,id)
  assert.notEqual(other.scope,scope)
  assert.throws(()=>next.consent(id,'bell',true,'g1'))
  next.close()
  assert.equal(service.list().length,1)
})

test('W19 changed grant contents withdraw active consent and invalidate pending probes',t=>{
  for(const patch of [{state:'revoked'},{id:'second'},{version:'2'},{expiresAt:new Date(4900).toISOString()},
    {delegatedTo:'alice'},{budget:'1'}]){
    const {service,id,access}=setup(t)
    service.consent(id,'bell',true,'g1')
    const send=service.prepare(id,'bell')
    const prior=structuredClone(access.grants.get('g1'))
    Object.assign(access.grants.get('g1'),patch)
    assert.throws(send)
    assert.deepEqual(service.list()[0].permissions,[])
    access.grants.importState({...access.grants.exportState(),grants:[prior]})
    assert.throws(()=>service.probe(id,'bell'))
    assert.equal(service.list()[0].bells,0)
    service.consent(id,'bell',true,'g1')
    assert.equal(service.probe(id,'bell').bells,1)
  }
})
test('W19 inventory drops expired grants and refuses indirect initial approval',t=>{
  const {service,id,access,clock}=setup(t)
  access.grants.get('g1').delegatedTo='alice'
  assert.throws(()=>service.consent(id,'bell',true,'g1'))
  delete access.grants.get('g1').delegatedTo
  service.consent(id,'bell',true,'g1')
  clock.now=4000
  assert.deepEqual(service.list()[0].permissions,[])
  assert.throws(()=>service.probe(id,'bell'))
})

test('W19 transient owner loss during inventory withdraws all pending approvals',t=>{
  const {service,id,clock}=setup(t)
  service.consent(id,'bell',true,'g1')
  const send=service.prepare(id,'bell')
  clock.allowed=false
  assert.throws(()=>service.list())
  clock.allowed=true
  assert.deepEqual(service.list()[0].permissions,[])
  service.consent(id,'bell',true,'g1')
  assert.throws(send)
  assert.equal(service.probe(id,'bell').bells,1)
})

// PD27 reuses the W04 session/grant fixture above and W46 lease revocation.
// A trusted coordinator withholds the next grant until independent readback.
test('PD27 interrupted handoff isolates the other seat and requires proof and fresh consent on reconnect',t=>{
  const a=setup(t), b=setup(t)
  assert.notEqual(a.scope,b.scope)
  for(const seat of [a,b])seat.service.consent(seat.id,'bell',true,'g1')
  const before=a.service.list()[0]
  const unrelated=b.service.prepare(b.id,'bell')
  const first=a.service.prepare(a.id,'bell'), pending=a.service.prepare(a.id,'bell')
  // Drop the reply after the signed operation ran. Do not use it as proof.
  assert.throws(()=>{first();throw Error('reply lost')},/reply lost/)
  assert.throws(first,/spent/)
  a.service.consent(a.id,'bell',false)
  // Capture the original peer's counter independently of its dropped reply.
  // Delivery of that observation to the coordinator is delayed until reconnect.
  const observe=seat=>({scope:seat.scope,...seat.service.list()[0]})
  const readback=observe(a)
  a.service.revoke(a.id)
  assert.deepEqual(a.service.list(),[])
  a.access.lease.revoke()
  assert.equal(a.access.sessions.revokeNewGenerations(),1)
  a.access.connections.close(a.access.connection)
  assert.equal(unrelated().bells,1)
  assert.throws(pending)

  const {identity,connections,grants}=a.access
  const connection=connections.issue(identity.principal,'desktop')
  const lease=new LeaseWindow()
  lease.accept(2,1000,5000,1000,0)
  const sessions=new SessionTable([identity,{...identity,handle:'renewed',generation:'2'}])
  sessions.importState({revokedGenerations:a.access.sessions.exportState().revokedGenerations})
  const access={...a.access,connection,lease,sessions}
  assert.throws(()=>authorizedDevices(access),/denied/)
  const next=authorizedDevices({...access,identity:{...identity,handle:'renewed'},generation:'2'})
  t.after(()=>next.close())
  const replacement=next.register(before.name)
  assert.equal(replacement.id,a.id)
  assert.notEqual(replacement.fingerprint,before.fingerprint)
  assert.throws(()=>next.consent(replacement.id,'bell',true,'g1'),/denied/)
  const dependent={...grants.get('g1'),id:'g2',scope:replacement.scope,state:'proposed'}
  grants.importState({...grants.exportState(),grants:[grants.get('g1'),dependent]})
  function reconcile(observation){
    if(observation?.scope!==a.scope||observation.fingerprint!==before.fingerprint||
      observation.bells!==before.bells+1)return false
    grants.get('g2').state='active'
    return true
  }
  assert.equal(reconcile(undefined),false)
  assert.equal(reconcile({scope:a.scope,...before}),false)
  // Same nickname, local number and count, but from the independent seat.
  assert.equal(reconcile(observe(b)),false)
  assert.throws(()=>next.consent(replacement.id,'bell',true,'g2'),/denied/)
  assert.throws(()=>next.prepare(replacement.id,'bell'))
  assert.equal(next.list()[0].bells,0)
  assert.equal(b.service.probe(b.id,'bell').bells,2)
  assert.equal(reconcile(readback),true)
  assert.throws(()=>next.prepare(replacement.id,'bell'))
  next.consent(replacement.id,'bell',true,'g2')
  const step=next.prepare(replacement.id,'bell')
  assert.throws(pending)
  assert.equal(step().bells,1)
  assert.throws(step,/spent/)
  assert.equal(next.list()[0].bells,1)
  assert.equal(b.service.list()[0].bells,2)
})

test('W19 P5 local simulated seats observe action and inhibit on consent withdrawal',t=>{
  const single=setup(t),pair=[setup(t),setup(t)]
  const sample={single:[],paired:[],inhibition:[]}
  const elapsed=start=>Number((performance.now()-start).toFixed(4))
  let seed=712
  function observe({service,id},label){
    service.consent(id,'bell',true,'g1')
    const before=service.list()[0].bells
    let start=performance.now()
    service.probe(id,'bell')
    const after=service.list()[0].bells
    const ms=elapsed(start)
    assert.equal(after,before+1)
    const pending=service.prepare(id,'bell')
    start=performance.now()
    service.consent(id,'bell',false)
    assert.throws(pending)
    const stop=elapsed(start)
    assert.equal(service.list()[0].bells,after)
    if(label){
      sample[label].push(ms)
      sample.inhibition.push(stop)
    }
  }
  for(let i=0;i<10;i++)for(const seat of [single,...pair])observe(seat)
  for(let i=0;i<100;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const both=()=>{for(const seat of pair)observe(seat,'paired')}
    if(seed>>>31)both()
    observe(single,'single')
    if(!(seed>>>31))both()
  }
  for(const [label,times] of Object.entries(sample)){
    const p95=times.toSorted((a,b)=>a-b)[Math.ceil(times.length*.95)-1]
    t.diagnostic(JSON.stringify({label,p95,ms:times}))
    assert.ok(Math.max(...times)<=(label==='inhibition'?150:250))
  }
})
