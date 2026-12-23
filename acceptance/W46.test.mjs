import test from 'node:test'
import assert from 'node:assert/strict'
import {LeaseWindow} from '../packages/fencing/index.ts'

test('Lease expiry includes uncertainty and requires fresh admission',()=>{
  const w = new LeaseWindow()
  assert.equal(w.allowed(100),false)
  for(const args of [[1,100,30101,100,0],[1,103,150,100,2],[1,100,102,100,2],[1,100,150,100,NaN]]) {
    assert.throws(()=>w.accept(...args))
  }
  w.accept(1,102,150,100,2)
  assert.throws(()=>w.accept(1,104,155,104,1))
  assert.equal(w.allowed(147),true)
  assert.equal(w.allowed(148),false)
  assert.throws(()=>w.accept(2,148,156,148,0))
  assert.equal(w.allowed(101),false)
})
test('Revoke and clock regression permanently fence admitted sessions',()=>{
  for(const close of [w=>w.revoke(),w=>w.allowed(99),w=>w.allowed(NaN)]){
    const w = new LeaseWindow()
    w.accept(1,100,120,100,0)
    w.accept(2,101,125,101,0)
    close(w)
    assert.equal(w.allowed(110),false)
    assert.throws(()=>w.accept(3,111,130,111,0))
  }
})

import {generateKeyPairSync, sign, randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {Continuity,statement} from '../packages/fencing/witness.ts'

function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'zebot-w46-'))
  const path=join(dir,'authority.sqlite'), secret=randomBytes(32)
  let w=new Continuity(path,secret)
  const old=generateKeyPairSync('ed25519'), next=generateKeyPairSync('ed25519')
  const key=peer=>peer.publicKey.export({type:'spki',format:'der'}).toString('base64')
  const initial=w.create('space',key(old),'a'.repeat(64))
  t.after(()=>{w.close();rmSync(dir,{recursive:true,force:true})})
  return {initial,old,next,key,path,connect:()=>new Continuity(path,secret),get witness(){return w},reopen(){w.close();w=new Continuity(path,secret);return w.read('space')},
    move(current,command,actor=old) {
      const proof=sign(null,Buffer.from(statement(current,command)),actor.privateKey)
      return w.advance(current,command,proof)
    }}
}

test('AW46 freeze, irreversible release and lost replies fence old snapshots',t=>{
  const {initial,move,next,key,reopen}=setup(t)
  const freeze={op:'freeze',target:key(next)},release={op:'release'},accept={op:'accept'}
  const consume={op:'consume',receipt:1}
  move(initial,freeze)
  const frozen=reopen()
  assert.throws(()=>move(initial,consume))
  assert.throws(()=>move(frozen,consume))
  assert.throws(()=>move(frozen,accept,next))
  move(frozen,release)
  const released=reopen()
  assert.throws(()=>move(frozen,release))
  assert.throws(()=>move(released,consume))
  assert.throws(()=>move(released,accept))
  move(released,accept,next)
  const active=reopen()
  assert.equal(active.epoch,2)
  assert.throws(()=>move(active,consume))
  assert.throws(()=>move(initial,consume))
  move(active,consume,next)
  const pending=reopen()
  assert.throws(()=>move(active,consume,next))
  assert.throws(()=>move(pending,{op:'consume',receipt:2},next))
  assert.throws(()=>move(pending,{op:'freeze',target:initial.owner},next))
  const settled=move(pending,{op:'settle',digest:'b'.repeat(64)},next)
  assert.equal(settled.floor,1)
  assert.throws(()=>move(settled,consume,next))
})

test('A late correction supersedes frozen handoff and corrupt storage fails closed',t=>{
  const {initial,move,next,key,reopen,path,witness}=setup(t)
  const frozen=move(initial,{op:'freeze',target:key(next)})
  const revised=move(frozen,{op:'checkpoint',digest:'b'.repeat(64)})
  assert.equal(revised.phase,'frozen')
  assert.throws(()=>move(frozen,{op:'release'}))
  assert.throws(()=>move(revised,{op:'release'},next))
  assert.throws(()=>move(revised,{op:'consume',receipt:1}))
  assert.deepEqual(reopen(),revised)
  witness.close()
  const db=new DatabaseSync(path)
  db.exec("UPDATE continuity SET mac='invalid'")
  db.close()
  assert.throws(()=>reopen(),/witness/)
})

