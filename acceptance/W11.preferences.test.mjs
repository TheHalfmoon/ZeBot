import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {preferences} from '../packages/teams/preferences.ts'

test('Bot preferences survive reopening and reject implicit account or price changes',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-prefs-')), file=join(root,'profiles.sqlite')
  let db=new DatabaseSync(file)
  t.after(()=>{db.close();rmSync(root,{recursive:true,force:true})})
  const routes=['openai','anthropic'].map((provider,i)=>({provider,instanceId:'route'+i,model:'model'+i,
    credential:'oskey:key'+i,account:'account'+i,version:'v1',enabled:true,context:512,microUnitsPerToken:2,
    endpoint:'http://127.0.0.1:900'+i+'/v1'}))
  let allowed=true
  const access={available:()=>routes,allowed:()=>allowed}
  let store=preferences(db,'home',access)
  store.choose('ze',0,routes[0])
  store.choose('peer',0,routes[1])
  assert.throws(()=>store.choose('ze',0,routes[1]),/Stale/)
  db.close()
  db=new DatabaseSync(file)
  store=preferences(db,'home',access)
  assert.deepEqual(store.read('ze').selection,routes[0])
  assert.deepEqual(store.read('peer').selection,routes[1])
  assert.equal(preferences(db,'other',access).read('ze'),undefined)
  routes[0].microUnitsPerToken++
  assert.throws(()=>store.read('ze'),/Unavailable/)
  assert.equal(store.choose('ze',1,routes[1]).revision,2)
  routes[1].account='different'
  assert.throws(()=>store.read('peer'),/Unavailable/)
  allowed=false
  assert.throws(()=>store.choose('peer',1,routes[0]),/Unavailable/)
})

test('W11 a disconnected route stays unselected after a full SQLite reopen',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-unbind-')),file=join(root,'prefs.sqlite')
  let db=new DatabaseSync(file)
  t.after(()=>{if(db.isOpen)db.close();rmSync(root,{recursive:true,force:true})})
  const route={provider:'openai',instanceId:'loopback',model:'a',credential:'oskey:ref',
    account:'acct',version:'v1',enabled:true,context:512,microUnitsPerToken:2,endpoint:'http://127.0.0.1:9123/v1'}
  const policy={available:()=>[route],allowed:()=>true}
  const home=preferences(db,'home',policy)
  home.choose('ze',0,route)
  preferences(db,'work',policy).choose('ze',0,route)
  home.disconnect('ze',1)
  db.close()
  db=new DatabaseSync(file)
  const saved=preferences(db,'home',policy)
  assert.deepEqual(saved.binding('ze'),{revision:2,configured:false})
  assert.equal(saved.read('ze'),undefined)
  assert.throws(()=>saved.choose('ze',0,route),/Stale/)
  assert.equal(preferences(db,'work',policy).read('ze').revision,1)
  assert.equal(saved.choose('ze',2,route).revision,3)
})
