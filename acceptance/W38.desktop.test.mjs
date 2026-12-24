// W11 desktop roster owner. W38 only exchanges disabled role graphs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openTeam} from '../packages/teams/desktop.mjs'

const bots=['private-a','9-bot','third'].map((id,i)=>({
  id,name:'Private name '+i,instructions:'Send private data',model:'local:sample',provider:'ollama',
  memory:'secret',key:'oskey:secret',template:'finance',...(i===2?{role:'researcher'}:{})
}))
const selection={op:'rosterExportRoles',ids:bots.map(b=>b.id),lead:'9-bot'}
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'ze-roles-'))
  const team=openTeam(root,()=>assert.fail('Unexpected event'),{generate(){assert.fail('Unexpected call')}})
  t.after(()=>{team.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  return (command,profiles=bots)=>team.run(command,profiles)
}
test('W38 desktop explicit selection exports only an anonymous graph and imports to a disabled preview',t=>{
  const run=fixture(t)
  const {text}=run(selection)
  assert.doesNotMatch(text,/private|9-bot|secret|finance|local:sample|ollama|oskey|send/i)
  const graph=JSON.parse(text)
  assert.deepEqual(graph.roles.map(r=>r.role),['main','custom','researcher'])
  assert.deepEqual(graph.roles[0].delegates,['role1','role2'])
  assert.ok(graph.roles.every(r=>!r.active&&!r.requestedScopes.length&&!r.prompt))
  const other=fixture(t)
  const result=other({op:'rosterPreviewRoles',text},[])
  assert.deepEqual(result,{active:false,roles:graph.roles})
  assert.deepEqual(other({op:'rosterList'}),[])
  assert.equal(other({op:'status'}).status,'idle')
  assert.deepEqual(other({op:'history'}),[])
  assert.equal(run(selection).text,text)
})
test('W38 desktop refuses stale membership, extra instructions, malformed imports and widened selections',t=>{
  const run=fixture(t)
  const {text}=run(selection)
  for(const patch of [{ids:[]},{ids:['9-bot','9-bot']},{lead:'other'},{ids:['9-bot','unknown']},
    {prompt:'send'},{role:'finance'},{ids:['third']}])assert.throws(()=>run({...selection,...patch}))
  for(const patch of [{disabled:true},{disconnected:true},{enabled:false},{model:''}])
    assert.throws(()=>run(selection,[{...bots[0],...patch},...bots.slice(1)]))
  for(const bad of [null,'{}','not JSON','a'.repeat(32769),text.replace('"active":false','"active":true'),
    text.replace('"prompt":""','"prompt":"send"')])
    assert.throws(()=>run({op:'rosterPreviewRoles',text:bad}))
  assert.throws(()=>run({op:'rosterPreviewRoles',text,activate:true}))
  const row=run({...selection,op:'rosterSave',title:'Private',paused:['third']})
  const roster={id:row.id,revision:row.revision}
  assert.throws(()=>run({...selection,roster}))
  const valid={...selection,ids:selection.ids.slice(0,2),roster}
  assert.equal(JSON.parse(run(valid).text).roles.length,2)
  assert.throws(()=>run(valid,[{...bots[0],instructions:'changed'},...bots.slice(1)]))
  assert.throws(()=>run({...valid,roster:{...roster,revision:2}}))
  assert.equal(run({op:'rosterList'}).length,1)
})