test('Shared witness serializes competing snapshots and isolates workspaces',t=>{
  const {initial,witness,connect,old,move}=setup(t)
  const other=witness.create('other',initial.owner,initial.digest)
  const command={op:'consume',receipt:1}
  const rival=connect()
  try {
    const competing=rival.read(initial.workspace)
    const signature=sign(null,Buffer.from(statement(competing,command)),old.privateKey)
    assert.throws(()=>rival.advance(other,command,signature),/proof/)
    move(initial,command)
    assert.throws(()=>rival.advance(competing,command,signature),/stale/)
    assert.equal(rival.read('other').floor,0)
    assert.equal(rival.read('space').phase,'pending')
    assert.throws(()=>witness.create('space',initial.owner,initial.digest))
    assert.throws(()=>rival.read('missing'),/witness/)
  } finally {rival.close()}
})

import {cpSync,mkdirSync} from 'node:fs'
import {openOwner} from '../apps/owner/index.ts'
import {advanceSnapshot,ownerSnapshot} from '../packages/fencing/snapshot.ts'

test('AW46 whole W05 rollback cannot sign over a newer image at any transfer cut',t=>{
  const f=setup(t)
  const root=join(f.path,'..')
  const image=name=>({database:join(root,name,'data','owner.sqlite'),witnessDirectory:join(root,name,'proof')})
  const source=image('source'), stale=image('stale'), target=image('target')
  const workspace='space'
  for(const part of ['data','proof']) mkdirSync(join(root,'source',part),{recursive:true})
  const open=()=>openOwner({...source,workspace,profile:'profile-synthetic',ownerKey:'owner-key-1',wallClock:()=>1000})
  const first=open()
  first.close()
  cpSync(join(root,'source'),join(root,'stale'),{recursive:true})
  const owner=open()
  try {
    assert.ok(owner.submit({principal:'alice',channel:'local',originalId:'job',commandId:'job',
      content:'synthetic',run:'run-1'}).ok)
  } finally {owner.close()}
  cpSync(join(root,'source'),join(root,'target'),{recursive:true})
  const digest=ownerSnapshot(source,workspace)
  assert.equal(ownerSnapshot(target,workspace),digest)
  assert.notEqual(ownerSnapshot(stale,workspace),digest)
  const initial=f.move(f.initial,{op:'checkpoint',digest})
  const step=(image,state,command,peer=f.old)=>advanceSnapshot(f.witness,image,state,command,
    sign(null,Buffer.from(statement(state,command)),peer.privateKey))
  const freeze={op:'freeze',target:f.key(f.next)}, release={op:'release'}, accept={op:'accept'}
  const consume={op:'consume',receipt:1}
  assert.throws(()=>step(stale,initial,freeze),/mismatch/)
  assert.throws(()=>step(target,initial,consume,f.next),/proof/)
  step(source,initial,freeze)
  const frozen=f.reopen()
  assert.throws(()=>step(stale,frozen,release),/mismatch/)
  assert.throws(()=>step(source,frozen,consume),/fenced/)
  assert.throws(()=>step(target,frozen,consume,f.next),/proof/)
  step(source,frozen,release)
  const released=f.reopen()
  assert.throws(()=>step(source,released,consume),/fenced/)
  assert.throws(()=>step(target,released,consume,f.next),/proof/)
  assert.throws(()=>step(stale,released,accept,f.next),/mismatch/)
  assert.throws(()=>step({...target,witnessDirectory:join(root,'missing')},released,accept,f.next),/invalid/)
  step(target,released,accept,f.next)
  const active=f.reopen()
  assert.throws(()=>step(source,initial,consume),/stale/)
  assert.throws(()=>step(source,active,consume),/proof/)
  assert.throws(()=>step(stale,active,consume,f.next),/mismatch/)
  assert.throws(()=>step(stale,active,{op:'checkpoint',digest:ownerSnapshot(stale,workspace)},f.next),/unsupported/)
  step(target,active,consume,f.next)
  assert.equal(f.reopen().phase,'pending')
  assert.throws(()=>step(target,active,consume,f.next),/stale/)
})
