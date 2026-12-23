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
