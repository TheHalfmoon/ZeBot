import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,renameSync,rmSync,copyFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openMemories} from '../packages/memory/desktop.mjs'

const windows={skip:process.platform!=='win32'}
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ze-memory-ui-'))
  let store
  t.after(()=>{store?.close();rmSync(root,{recursive:true,force:true,maxRetries:5})})
  function reopen(){
    store?.close()
    store=openMemories(root)
    return store
  }
  reopen()
  return {root,reopen,close:()=>store.close(),
    run:(command,bot='ze')=>store.run(command,bot).items,
    path:name=>join(root,readFileSync(join(root,'memory.active'),'utf8'),name)}
}

test('W12 desktop persists explicit corrections and isolates bot facts on reopen',windows,t=>{
  const {run,reopen,root,path,close}=setup(t)
  const text='Use English for the synthetic briefing.'
  const shared='موعد المشروع التجريبي يوم الأحد'
  const [privateRow]=run({op:'add',scope:'bot',text,days:2})
  assert.equal(privateRow.source,'manual')
  assert.equal(privateRow.revision,1)
  assert.ok(privateRow.expires>Date.now()+86400000)
  const all=run({op:'add',scope:'shared',text:shared})
  const team=all.find(row=>row.scope==='shared')
  assert.equal(all.length,2)
  close()
  for(const file of ['facts.sqlite','ledger.sqlite','key.dpapi','authority/owner.sqlite']){
    const bytes=readFileSync(path(file))
    assert.ok(!bytes.includes(text)&&!bytes.includes(shared))
  }
  reopen()
  assert.deepEqual(run({op:'list'}),all)
  assert.deepEqual(run({op:'list'},'research'),[team])
  const edit={op:'edit',id:privateRow.id,revision:1,text:'Use Arabic for the synthetic briefing.'}
  assert.throws(()=>run(edit,'research'))
  assert.throws(()=>run({...edit,scope:'shared'}))
  assert.throws(()=>run({op:'delete',id:privateRow.id,revision:1},'research'))
  const corrected=run(edit).find(row=>row.id===privateRow.id)
  assert.equal(corrected.revision,2)
  assert.equal(corrected.expires,privateRow.expires)
  assert.equal(corrected.text,edit.text)
  assert.throws(()=>run(edit))
  assert.throws(()=>run({op:'delete',id:privateRow.id,revision:1}))
  reopen()
  assert.deepEqual(run({op:'list'}).find(row=>row.id===privateRow.id),corrected)
  close()
  const backup=join(root,'snapshot')
  copyFileSync(path('facts.sqlite'),backup)
  reopen()
  run({op:'delete',id:team.id,revision:1},'research')
  assert.deepEqual(run({op:'list'}),[corrected])
  run({op:'delete',id:corrected.id,revision:2})
  close()
  copyFileSync(backup,path('facts.sqlite'))
  reopen()
  assert.deepEqual(run({op:'list'}),[])
  assert.deepEqual(run({op:'list'},'research'),[])
})

test('W12 desktop rejects source forgery and refuses missing keys without reprovisioning',windows,t=>{
  const {run,reopen,close,path}=setup(t)
  const add={op:'add',text:'A synthetic project',scope:'bot'}
  for(const patch of [{text:'password: synthetic'},{source:'report-01'},{scope:'all'},{days:0},{days:366},{id:'chosen'}])
    assert.throws(()=>run({...add,...patch}))
  assert.throws(()=>run(add,'../other'))
  assert.deepEqual(run({op:'list'}),[])
  close()
  assert.throws(()=>run(add))
  renameSync(path('key.dpapi'),path('previous.dpapi'))
  assert.throws(reopen)
  assert.equal(existsSync(path('key.dpapi')),false)
})
