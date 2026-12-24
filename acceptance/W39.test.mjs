// W22 studio fixture, W07 redaction and W09 civil slots. No external adapters.
import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,hash,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {workflows,statement} from '../packages/workflows/index.ts'

const at='control-1',second='control-2',end='control-3'
const nodes=[{kind:'fill',target:at},{kind:'fill',target:second},{kind:'submit',target:end}]
const manual={kind:'manual'},event={kind:'event',source:'sheet'}
const weekly={kind:'weekly',date:'2027-03-14',time:'02:30',zone:'America/New_York'}
const condition={kind:'present',target:at}
const canvas={trigger:weekly,condition,nodes}
const text='Every week from 2027-03-14 at 02:30 America/New_York if control-1 is present then fill control-1, fill control-2, review submit control-3'
function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const controls=['textbox','textbox','submit','textbox'].map((role,i)=>({target:'control-'+(i+1),role,slot:i,revision:1}))
  const env={allowed:true,present:true}
  const reviewer=generateKeyPairSync('ed25519').privateKey
  const issuer=generateKeyPairSync('ed25519')
  const options={db,workspace:'demo',profile:'east',reviewer,publisher:issuer.publicKey,
    catalog:()=>controls,consent:()=>env.allowed,present:()=>env.present,
    schedules:new Proxy({},{get(){assert.fail('No scheduling during simulation')}}),
    ceiling:{triggers:[manual,event,weekly],conditions:[condition,{kind:'manual'}],nodes}}
  const pack=(body,key=issuer.privateKey)=>{
    const text=JSON.stringify(body)
    return {text,signature:sign(null,statement(text),key)}
  }
  return {w:workflows(options),pack,db,controls,env,options}
}

test('PJ01–05 text, conditional canvas, event and two-field recording normalize to an immutable review',t=>{
  const {w}=setup(t)
  const a=w.text(text)
  assert.equal(a.state,'review')
  assert.deepEqual(w.canvas(a),canvas)
  assert.equal(a.firstDue,null) // nonexistent civil time
  assert.equal(a.version,hash('sha256',a.text))
  const b=w.visual(w.canvas(a))
  assert.equal(a.version,b.version)
  assert.throws(()=>w.approve(a))
  const c=w.record(weekly,condition,[...nodes,{kind:'click',target:'control-4'}]
    .map((n,at)=>({...n,at,value:'DO-NOT-CAPTURE'})))
  assert.equal(c.version,b.version)
  assert.doesNotMatch(c.text,/DO-NOT-CAPTURE|control-4/)
  assert.equal(w.simulate(c).state,'submit-review')
  const e=w.text('On sheet if control-1 is present then fill control-1, fill control-2, review submit control-3')
  assert.deepEqual(w.canvas(e),{...canvas,trigger:event})
  assert.notEqual(e.version,c.version)
  assert.equal(w.text('On sheet then pay everyone').state,'disabled')
})

test('AW39 PF30 signed import, unknown nodes, changed issuer, scope and rollback never activate work',t=>{
  const {w,pack,db}=setup(t)
  const review=w.visual(canvas)
  const body=JSON.parse(review.text)
  const loaded=w.import(pack(body))
  assert.equal(loaded.version,review.version)
  const grant=w.approve(loaded)
  const foreign=generateKeyPairSync('ed25519').privateKey
  assert.equal(w.import(pack(body,foreign)).state,'disabled')
  assert.throws(()=>w.preview(grant))
  const bad=structuredClone(body)
  bad.lesson.events[1]={kind:'unknown',target:second,script:'PRIVATE'}
  const blocked=w.import(pack(bad))
  assert.equal(blocked.state,'disabled')
  assert.deepEqual(blocked.disabledSteps,[1])
  assert.doesNotMatch(JSON.stringify(blocked),/PRIVATE/)
  assert.throws(()=>w.approve(blocked))
  assert.throws(()=>w.simulate(blocked))
  const actionsOnly=structuredClone(body)
  actionsOnly.lesson.graph.actions.push({kind:'script',target:'control-1'})
  assert.deepEqual(w.import(pack(actionsOnly)).disabledSteps,[2])
  for(const altered of [{...body,profile:'west'},{...body,retry:1},{...body,trigger:{kind:'event',source:'unknown'}},
    {...body,lesson:{...body.lesson,permissions:['send']}}])
    assert.equal(w.import(pack(altered)).state,'disabled')
  assert.equal(w.visual({...canvas,nodes:[{kind:'fill',target:'control-4'}]}).state,'disabled')
  assert.equal(w.visual({...canvas,nodes:[...nodes,nodes[0]]}).state,'disabled')
  assert.equal(w.visual({...canvas,nodes:Array(201).fill(nodes[0])}).state,'disabled')
  const restored=w.restore(review.version)
  assert.equal(restored.state,'review')
  assert.throws(()=>w.preview(grant))
  assert.equal(db.prepare('SELECT count(*) n FROM recipe_active').get().n,0)
  assert.equal(w.preview(w.approve(restored)).state,'submit-review')
})

test('PJ12–16 PJ18 PN20 changed selectors require a passing new simulation and manual review',t=>{
  const {w,controls,db}=setup(t)
  const first=w.visual(canvas)
  const grant=w.approve(first)
  controls[1].slot=8
  controls[1].revision++
  assert.throws(()=>w.preview(grant))
  const repair=w.repair(first.version)
  assert.equal(repair.state,'review')
  assert.notEqual(repair.version,first.version)
  assert.deepEqual(repair.changedSteps,[1])
  assert.deepEqual(w.canvas(repair),canvas)
  assert.equal(db.prepare('SELECT count(*) n FROM recipe_active').get().n,0)
  assert.throws(()=>w.approve(repair))
  assert.equal(w.simulate(repair).state,'submit-review')
  assert.throws(()=>w.approve({...repair}))
  const next=w.approve(repair)
  assert.throws(()=>w.preview(grant))
  assert.equal(w.preview(next).steps.length,2)
  controls[1].role='button'
  assert.equal(w.repair(repair.version).state,'disabled')
  controls[1].role='textbox'
  assert.throws(()=>w.preview(next))
})

