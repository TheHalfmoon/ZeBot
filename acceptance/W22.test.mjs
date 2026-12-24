import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generateKeyPairSync,randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {localAnchor} from '../packages/fencing/anchor.ts'
import {openSchedules} from '../packages/schedules/index.ts'
import {studio} from '../apps/skills/index.ts'

const due=Date.parse('2027-01-04T09:00:00Z')
const events=[
  {kind:'fill',target:'control-1',at:1,value:'secret'},
  {kind:'fill',target:'control-2',at:2},
  {kind:'submit',target:'control-3',at:3},
  {kind:'click',target:'control-4',at:4}
]
const condition={kind:'present',target:'control-1'}
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'w22-'))
  const controls=['textbox','textbox','submit'].map((role,i)=>({target:'control-'+(i+1),role,slot:i,revision:1}))
  const env={time:due-30000,consent:true,present:true}
  const db=new DatabaseSync(join(dir,'studio.sqlite'))
  const anchor=localAnchor(join(dir,'anchor.sqlite'))
  const schedules=openSchedules({file:join(dir,'schedule.sqlite'),workspace:'demo',device:'local',epoch:1,
    anchor,secret:randomBytes(32),owner:{continuity:()=>({dispatchAllowed:true})},now:()=>env.time,
    authorize:()=>env.consent,preflight:()=>({heartbeat:env.time,power:true,permissions:true,credentials:true,cost:0,notifications:true})})
  const settings={db,workspace:'demo',profile:'east',reviewer:generateKeyPairSync('ed25519').privateKey,
    consent:()=>env.consent,catalog:()=>controls,present:()=>env.present,schedules}
  t.after(()=>{db.close();schedules.close();anchor.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  return {s:studio(settings),env,settings,controls,schedules,db}
}

test('PJ07 PJ09 scoped typed lesson round trip and first submit boundary',t=>{
  const {s,env}=setup(t)
  const v=s.record(events,condition)
  assert.equal(v.text.includes('secret'),false)
  assert.equal(v.text.includes('control-4'),false)
  const graph=s.canvas(v)
  assert.deepEqual(graph.condition,condition)
  assert.equal(graph.parameters.length,2)
  assert.equal(graph.reviewSubmission,true)
  assert.deepEqual(graph.actions.map(a=>a.kind),['fill','fill'])
  assert.throws(()=>s.approve({...v}))
  const reviewed=s.import(v.text)
  const grant=s.approve(reviewed)
  assert.equal(s.run(grant).state,'submit-review')
  env.present=false
  assert.equal(s.run(grant).state,'condition-false')
  env.consent=false
  assert.throws(()=>s.run(grant))
  env.consent=true
  assert.throws(()=>s.run(grant))
})
test('AW22 PN15 malicious update halts, signed restore requires fresh review',t=>{
  const {s,db,settings}=setup(t)
  const v=s.record(events,condition)
  const old=s.approve(v)
  const hostile=JSON.stringify({...JSON.parse(v.text),capabilities:['network'],command:'pay'})
  assert.equal(s.import(hostile).state,'disabled')
  assert.throws(()=>s.run(old))
  assert.equal(s.list()[0].state,'inactive')
  assert.equal(s.view(v.version).text,v.text)
  const review=s.restore(v.version)
  assert.throws(()=>s.run(old))
  const fresh=s.approve(review)
  assert.throws(()=>s.run(old))
  assert.equal(s.run(fresh).state,'submit-review')
  assert.throws(()=>studio({...settings,profile:'west'}))
  db.prepare("UPDATE bundles SET signature='stale'").run()
  assert.throws(()=>s.restore(v.version))
})
test('PJ10 PJ11 PJ17 import drift, changed submit, unsupported node and manual repair',t=>{
  const {s,controls}=setup(t)
  const v=s.record(events,condition)
  const first=s.approve(v)
  controls[0].slot=1
  controls[1].slot=0
  assert.throws(()=>s.run(first))
  const drift=s.import(v.text)
  assert.equal(drift.state,'drifted')
  assert.deepEqual(drift.changedSteps,[0,1])
  assert.throws(()=>s.approve(drift))
  const repair=s.repair(v.version)
  assert.deepEqual(repair.changedSteps,[0,1])
  assert.throws(()=>s.run(first))
  const next=s.approve(repair)
  assert.equal(s.run(next).state,'submit-review')
  assert.deepEqual(s.compare(v.version,repair.version),{changedSteps:[0,1],conditionChanged:false,submissionChanged:false})
  controls[2].revision++
  assert.throws(()=>s.run(next))
  assert.deepEqual(s.repair(repair.version).changedSteps,[2])
  const changed=JSON.parse(v.text)
  changed.events[0].kind='shell'
  assert.equal(s.import(JSON.stringify(changed)).state,'disabled')
  assert.equal(s.import(JSON.stringify({...JSON.parse(v.text),profile:'west'})).state,'disabled')
})
test('PN15 reopen retains signed history without a grant and rollback rechecks bindings',t=>{
  const {s,settings,controls}=setup(t)
  const first=s.record(events,condition)
  const previous=s.approve(first)
  const upgrade=s.record(events,{kind:'manual'})
  const latest=s.approve(upgrade)
  assert.equal(s.compare(first.version,upgrade.version).conditionChanged,true)
  const reopened=studio(settings)
  assert.throws(()=>s.run(latest))
  assert.throws(()=>reopened.run(previous))
  const restore=reopened.restore(first.version)
  const current=reopened.approve(restore)
  assert.equal(reopened.run(current).version,first.version)
  controls[2].revision++
  assert.equal(reopened.restore(first.version).state,'drifted')
  assert.throws(()=>reopened.run(current))
})
test('AV3-20 W09 weekly fixture offers, paused cleanup retains version and asks for review',t=>{
  const {s,env,schedules}=setup(t)
  const v=s.record(events,condition)
  const grant=s.approve(v)
  const rule={id:'weekly',title:'Synthetic preview',revision:1,date:'2027-01-04',time:'09:00',zone:'UTC',
    repeat:'weekly',kind:'read',device:'local',epoch:1,windowMs:60000}
  const proof=schedules.prepare(rule)
  schedules.commit(proof,'review')
  schedules.status(rule.id)
  s.bind(grant,rule.id)
  env.time=due
  assert.equal(s.poll(grant)[0].state,'submit-review')
  assert.deepEqual(s.poll(grant),[])
  env.time+=7*86400000
  assert.equal(s.poll(grant).length,1)
  schedules.pause(rule.id)
  env.time+=180*86400000
  assert.deepEqual(s.cleanup(),[{id:rule.id,version:v.version,state:'paused',reviewRequired:true}])
  assert.equal(schedules.list()[0].state,'paused')
  assert.equal(s.view(v.version).text,v.text)
})

function boundStudio(t){
  const f=setup(t)
  const grant=f.s.approve(f.s.record(events,condition))
  const rule={id:'weekly',title:'Review',revision:1,date:'2027-01-04',time:'09:00',zone:'UTC',
    repeat:'weekly',kind:'read',device:'local',epoch:1,windowMs:60000}
  f.schedules.commit(f.schedules.prepare(rule),'first')
  f.schedules.status(rule.id)
  f.s.bind(grant,rule.id)
  assert.equal(f.s.cleanup()[0].reviewRequired,false)
  return {...f,rule,grant}
}
test('AV3-20 replaced weekly activation requires explicit rebind even after confirmation',t=>{
  const {s,schedules,rule,grant,env,db}=boundStudio(t)
  schedules.commit(schedules.prepare({...rule,revision:2}),'second')
  assert.equal(s.cleanup()[0].reviewRequired,true)
  assert.throws(()=>s.bind(grant,rule.id))
  assert.throws(()=>s.poll(grant))
  schedules.status(rule.id)
  assert.equal(s.cleanup()[0].reviewRequired,true)
  // A rewritten row cannot act as the original in-memory binding.
  db.prepare('UPDATE links SET revision=2,activation=?').run('second')
  assert.equal(s.cleanup()[0].reviewRequired,true)
  assert.throws(()=>s.poll(grant))
  s.bind(grant,rule.id)
  assert.equal(s.cleanup()[0].reviewRequired,false)
  env.time=due
  assert.equal(s.poll(grant).length,1)
})
test('W22 changed submit control retires list review and linked schedule before polling',t=>{
  const {s,controls,grant,schedules}=boundStudio(t)
  controls[2].revision++
  assert.equal(s.list()[0].state,'inactive')
  controls[2].revision--
  assert.equal(s.cleanup()[0].reviewRequired,true)
  assert.throws(()=>s.run(grant))
  assert.equal(schedules.list()[0].slots.length,0)
})
test('W22 cleanup independently checks live bindings, signature and grant epoch',t=>{
  for(const change of ['drift','signature','epoch']){
    const {s,controls,grant,db,settings}=boundStudio(t)
    if(change==='drift')controls[2].slot++
    if(change==='signature')db.exec("UPDATE bundles SET signature='stale'")
    if(change==='epoch')studio(settings)
    assert.equal(s.cleanup()[0].reviewRequired,true)
    assert.equal(s.list()[0].state,'inactive')
    assert.throws(()=>s.poll(grant))
  }
})
test('W22 reopening fences all stale mutators and preserves the current schedule and grant',t=>{
  const {s:old,settings,db,rule,env,grant}=boundStudio(t)
  const version=grant.version
  const text=old.view(version).text
  const pendingOwner=studio(settings)
  const pending=pendingOwner.record(events,condition)
  const current=studio(settings)
  const active=current.approve(current.restore(version))
  current.bind(active,rule.id)
  const epoch=()=>db.prepare('SELECT epoch FROM studio_owner').get().epoch
  const expected=epoch()
  env.time=due
  for(const attempt of [
    ()=>old.record(events,condition),()=>old.import(text),()=>old.restore(version),()=>old.repair(version),
    ()=>old.disable(),()=>old.bind(grant,rule.id),()=>old.poll(grant),()=>old.run(grant),
    ()=>pendingOwner.canvas(pending),()=>pendingOwner.approve(pending)
  ]){
    assert.throws(attempt,/review/)
    assert.equal(epoch(),expected)
    assert.equal(current.run(active).state,'submit-review')
    assert.equal(current.cleanup()[0].reviewRequired,false)
  }
  assert.equal(current.poll(active).length,1)
})
test('W22 a second SQLite owner taking over during review blocks the old approval',t=>{
  const {settings,db}=setup(t)
  const separate=new DatabaseSync(db.location())
  try{
    let takeover=false,current
    const old=studio({...settings,catalog:()=>{
      if(takeover){
        takeover=false
        current=studio({...settings,db:separate})
      }
      return settings.catalog()
    }})
    const ticket=old.record(events,condition)
    takeover=true
    assert.throws(()=>old.approve(ticket),/review/)
    assert.deepEqual(current.list(),[])
    const grant=current.approve(current.record(events,condition))
    assert.throws(()=>old.disable(),/review/)
    assert.throws(()=>old.view(grant.version),/review/)
    assert.equal(current.run(grant).state,'submit-review')
  }finally{separate.close()}
})

test('W22 local measurement · four local reviewed studios to submit boundary',async t=>{
  const studios=Array.from({length:4},()=>{const {s}=setup(t);return {s,grant:s.approve(s.record(events,condition))}})
  const ms=[]
  for(let i=0;i<100;i++){
    const {s,grant}=studios[i%4]
    const start=performance.now()
    assert.equal(s.run(grant).state,'submit-review')
    ms.push(+(performance.now()-start).toFixed(4))
  }
  const sorted=ms.toSorted((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W22',cost:0,p50:sorted[49],p95:sorted[94],ms}))
})
