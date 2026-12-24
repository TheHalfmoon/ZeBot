import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openRosters} from '../packages/teams/rosters.mjs'

const bots=Array.from({length:17},(_,i)=>({
  id:'b'+i,name:'Agent '+i,instructions:'private-canary',model:'model-'+i,provider:'ollama-local'
}))
const draft={op:'rosterSave',title:'  فريق البحث  ',ids:['b1','b0'],lead:'b1',paused:['b0']}
function setup(t,path=':memory:'){
  const db=new DatabaseSync(path)
  t.after(()=>db.close())
  const run=openRosters(db)
  return {db,run:(command,current=bots)=>run(command,current)}
}
test('W11 roster retains ordered members and pauses across reopen without storing bot text or grants',t=>{
  const root=mkdtempSync(join(tmpdir(),'rosters-'))
  const file=join(root,'teams.sqlite')
  const first=new DatabaseSync(file)
  let id
  try{
    const created=openRosters(first)(draft,bots)
    id=created.id
    assert.equal(created.revision,1)
    created.ids.pop()
    const raw=first.prepare('SELECT * FROM rosters').get()
    assert.doesNotMatch(JSON.stringify(raw),/private-canary|model-0|Agent 1/)
    assert.deepEqual(Object.keys(raw),['id','title','revision','ids','lead','paused','bindings'])
  }finally{first.close()}
  const {run}=setup(t,file)
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:3}))
  const summary={id,title:'فريق البحث',revision:1}
  assert.deepEqual(run({op:'rosterList'}),[summary])
  assert.deepEqual(run({op:'rosterRead',id}),{...summary,ids:draft.ids,lead:draft.lead,paused:draft.paused})
  const update={...draft,id,revision:1,title:'Updated',lead:'b0',paused:[]}
  const saved=run(update)
  assert.equal(saved.revision,2)
  assert.deepEqual(run({op:'rosterRead',id}),saved)
  assert.throws(()=>run(update),{code:'STALE'})
  assert.throws(()=>run({op:'rosterDelete',id,revision:1}),{code:'STALE'})
  assert.equal(run({op:'rosterDelete',id,revision:2},[]),true)
  assert.throws(()=>run({op:'rosterRead',id}),{code:'STALE'})
  assert.deepEqual(run({op:'rosterList'}),[])
})
test('W11 rejects stale bindings including paused members and prevents silent rebinding',t=>{
  const {run}=setup(t)
  const {id,revision}=run(draft)
  for(const patch of [{instructions:'changed'},{provider:'lmstudio'},{name:'other'},{model:'changed'},
    {disabled:true},{enabled:false},{disconnected:true}]){
    const changed=[{...bots[0],...patch},bots[1]]
    assert.throws(()=>run({op:'rosterRead',id},changed),{code:'STALE_TEAM'})
    assert.throws(()=>run({...draft,id,revision,ids:['b1'],paused:[]},changed),{code:'STALE_TEAM'})
  }
  for(const current of [bots.slice(1),[...bots,bots[1]]])
    assert.throws(()=>run({op:'rosterRead',id},current),{code:'STALE_TEAM'})
  assert.equal(run({op:'rosterRead',id}).revision,1)
})
test('W11 bounds the roster, rejects invalid lead and paused sets, and refuses task fields',t=>{
  const {run}=setup(t)
  for(const patch of [{ids:[]},{ids:['b1','b1']},{ids:bots.map(b=>b.id)},{lead:'b2'},
    {paused:['b1']},{paused:['b2']},{ids:['b0','b1','b2'],paused:['b0','b0']},{paused:null},
    {id:'abc'},{revision:1},{title:' '},{title:'a'.repeat(81)},{title:'a\0b'},
    {task:'private'},{messages:[]},{grants:[]},{op:'start'}])
    assert.throws(()=>run({...draft,...patch}),{code:'INVALID_REQUEST'})
  for(const patch of [{disconnected:true},{model:''},{model:'cloud-model'},{provider:'unknown'},{disabled:true}])
    assert.throws(()=>run(draft,[bots[0],{...bots[1],...patch}]),{code:'INVALID_REQUEST'})
  assert.deepEqual(run({op:'rosterList'}),[])
  assert.equal(run({...draft,ids:bots.slice(0,16).map(b=>b.id)}).ids.length,16)
  assert.equal(run({...draft,ids:['b1'],paused:[]}).ids.length,1)
})