test('PJ15 every authoring route detects changed bindings against the durable last approval',t=>{
  const {w,controls,options,pack,env}=setup(t)
  const initial=w.visual(canvas)
  w.approve(initial)
  controls[1].revision++
  controls[2].slot=7
  const changed=w.visual(canvas)
  const signed=pack(JSON.parse(changed.text))
  function requiresSimulation(owner,ticket){
    assert.equal(ticket.state,'review')
    assert.equal(ticket.diff.targets,true)
    assert.equal(ticket.repair,true)
    assert.deepEqual(ticket.changedSteps,[1,2])
    assert.throws(()=>owner.approve(ticket))
  }
  requiresSimulation(w,changed)
  const reopened=workflows(options)
  requiresSimulation(reopened,reopened.visual(canvas))
  requiresSimulation(reopened,reopened.text(text))
  requiresSimulation(reopened,reopened.record(weekly,condition,nodes.map((n,at)=>({...n,at}))))
  assert.equal(reopened.import(pack(JSON.parse(initial.text))).state,'disabled')
  assert.equal(reopened.restore(initial.version).state,'disabled')
  const imported=reopened.import(signed)
  requiresSimulation(reopened,imported)
  env.present=false
  assert.equal(reopened.simulate(imported).state,'condition-false')
  assert.throws(()=>reopened.approve(imported))
  env.present=true
  reopened.simulate(imported)
  reopened.approve(imported)
  controls[1].revision--
  controls[2].slot=2
  const restored=reopened.restore(initial.version)
  requiresSimulation(reopened,restored)
  reopened.simulate(restored)
  reopened.approve(restored)
  // Restoring an older signed version must also move the comparison baseline.
  const again=workflows(options)
  assert.equal(again.visual(canvas).diff.targets,false)
  controls[1].revision++
  controls[2].slot=7
  requiresSimulation(again,again.repair(initial.version))
})

test('PJ15 drift of a predicate-only selector affects all dependent steps',t=>{
  const {w,controls}=setup(t)
  const dependent={...canvas,nodes:nodes.slice(1)}
  w.approve(w.visual(dependent))
  controls[0].revision++
  const review=w.visual(dependent)
  assert.deepEqual(review.changedSteps,[0,1])
  assert.throws(()=>w.approve(review))
  w.simulate(review)
  w.approve(review)
})

test('PN06 PN08 one setup, independent sandbox diffs and revoked review',t=>{
  const {w,env,db}=setup(t)
  const ticket=w.visual(canvas)
  const grant=w.approve(ticket)
  for(let i=0;i<10;i++){
    env.present=i<5
    const result=w.preview(grant)
    const fixture=new Map()
    if(env.present)for(const [index,field] of [at,second].entries())fixture.set(field,'p'+(index+1))
    assert.deepEqual(result.steps.map(s=>[s.target,s.parameter]),[...fixture])
    assert.equal(result.state,env.present?'submit-review':'condition-false')
    assert.equal(result.steps.some(s=>s.kind==='submit'),false)
  }
  assert.equal(db.prepare('SELECT count(*) n FROM bundles').get().n,1)
  env.allowed=false
  assert.throws(()=>w.preview(grant))
  env.allowed=true
  assert.throws(()=>w.preview(grant))
})

test('PJ15 failed fixture and disappearing predicate cannot qualify a repair',t=>{
  const {w,controls,env}=setup(t)
  const old=w.approve(w.visual(canvas))
  controls[0].revision++
  const repair=w.repair(old.version)
  env.present=false
  assert.equal(w.simulate(repair).state,'condition-false')
  assert.throws(()=>w.approve(repair))
  env.present=true
  w.simulate(repair)
  env.present=false
  assert.throws(()=>w.approve(repair))
  env.present=true
  assert.throws(()=>w.approve(repair))
  w.simulate(repair)
  controls[2].revision++
  assert.throws(()=>w.approve(repair))
  controls[2].revision--
  assert.throws(()=>w.approve(repair))
})

test('AW39 reopen checks signed history, narrowed ceiling and trigger, predicate, target and effect diffs',t=>{
  const {w,options,db}=setup(t)
  const first=w.approve(w.visual(canvas))
  const next=w.visual({trigger:event,condition:manual,nodes:[nodes[1]]})
  assert.deepEqual(next.diff,{trigger:true,condition:true,effects:true,targets:true})
  const other=workflows(options)
  assert.throws(()=>w.approve(next))
  const review=other.restore(first.version)
  assert.equal(review.state,'review')
  assert.throws(()=>other.preview(first))
  assert.equal(other.preview(other.approve(review)).state,'submit-review')
  const narrowed=workflows({...options,ceiling:{...options.ceiling,nodes:[nodes[1]]}})
  assert.equal(narrowed.restore(first.version).state,'disabled')
  db.exec("UPDATE workflow_history SET signature=zeroblob(64)")
  assert.equal(workflows(options).restore(first.version).state,'disabled')
})

test('W39 local conditional workflow simulation to submission hold',t=>{
  const {w}=setup(t),samples=[]
  for(let i=0;i<100;i++){
    const start=performance.now()
    const review=w.visual({...canvas,trigger:manual})
    assert.equal(w.simulate(review).state,'submit-review')
    samples.push(performance.now()-start)
  }
  samples.sort((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W39',cost:0,p50:samples[49],p95:samples[94],samples}))
})
