// Adapt W12.repair.test.mjs fixture and W12.test.mjs observer. See tools/restore/README.md.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {openOwner} from '../apps/owner/index.ts'
import {openOwnerMemory} from '../packages/memory/index.ts'
import {localAnchor} from '../packages/fencing/anchor.ts'
import {snapshot,rotateBackup,quarantine} from '../tools/restore/index.ts'

const {report,owner:actor,peer}=JSON.parse(readFileSync('fixtures/W12.json','utf8'))
const address='Old address on Cedar Lane'
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'ze-w32-'))
  for(const name of ['owner','proof'])mkdirSync(join(root,name))
  let now=1000,grant='memory-1',available=true,m
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'owner-key-1',profile:'profile-synthetic',wallClock:()=>now})
  const store=localAnchor(join(root,'anchor.sqlite'))
  const key=randomBytes(32),backupKey=randomBytes(32),next=randomBytes(32)
  t.after(()=>{
    m?.close();store.close();owner.close()
    for(const k of [key,backupKey,next])k.fill(0)
    rmSync(root,{recursive:true,force:true,maxRetries:4})
  })
  const allow=()=>assert.ok(owner.addGrant({subject:'alice',id:grant,scopeRef:'memory',device:'desktop',
    version:1,expires:5000}).ok)
  allow()
  const file=join(root,'facts'),ledger=join(root,'ledger'),backup=join(root,'backup')
  const start=()=>m=openOwnerMemory(owner,{workspace:'demo',file,ledger,key,now:()=>now,
    recoveryOwner:actor,grantFor:()=>grant,source:(_,__,page)=>[...report,address,'Unrelated','Temporary'][page-1],
    anchor:{scope:'demo',store:{current:s=>available?store.current(s):undefined,replace:store.replace}}})
  start()
  const save=(page,previous)=>m.save(actor,{source:'report',page,consent:true,kind:'preference',
    text:[...report,address,'Unrelated','Temporary'][page-1],expires:page===5?1500:4500},previous)
  return {root,file,ledger,backup,start,save,backupKey,next,owner,get memory(){return m},
    offline:b=>available=!b,advance:()=>now=1600,renew:()=>{grant='memory-2';allow()}}
}
function denied(q){
  for(const read of [q.view,()=>q.search('Cedar'),q.export,q.summary,()=>q.notify('unknown')])
    assert.throws(read,/restore unavailable/)
}
test('AW32 T13 PI18 X11 AV3-12 sealed offline recovery, reauthorization, missing history and rollback',t=>{
  const f=fixture(t),m=f.memory
  const invoice=f.save(1),deleted=f.save(3),keep=f.save(4),expired=f.save(5)
  const stale=snapshot(m,actor,f.backupKey)
  f.save(2,{id:invoice,rev:1})
  assert.equal(m.search(actor,'42')[0].page,2)
  const fresh=snapshot(m,actor,f.backupKey)
  const rotated=rotateBackup(stale,actor,f.backupKey,f.next)
  for(const text of [address,...report,'memory-1',invoice])assert.ok(!rotated.includes(text))
  writeFileSync(f.backup,rotated)
  m.erase(actor,deleted,1)
  f.advance()
  f.owner.revokeGrant('memory-1')
  m.close()
  // Disconnected projection loss. Never replace the ledger or deletion head.
  const db=new DatabaseSync(f.file)
  try{db.exec('DELETE FROM facts')}finally{db.close()}
  const q=quarantine(readFileSync(f.backup,'utf8'),actor)
  denied(q)
  const live=f.start()
  assert.throws(()=>q.resume(live,f.next))
  denied(q)
  f.renew()
  f.offline(true)
  assert.throws(()=>q.resume(live,f.next))
  denied(q)
  f.offline(false)
  assert.throws(()=>q.resume(live,f.backupKey))
  assert.throws(()=>quarantine(rotated,peer).resume(live,f.next))
  assert.throws(()=>quarantine('A'+rotated.slice(2),actor).resume(live,f.next))
  const begin=performance.now()
  assert.equal(q.resume(live,f.next),1)
  t.diagnostic('local repair ms '+(performance.now()-begin).toFixed(2))
  assert.deepEqual(q.view(),{history:'unknown',action:'request-source',records:live.export(actor)})
  assert.deepEqual(q.export().map(r=>r.id),[keep])
  assert.equal(q.summary(),'Unrelated')
  for(const id of [deleted,invoice,expired])assert.equal(q.notify(id),undefined)
  for(const term of ['Cedar','31','42','Temporary'])assert.deepEqual(q.search(term),[])
  const second=quarantine(fresh,actor)
  assert.equal(second.resume(live,f.backupKey),1)
  assert.equal(q.view().history,'complete')
  assert.equal(q.search('42')[0].page,2)
  assert.equal(q.notify(deleted),undefined)
  f.offline(true)
  denied(q)
  f.offline(false)
  q.rollback()
  denied(q)
  assert.equal(readFileSync(f.backup,'utf8'),rotated)
  assert.deepEqual(live.export(actor).map(r=>r.id),[keep,invoice])
  f.owner.revokeGrant('memory-2')
  denied(second)
})
test('Q12 restart after tombstone before replica cleanup denies stale projections and paired rollback',t=>{
  const f=fixture(t),m=f.memory
  const id=f.save(3),keep=f.save(4)
  const copy=snapshot(m,actor,f.backupKey)
  assert.equal(m.notify(actor,id),address)
  assert.ok(m.summary(actor).includes(address))
  assert.equal(m.search(actor,'Cedar').length,1)
  m.close()
  for(const file of [f.file,f.ledger])copyFileSync(file,file+'.prior')
  const writer=f.start()
  writer.erase(actor,id,1)
  writer.close()
  const q=quarantine(copy,actor)
  for(const file of [f.file,f.ledger])copyFileSync(file,file+'.prior2')
  for(const file of [f.file,f.ledger])copyFileSync(file+'.prior',file)
  assert.throws(()=>f.start())
  denied(q)
  copyFileSync(f.ledger+'.prior2',f.ledger)
  const live=f.start()
  assert.equal(q.resume(live,f.backupKey),0)
  assert.equal(q.notify(id),undefined)
  assert.equal(q.summary(),'Unrelated')
  assert.deepEqual(q.search('Cedar'),[])
  assert.deepEqual(q.export().map(r=>r.id),[keep])
  const reader=new DatabaseSync(f.file,{readOnly:true})
  try{assert.equal(reader.prepare('SELECT count(*) n FROM facts WHERE id=?').get(id).n,0)}
  finally{reader.close()}
})

test('W32 reopening a sealed repair after a lost local response stays idempotent',t=>{
  const f=fixture(t),id=f.save(4)
  const data=snapshot(f.memory,actor,f.backupKey)
  const samples=[]
  let live=f.memory
  for(let n=0;n<100;n++){
    live.close()
    const start=performance.now()
    live=f.start()
    const q=quarantine(data,actor)
    assert.equal(q.resume(live,f.backupKey),0)
    assert.deepEqual(q.export().map(x=>x.id),[id])
    samples.push(Number((performance.now()-start).toFixed(3)))
  }
  const p95=samples.toSorted((a,b)=>a-b)[94]
  t.diagnostic(JSON.stringify({scope:'P2 local orderly reopen and duplicate repair, one sealed fact',samples,p95}))
  assert.ok(p95<=5000)
})
