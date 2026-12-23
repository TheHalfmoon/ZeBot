import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openOwner} from '../apps/owner/index.ts'
import {openWindowsMemory} from '../packages/memory/windows.ts'

test('W12 Windows DPAPI reopens an authorized profile and refuses lost or rebound envelopes',
  {skip:process.platform!=='win32'},t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-synthetic-dpapi-'))
  for(const name of ['owner','proof'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'owner-key-1',profile:'profile-synthetic',wallClock:()=>1000})
  let m
  t.after(()=>{m?.close();owner.close();rmSync(root,{recursive:true,force:true})})
  const actor={subject:'alice',workspace:'demo'}
  const text='Synthetic reminder at ten'
  const config={file:join(root,'facts'),ledger:join(root,'floor'),envelope:join(root,'key.dpapi'),
    profile:'testProfile',...actor,now:()=>1000,source:()=>text,grantFor:()=>'memory-1'}
  const start=(override={})=>openWindowsMemory(owner,{...config,...override})
  assert.throws(()=>start({create:true}))
  assert.equal(existsSync(config.envelope),false)
  assert.ok(owner.addGrant({subject:'alice',id:'memory-1',scopeRef:'memory',device:'desktop',
    version:1,expires:5000}).ok)
  assert.throws(()=>start())
  m=start({create:true})
  const id=m.save(actor,{text,source:'report',page:1,consent:true,kind:'project',expires:4500})
  m.close()
  const original=readFileSync(config.envelope)
  assert.ok(original.length>32)
  assert.throws(()=>start({create:true}))
  assert.throws(()=>start({profile:'wrong'}))
  assert.throws(()=>start({subject:'other'}))
  renameSync(config.envelope,config.envelope+'.old')
  assert.throws(()=>start())
  assert.throws(()=>start({create:true}))
  assert.equal(existsSync(config.envelope),false)
  writeFileSync(config.envelope,Buffer.alloc(original.length))
  assert.throws(()=>start())
  writeFileSync(config.envelope,original)
  m=start()
  assert.equal(m.notify(actor,id),text)
  m.erase(actor,id,1)
  m.close()
  m=start()
  assert.deepEqual(m.export(actor),[])
  m.close()
  owner.revokeSession('alice')
  assert.throws(()=>start())
})
