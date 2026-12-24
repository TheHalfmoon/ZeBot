import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {copyFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {localAnchor} from '../packages/fencing/anchor.ts'
import {openOwner} from '../apps/owner/index.ts'
import {openSchedules,occurrence,warningPlan} from '../packages/schedules/index.ts'

const due=Date.parse('2026-11-01T05:30:00Z')
const rule={id:'morning',title:'Review draft',revision:1,date:'2026-11-01',time:'01:30',
  zone:'America/New_York',repeat:'daily',windowMs:60000,kind:'read',device:'laptop',epoch:7}
function fixture(t,now=due-30000){
  const root=mkdtempSync(join(tmpdir(),'w09-'))
  for(const path of ['owner','proof'])mkdirSync(join(root,path))
  const file=join(root,'schedule.sqlite')
  const env={now,authorized:true,power:true,age:0}
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'laptop',profile:'profile-synthetic',wallClock:()=>env.now})
  const anchor=localAnchor(join(root,'anchor.sqlite'))
  const config={file,workspace:'demo',device:'laptop',epoch:7,anchor,secret:randomBytes(32),owner,
    authorize:()=>env.authorized,now:()=>env.now,preflight:()=>{
      env.onSample?.()
      return {heartbeat:env.now-env.age,power:env.power,permissions:true,credentials:true,cost:0,notifications:true}
    }}
  let api=openSchedules(config)
  t.after(()=>{api.close();owner.close();anchor.close();rmSync(root,{recursive:true,force:true,maxRetries:3})})
  return {file,env,config,get api(){return api},reopen(){api.close();api=openSchedules(config)}}
}
test('AW09 first fold, skipped gap and weekly civil recurrence',()=>{
  assert.equal(occurrence(rule),due)
  assert.equal(occurrence({...rule,date:'2026-03-08',time:'02:30'}),null)
  assert.equal(occurrence({...rule,repeat:'weekly'},'2026-11-08'),Date.parse('2026-11-08T06:30Z'))
  assert.throws(()=>occurrence({...rule,date:'2026-02-30'}))
})
test('Q02 PE01 PE02 PE03 lost preparation, independent warning, selected device, no hosted fallback',t=>{
  const {api,env}=fixture(t)
  for(const patch of [{epoch:6},{device:'hosted'},{zone:'fake'}])assert.throws(()=>api.prepare({...rule,...patch}))
  const proof=api.prepare(rule)
  assert.ok(api.list()[0].warning)
  assert.ok(!JSON.stringify(warningPlan(proof)).includes(rule.title))
  assert.throws(()=>api.commit({...proof,signature:'bad'},'activation'))
  env.now=due
  assert.deepEqual(api.poll(),[])
  env.now+=60000
  assert.throws(()=>api.commit(proof,'activation'))
  assert.deepEqual(api.poll(),[])
  assert.equal(api.list()[0].state,'prepared')
})
test('Q03 R20-Overnight PE10 PE11 PE12 signed commit, lost reply, lookup, stale owner and restart',t=>{
  const f=fixture(t),{api,env}=f
  const proof=api.prepare(rule)
  api.commit(proof,'a1')
  f.reopen()
  assert.match(f.api.list()[0].warning,/unconfirmed/i)
  assert.throws(()=>f.api.prepare({...rule,revision:2}))
  assert.equal(f.api.status(rule.id).activation,'a1')
  assert.equal(f.api.commit(proof,'a1').activation,'a1')
  assert.throws(()=>f.api.commit(proof,'a2'))
  env.now=due
  env.age=91000
  assert.deepEqual(f.api.poll(),[])
  assert.ok(f.api.list()[0].warning)
  env.age=0
  env.authorized=false
  assert.throws(()=>f.api.poll())
  env.authorized=true
  f.api.close()
  copyFileSync(f.file,f.file+'.stale')
  f.reopen()
  const start=performance.now()
  const offers=f.api.poll()
  t.diagnostic('local consume ms '+(performance.now()-start).toFixed(2))
  assert.deepEqual(offers.map(x=>x.slot),['morning:2026-11-01:0'])
  f.reopen()
  assert.deepEqual(f.api.poll(),[])
  env.now+=3600000
  assert.deepEqual(f.api.poll(),[])
  env.now=due
  assert.throws(()=>f.api.poll())
  f.api.close()
  const db=new DatabaseSync(f.file,{readOnly:true})
  try{assert.equal(JSON.parse(db.prepare('SELECT body FROM journal').get().body).tasks[0].slots.length,1)}
  finally{db.close()}
  copyFileSync(f.file+'.stale',f.file)
  assert.throws(()=>openSchedules(f.config))
})
test('AW09 PE14 PE18 overnight sleep misses purchase permanently, pause preserves slot keys',t=>{
  const f=fixture(t)
  const proof=f.api.prepare({...rule,kind:'purchase',repeat:'once'})
  f.api.commit(proof,'p1')
  f.env.now=due+86400000
  f.reopen()
  assert.deepEqual(f.api.poll(),[])
  assert.equal(f.api.status(rule.id).slots[0].state,'missed')
  f.api.pause(rule.id)
  f.reopen()
  assert.equal(f.api.list()[0].slots.length,1)
  assert.deepEqual(f.api.poll(),[])
})
test('PA09 AV3-27 revision history and locked occurrence retain reason',t=>{
  const {api,env}=fixture(t)
  let stale
  for(let revision=1;revision<=4;revision++){
    const proof=api.prepare({...rule,revision,title:'Draft '+revision,...(revision===4?{lockedReason:'appointment'}:{})})
    if(revision===3)stale=proof
    api.commit(proof,'a'+revision)
    api.status(rule.id)
  }
  assert.throws(()=>api.commit(stale,'a3'))
  const task=api.list()[0]
  assert.equal(task.rule.lockedReason,'appointment')
  assert.deepEqual(task.history.map(r=>r.revision),[1,2,3])
  const revised=api.prepare({...task.rule,revision:5,time:'02:30'})
  assert.equal(revised.due,due)
  assert.equal(revised.exception.reason,'appointment')
  api.commit(revised,'a5')
  env.now=due
  assert.deepEqual(api.poll().map(o=>o.revision),[5])
  const after=api.status(rule.id)
  assert.equal(after.slots[0].reason,'appointment')
  assert.equal(after.next,Date.parse('2026-11-02T07:30Z'))
  env.now=after.next
  assert.deepEqual(api.poll().map(o=>o.slot),['morning:2026-11-02:0'])
  assert.equal(api.status(rule.id).slots[1].reason,undefined)
})
for(const late of [false,true])test('AW09 rejected '+(late?'late preflight':'commit')+' fences expired purchase across restart',t=>{
  const f=fixture(t)
  const proof=f.api.prepare({...rule,kind:'purchase',repeat:'once'})
  const before=f.config.anchor.current('schedules:demo')
  if(late)f.env.onSample=()=>{f.env.now=due+65000}
  else f.env.now=due+65000
  assert.throws(()=>f.api.commit(proof,'payment'))
  f.env.onSample=undefined
  f.env.now=due
  assert.throws(()=>f.api.commit(proof,'payment'))
  assert.throws(()=>f.api.poll())
  assert.notEqual(f.config.anchor.current('schedules:demo'),before)
  f.api.close()
  assert.throws(()=>openSchedules(f.config))
  f.env.now=due+65000
  assert.throws(()=>openSchedules({...f.config,epoch:6}))
  f.reopen()
  assert.equal(f.api.status(rule.id).state,'prepared')
  assert.deepEqual(f.api.poll(),[])
})
test('AV3-27 lost or expired locked preparation can be refreshed without changing the exception',t=>{
  const f=fixture(t,due-300000)
  const locked={...rule,lockedReason:'train'}
  const lost=f.api.prepare(locked)
  const expired=f.api.prepare(locked)
  assert.throws(()=>f.api.commit(lost,'lost'))
  f.env.now+=121000
  f.reopen()
  assert.throws(()=>f.api.commit(expired,'expired'))
  const fresh=f.api.prepare(locked)
  assert.equal(fresh.exception.reason,'train')
  assert.equal(fresh.due,due)
  f.api.commit(fresh,'active')
  assert.deepEqual(f.api.status(rule.id).history,[])
})
for(const revised of [false,true])test('AV3-27 missed unarmed lock advances only on fresh '+(revised?'revision':'preparation'),t=>{
  const f=fixture(t)
  const locked={...rule,lockedReason:'train'}
  const lost=f.api.prepare(locked)
  f.env.now=due+65000
  f.reopen()
  assert.deepEqual(f.api.poll(),[])
  assert.deepEqual(f.api.list()[0].slots,[])
  const replacement=revised?{...rule,revision:2,date:'2026-11-02',time:'03:30'}:locked
  const next=Date.parse(revised?'2026-11-02T08:30Z':'2026-11-02T06:30Z')
  f.api.prepare(replacement)
  f.reopen()
  const proof=f.api.prepare(replacement)
  assert.equal(proof.due,next)
  assert.deepEqual(f.api.list()[0].slots,[{slot:'morning:2026-11-01:0',state:'missed',due,reason:'train'}])
  assert.equal(f.api.list()[0].state,'prepared')
  assert.equal(f.api.list()[0].exception,undefined)
  assert.throws(()=>f.api.commit(lost,'lost'))
  f.api.commit(proof,'fresh')
  f.env.now=next
  assert.deepEqual(f.api.poll().map(x=>x.slot),['morning:2026-11-02:0'])
  assert.equal(f.api.status(rule.id).slots[1].reason,undefined)
})
test('AW09 failed expiry publication fences the local copy across restart',t=>{
  const f=fixture(t)
  const proof=f.api.prepare({...rule,kind:'purchase',repeat:'once'})
  const replace=f.config.anchor.replace
  f.config.anchor.replace=()=>false
  f.env.now=due+65000
  assert.throws(()=>f.api.commit(proof,'charge'))
  f.config.anchor.replace=replace
  f.env.now=due
  assert.throws(()=>f.api.commit(proof,'charge'))
  f.api.close()
  assert.throws(()=>openSchedules(f.config))
})
test('PE11 stale preparation requires fresh proof and preflight cannot extend a window',t=>{
  const {api,env}=fixture(t,due-31*60000)
  env.age=91000
  const stale=api.prepare(rule)
  assert.deepEqual(warningPlan(stale).checks,[due-30*60000,due-5*60000,due])
  env.age=0
  assert.throws(()=>api.commit(stale,'stale'))
  const proof=api.prepare({...rule,revision:2})
  api.commit(proof,'fresh')
  api.status(rule.id)
  env.now=due
  let checks=0
  env.onSample=()=>{if(++checks===2)env.now=due+60000}
  assert.deepEqual(api.poll(),[])
  assert.equal(api.status(rule.id).slots[0].state,'missed')
})

