import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,mkdirSync,rmSync,copyFileSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openOwner} from '../apps/owner/index.ts'
import {openOwnerMemory} from '../packages/memory/index.ts'

test('W12 encrypted facts follow owner grant, deletion floor and session revocation',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-memory-'))
  for(const name of ['owner','proof'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'owner-key-1',profile:'profile-synthetic',wallClock:()=>1000})
  let m
  t.after(()=>{m?.close();owner.close();rmSync(root,{recursive:true,force:true})})
  const actor={subject:'alice',workspace:'demo'}
  const grant={subject:'alice',id:'memory-1',scopeRef:'memory',device:'desktop',version:1,expires:5000}
  assert.ok(owner.addGrant(grant).ok)
  const text='Prefer jasmine tea for meetings'
  const config={file:join(root,'facts'),ledger:join(root,'floor'),key:randomBytes(32),workspace:'demo',
    now:()=>1000,source:()=>text,grantFor:()=>grant.id}
  const note={text,source:'report',page:1,consent:true,kind:'project',expires:4500}
  m=openOwnerMemory(owner,config)
  assert.throws(()=>m.save({...actor,subject:'other'},note))
  assert.throws(()=>m.save({...actor,workspace:'other'},note))
  const id=m.save(actor,note)
  m.close()
  for(const file of [config.file,config.ledger])assert.equal(readFileSync(file).includes(text),false)
  assert.throws(()=>openOwnerMemory(owner,{...config,key:randomBytes(32)}))
  const backup=join(root,'snapshot')
  copyFileSync(config.file,backup)
  m=openOwnerMemory(owner,config)
  assert.equal(m.notify(actor,id),text)
  m.save(actor,{...note,text:'jasmine tea'},{id,rev:1})
  assert.equal(m.notify(actor,id),'jasmine tea')
  m.erase(actor,id,2)
  m.close()
  copyFileSync(backup,config.file)
  m=openOwnerMemory(owner,config)
  assert.deepEqual(m.export(actor),[])
  m.save(actor,note)
  const proof=join(root,'proof','authority-witness.key')
  rmSync(proof)
  assert.deepEqual(m.export(actor),[])
  assert.throws(()=>m.save(actor,note))
})
test('W12 revocation during trusted page lookup prevents saving a selected fact',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-revoke-'))
  for(const name of ['owner','proof'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'owner-key-1',profile:'profile-synthetic',wallClock:()=>1000})
  const actor={subject:'alice',workspace:'demo'}
  const note={text:'green tea',source:'report',page:1,consent:true,kind:'project',expires:4500}
  owner.addGrant({subject:'alice',id:'read',scopeRef:'memory',device:'desktop',version:1,expires:5000})
  const m=openOwnerMemory(owner,{file:join(root,'facts'),ledger:join(root,'floor'),key:randomBytes(32),
    workspace:'demo',now:()=>1000,grantFor:()=>'read',source:()=>{owner.revokeSession('alice');return note.text}})
  t.after(()=>{m.close();owner.close();rmSync(root,{recursive:true,force:true})})
  assert.throws(()=>m.save(actor,note))
  assert.deepEqual(m.export(actor),[])
  assert.throws(()=>m.save(actor,note))
})
