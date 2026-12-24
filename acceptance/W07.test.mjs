import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Teaching} from '../packages/teach/index.ts'

function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const fields=['textbox','combobox','button','submit'].map((role,i)=>({
    target:'control-'+(i+1),role,slot:i,revision:1,label:'private-canary'
  }))
  const access={enabled:true}
  const open=()=>new Teaching(db,'workspace',()=>access.enabled,()=>fields)
  const events=['fill','select','click','submit'].map((kind,i)=>({kind,target:fields[i].target,
    at:i,value:'private-canary',url:'private-canary'}))
  return {open,db,fields,events,access}
}

test('AW07 consent, redaction and no capture after submission boundary',t=>{
  const {open,db,events,access}=setup(t)
  const teach=open()
  const telemetry=[]
  for(const name of ['log','info','warn','error','debug','trace']){
    t.mock.method(console,name,(...args)=>telemetry.push(args))
  }
  access.enabled=false
  assert.throws(()=>teach.capture(events))
  access.enabled=true
  const preview=teach.capture([...events,{get kind(){throw Error('read past submit')}}])
  assert.equal(preview.graph.actions.length,3)
  assert.equal(preview.graph.reviewSubmission,true)
  assert.equal(preview.graph.parameters.length,2)
  assert.throws(()=>teach.approve('wrong'))
  assert.equal(db.prepare('SELECT count(*) n FROM recipes').get().n,0)
  assert.throws(()=>teach.approve(preview.skillVersionId))
  teach.approve(teach.capture(events).skillVersionId)
  assert.ok(!JSON.stringify([preview,teach.status(),db.prepare('SELECT * FROM recipes').all()]).includes('private-canary'))
  access.enabled=false
  assert.throws(()=>teach.inspect(preview.skillVersionId))
  assert.deepEqual(telemetry,[])
})
test('AW07 failed canvas revalidation consumes the review even if the target moves back',t=>{
  const {open,events,fields}=setup(t)
  const teach=open()
  const preview=teach.capture(events)
  fields[0].slot=5
  assert.throws(()=>teach.canvas(preview.text))
  fields[0].slot=0
  assert.throws(()=>teach.approve(preview.skillVersionId))
  assert.equal(teach.status().skillVersionId,null)
  teach.approve(teach.capture(events).skillVersionId)
  assert.deepEqual(teach.inspect(preview.skillVersionId),preview)
})

// Independent, inert fixture. Observe the graph crossing the consumer boundary
// and the exact button it would address without executing any browser action.
function consumer(){
  const traces=[]
  const button=new EventTarget()
  button.addEventListener('click',()=>traces.push('click'))
  return {traces,receive(graph){
    traces.push('received')
    for(const step of graph.actions){
      if(step.kind==='click' && step.target==='control-3')button.dispatchEvent(new Event('click'))
    }
  }}
}
for(const [property,change] of [['slot',5],['role','button']]){
  test('AW07 no graph or click reaches the independent consumer after '+property+' drift',t=>{
    const {open,events,fields}=setup(t)
    const teach=open()
    const {skillVersionId:id}=teach.capture(events)
    const prior=fields[1][property]
    fields[1][property]=change
    assert.throws(()=>teach.approve(id))
    fields[1][property]=prior
    assert.throws(()=>teach.approve(id))
    teach.approve(teach.capture(events).skillVersionId)
    const deliver=destination=>destination.receive(open().inspect(id).graph)
    const control=consumer()
    deliver(control)
    assert.deepEqual(control.traces,['received','click'])
    const blocked=consumer()
    fields[1][property]=change
    assert.throws(()=>deliver(blocked),/Fresh teaching review/)
    fields[1][property]=prior
    assert.throws(()=>deliver(blocked),/Fresh teaching review/)
    assert.deepEqual(blocked.traces,[])
  })
}
test('AW07 drift survives database reopen and only a fresh review permits rollback',t=>{
  const {fields,events}=setup(t)
  const root=mkdtempSync(join(tmpdir(),'ze-teach-'))
  const file=join(root,'recipes.sqlite')
  let db=new DatabaseSync(file)
  t.after(()=>{db.close();rmSync(root,{recursive:true,force:true})})
  const open=(workspace='office')=>new Teaching(db,workspace,()=>true,()=>fields)
  const teach=open(),other=open('other'),stale=open()
  const {skillVersionId:id}=teach.capture(events)
  teach.approve(id)
  other.approve(other.capture(events).skillVersionId)
  stale.capture(events)
  fields[0].slot=5
  assert.throws(()=>teach.inspect(id),/Fresh teaching review/)
  fields[0].slot=0
  assert.throws(()=>stale.approve(id),/Fresh teaching review/)
  db.close()
  db=new DatabaseSync(file)
  const reopened=open()
  assert.equal(reopened.status().skillVersionId,null)
  assert.throws(()=>reopened.restore(id),/Fresh teaching review/)
  assert.throws(()=>reopened.inspect(id),/Fresh teaching review/)
  assert.equal(open('other').inspect(id).skillVersionId,id)
  reopened.approve(reopened.capture(events).skillVersionId)
  reopened.disable()
  reopened.restore(id)
  assert.equal(reopened.inspect(id).skillVersionId,id)
  reopened.disable()
  fields[0].role='button'
  assert.throws(()=>reopened.restore(id),/Fresh teaching review/)
  fields[0].role='textbox'
  assert.throws(()=>open().restore(id),/Fresh teaching review/)
})
test('PJ06 PJ08 typed canvas round trip, exact pinned review and explicit rollback',t=>{
  const {open,events}=setup(t)
  const teach=open()
  const v1=teach.capture(events,{kind:'present',target:'control-1'})
  const graph=JSON.parse(v1.text)
  assert.deepEqual(graph,v1.graph)
  graph.actions[0].parameter='private-canary'
  assert.throws(()=>teach.canvas(JSON.stringify(graph)))
  assert.deepEqual(teach.canvas(v1.text),v1.graph)
  teach.approve(v1.skillVersionId)
  const v2=teach.capture(events.slice(0,2))
  teach.approve(v2.skillVersionId)
  assert.throws(()=>teach.inspect(v1.skillVersionId))
  teach.disable()
  assert.throws(()=>teach.inspect(v2.skillVersionId))
  teach.restore(v1.skillVersionId)
  assert.deepEqual(open().inspect(v1.skillVersionId),v1)
})