test('AV3-27 paused schedule retains the missed lock on fresh preparation without rearming',t=>{
  const f=fixture(t)
  const proof=f.api.prepare({...rule,lockedReason:'train'})
  f.api.commit(proof,'first')
  f.api.status(rule.id)
  f.api.pause(rule.id)
  f.env.now=due+65000
  f.reopen()
  assert.deepEqual(f.api.poll(),[])
  const next=f.api.prepare({...rule,revision:2,date:'2026-11-02',time:'03:30'})
  assert.equal(next.due,Date.parse('2026-11-02T08:30Z'))
  f.reopen()
  const state=f.api.status(rule.id)
  assert.equal(state.state,'prepared')
  assert.deepEqual(state.slots,[{slot:'morning:2026-11-01:0',due,state:'missed',reason:'train'}])
  f.env.now=next.due
  assert.deepEqual(f.api.poll(),[])
})

test('W09 P2 prepare commit and readback timings on one synthetic owner',t=>{
  const {api}=fixture(t),samples=[]
  for(let i=0;i<100;i++){
    const id='item-'+i
    const start=performance.now()
    const proof=api.prepare({...rule,id})
    api.commit(proof,id)
    assert.equal(api.status(id).activation,id)
    samples.push(+(performance.now()-start).toFixed(3))
  }
  t.diagnostic(JSON.stringify({label:'prepare-commit-readback',p95:samples.toSorted((a,b)=>a-b)[94],samples}))
})
