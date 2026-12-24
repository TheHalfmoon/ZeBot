// Adapt W12.windows.test.mjs DPAPI setup and AW12 stale-replica projections.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {openOwner} from '../apps/owner/index.ts'
import {openWindowsMemory} from '../packages/memory/windows.ts'
import {localAnchor} from '../packages/fencing/anchor.ts'

test('W12 DPAPI repairs missing current rows only and never revives a stale offline replica',
  {skip:process.platform!=='win32'},t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-repair-'))
  for(const name of ['owner','proof'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'owner-key-1',profile:'profile-synthetic',wallClock:()=>1000})
  const store=localAnchor(join(root,'anchor.sqlite'))
  let m,now=1000
  t.after(()=>{m?.close();store.close();owner.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  const actor={subject:'alice',workspace:'demo'}
  assert.ok(owner.addGrant({subject:'alice',id:'memory-1',scopeRef:'memory',device:'desktop',
    version:1,expires:5000}).ok)
  const file=join(root,'facts'),backup=join(root,'prior')
  const text=['Older note','Corrected note','Deleted note','Expired note','Unchanged note']
  const start=(create=false)=>openWindowsMemory(owner,{...actor,profile:'testProfile',file,create,
    ledger:join(root,'floor'),envelope:join(root,'key.dpapi'),now:()=>now,source:(_,__,page)=>text[page-1],
    anchor:{scope:'demo',store},grantFor:()=>'memory-1'})
  const save=(page,previous)=>m.save(actor,{source:'report',page,consent:true,kind:'project',
    text:text[page-1],expires:page===4?1500:4500},previous)
  function read(){
    const db=new DatabaseSync(file,{readOnly:true})
    try{return db.prepare('SELECT id,rev,payload FROM facts ORDER BY rowid').all()}finally{db.close()}
  }
  m=start(true)
  const corrected=save(1),deleted=save(3),expired=save(4),kept=save(5)
  m.close()
  copyFileSync(file,backup)
  const stale=read()
  m=start()
  save(2,{id:corrected,rev:1})
  m.erase(actor,deleted,1)
  const current=m.recoveryRows(actor)
  assert.throws(()=>m.recoveryRows({...actor,subject:'other'}))
  for(const note of text)assert.ok(!JSON.stringify(current).includes(note))
  m.close()
  assert.deepEqual(current,read().map(r=>({...r})))
  const row=current.find(r=>r.id===corrected)
  copyFileSync(backup,file)
  now=1600
  m=start()
  const head=store.current('memory:demo')
  assert.equal(m.ownerView(actor).incomplete,true)
  assert.throws(()=>m.recoveryRows(actor))
  assert.deepEqual(m.export(actor).map(r=>r.id),[kept])
  assert.throws(()=>m.repair({...actor,subject:'other'},current))
  for(const invalid of [null,Array(1025).fill(row),[row,{...row,head}], [{...row,payload:'a'.repeat(65537)}]])
    assert.throws(()=>m.repair(actor,invalid))
  assert.equal(m.repair(actor,[...stale,{...row,payload:row.payload+'a'},{...row,rev:3}]),0)
  assert.equal(m.notify(actor,corrected),undefined)
  assert.equal(m.repair(actor,[...stale,...current,row]),1)
  assert.equal(m.repair(actor,current),0)
  assert.equal(store.current('memory:demo'),head)
  function projections(){
    assert.equal(m.ownerView(actor).incomplete,false)
    assert.deepEqual(m.export(actor).map(r=>r.text),[text[4],text[1]])
    assert.equal(m.summary(actor),text[4]+'\n'+text[1])
    for(const word of ['Older','Deleted','Expired'])assert.deepEqual(m.search(actor,word),[])
    assert.equal(m.notify(actor,deleted),undefined)
    assert.equal(m.notify(actor,expired),undefined)
    assert.equal(m.notify(actor,corrected),text[1])
  }
  projections()
  m.close()
  now=1100
  m=start()
  assert.equal(m.repair(actor,stale),0)
  projections()
  owner.revokeSession(actor.subject)
  assert.throws(()=>m.recoveryRows(actor))
  assert.throws(()=>m.repair(actor,current))
})
