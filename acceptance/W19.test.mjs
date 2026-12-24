import test from 'node:test'
import assert from 'node:assert/strict'
import {Registry} from '../packages/devices/index.ts'

test('Revocation fences pending work even after same-name replacement', () => {
  const registry = new Registry()
  const old = registry.admit('owner','phone','first','Desk')
  const pending = registry.bind(old)
  assert.throws(()=>registry.admit('owner','phone','second','Desk'))
  assert.throws(()=>registry.revoke({...old,epoch:2}))
  assert.equal(pending(), true)
  registry.revoke(old)
  assert.throws(()=>registry.revoke(old))
  assert.throws(()=>registry.admit('owner','phone','first','Desk'))
  assert.throws(()=>registry.admit('other','phone','second','Desk'))
  const next = registry.admit('owner','phone','second','Desk')
  assert.equal(next.epoch,3)
  assert.equal(pending(),false)
  assert.throws(()=>registry.bind(old))
  assert.throws(()=>registry.bind({...next,instance:'first'}))
  assert.equal(registry.bind(next)(),true)
  assert.throws(()=>registry.admit('owner','another','second','Desk'))
})
import {generateKeyPairSync, sign} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DeviceOwner} from '../packages/devices/index.ts'

function peer(instance='first') {
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  return {
    info:{device:'phone',instance,nickname:'Desk',key:publicKey.export({type:'spki',format:'der'}).toString('base64')},
    sign:challenge=>sign(null,Buffer.from(challenge.bytes),privateKey)
  }
}
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'zebot-w19-'))
  let allowed=true
  const observed=[]
  const open=()=>new DeviceOwner(join(dir,'enrollments.sqlite'),'space','alice',
    (request,target)=>allowed && request.capability==='file' && target.device==='phone',
    (request,target)=>observed.push([request.requestId,target.instance,request.arguments]))
  let owner=open()
  t.after(()=>{owner.close();rmSync(dir,{recursive:true,force:true})})
  const request={requestId:'job',clientSessionId:'remote',capability:'file',operation:'read',arguments:'{"path":"demo"}'}
  return {owner,request,observed,deny(){allowed=false},restart(){owner.close();owner=open();return owner}}
}

test('AW19 pin identity, verify live peer and fence same-name replacement across restart',t=>{
  const f=fixture(t), a=peer(), b=peer('second')
  let owner=f.owner
  const proof=owner.pair(a.info)
  assert.throws(()=>proof.finish(b.sign(proof)),/proof/)
  assert.throws(()=>proof.finish(a.sign(proof)),/spent/)
  const pair=owner.pair(a.info)
  const first=pair.finish(a.sign(pair))
  const group=owner.select([first])
  const pending=owner.challenge(first,f.request)
  owner.revoke(first)
  assert.throws(()=>pending.finish(a.sign(pending)),/inactive/)
  owner=f.restart()
  assert.throws(()=>owner.pair(a.info),/conflict/)
  const next=owner.pair(b.info)
  const replacement=next.finish(b.sign(next))
  assert.equal(replacement.epoch,3)
  assert.deepEqual(owner.preflight(group),[false])
  assert.throws(()=>owner.challenge(first,f.request))
  assert.throws(()=>owner.revoke(first))
  assert.deepEqual(owner.inventory(),[replacement])
  const staleKey=owner.challenge(replacement,f.request)
  assert.throws(()=>staleKey.finish(a.sign(staleKey)),/proof/)
  assert.deepEqual(f.observed,[])
})

test('Dispatch captures immutable operation, consumes once and checks current policy',t=>{
  const f=fixture(t), a=peer(), owner=f.owner
  const pair=owner.pair(a.info), first=pair.finish(a.sign(pair))
  const request=owner.challenge(first,f.request)
  f.request.arguments='untrusted mutation'
  request.finish(a.sign(request))
  assert.throws(()=>request.finish(a.sign(request)))
  const reopened=f.restart()
  assert.throws(()=>reopened.challenge(first,f.request),/consumed/)
  const late=reopened.challenge(first,{...f.request,requestId:'two',arguments:'{}'})
  f.deny()
  assert.throws(()=>late.finish(a.sign(late)),/denied/)
  assert.deepEqual(f.observed,[['job','first','{"path":"demo"}']])
})

test('Concurrent pairing attempts cannot survive a revoke cycle or cross workspace scope',t=>{
  const {owner}=fixture(t), a=peer(), b=peer('second')
  const earlier=owner.pair(b.info)
  const pair=owner.pair(a.info), active=pair.finish(a.sign(pair))
  assert.deepEqual(owner.preflight([{...active,workspaceId:'other'}]),[false])
  owner.revoke(active)
  assert.throws(()=>earlier.finish(b.sign(earlier)),/conflict/)
  assert.deepEqual(owner.inventory(),[])
})

test('A signature cannot cross operation boundaries and simultaneous proofs consume once',t=>{
  const {owner,request,observed}=fixture(t), a=peer()
  const pair=owner.pair(a.info), active=pair.finish(a.sign(pair))
  const one=owner.challenge(active,request), two=owner.challenge(active,request)
  const changed=owner.challenge(active,{...request,operation:'list'})
  assert.throws(()=>changed.finish(a.sign(one)),/proof/)
  one.finish(a.sign(one))
  assert.throws(()=>two.finish(a.sign(two)),/UNIQUE/)
  assert.equal(observed.length,1)
})
