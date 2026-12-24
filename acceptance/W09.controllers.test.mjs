// W09.test.mjs fixture with W04 authenticated connections and two separate local views.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {openOwner} from '../apps/owner/index.ts'
import {localAnchor} from '../packages/fencing/anchor.ts'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {openScheduleControllers,openWarnings} from '../packages/schedules/controller.ts'

const due=Date.parse('2027-02-01T10:00Z')
const rule={id:'draft',revision:1,title:'Private preview',device:'laptop',epoch:7,
  date:'2027-02-01',time:'10:00',zone:'UTC',kind:'read',repeat:'daily',windowMs:60000}
function fixture(t,start=due-30000,device='laptop'){
  const root=mkdtempSync(join(tmpdir(),'w09-control-'))
  for(const d of ['owner','proof'])mkdirSync(join(root,d))
  const env={time:start,keys:true,power:true}
  const now=()=>env.time
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:device,profile:'profile-synthetic',wallClock:now})
  const anchor=localAnchor(join(root,'head'))
  const registry=new ConnectionRegistry(now)
  const common={principal:'alice',workspace:'demo',subject:'alice',bot:'planner',botRevision:'1',
    account:'local',epoch:'7',generation:'1',displayName:'Operator',osAccount:'fixture',profileUnlocked:true}
  const sessions=new SessionTable(['panel','detail'].map(channel=>({...common,channel,handle:channel,applicationKeyRef:channel})))
  const warningFile=join(root,'alerts')
  const warnings=openWarnings(warningFile,now)
  const host=openScheduleControllers({file:join(root,'journal'),workspace:'demo',device,epoch:7,
    secret:randomBytes(32),now,anchor,owner,authorize:()=>true,
    preflight:()=>({heartbeat:now(),cost:0,credentials:true,permissions:true,power:env.power,notifications:true})},
    {registry,sessions,principal:'alice',keyUnlocked:()=>env.keys,warnings})
  const panel=registry.issue('alice','panel'),detail=registry.issue('alice','detail')
  const a=host.view(panel,'panel'),b=host.view(detail,'detail')
  t.after(()=>{host.close();warnings.close();owner.close();anchor.close();rmSync(root,{recursive:true,force:true,maxRetries:3})})
  return {host,env,registry,sessions,panel,detail,a,b,owner,warnings,warningFile,now}
}
test('PE01 PE02 PE03 Q02 lost preparation leaves both authenticated controllers disabled on the selected device',t=>{
  const {host,a,b,env,registry,panel,owner}=fixture(t)
  assert.throws(()=>host.view({...panel},'panel'))
  assert.throws(()=>host.view(panel,'detail'))
  assert.throws(()=>host.view(registry.issue('other','panel'),'panel'))
  assert.throws(()=>b.prepare({...rule,device:'hosted'}))
  a.prepare(rule) // discard returned acknowledgement
  registry.close(panel)
  assert.throws(()=>a.list())
  env.time=due
  assert.deepEqual(host.poll(),[])
  const restored=host.view(registry.issue('alice','panel'),'panel')
  for(const view of [restored,b]){
    const status=view.list()[0]
    assert.equal(status.state,'prepared')
    assert.equal(status.rule.device,'laptop')
    assert.ok(status.warning)
  }
  owner.revokeSession('alice')
  assert.throws(()=>b.list())
  assert.throws(()=>host.poll())
})
test('PE02 explicit personal server retains authority across a coverage gap',t=>{
  const {a,b,host,env,sessions}=fixture(t,due-120000,'personal-server')
  assert.throws(()=>a.prepare(rule))
  const proof=a.prepare({...rule,device:'personal-server'})
  a.commit(proof,'armed')
  assert.equal(b.status(rule.id).rule.device,'personal-server')
  host.poll()
  env.time+=30000
  host.poll()
  env.time=due
  env.power=false
  assert.deepEqual(host.poll(),[])
  assert.match(b.list()[0].warning,/Deferred/)
  env.power=true
  env.time+=1000
  assert.equal(host.poll().length,1)
  assert.deepEqual(host.coverage(),[[due-120000,due-90000],[due+1000,due+1000]])
  sessions.revokeNewGenerations()
  assert.throws(()=>a.list())
  assert.throws(()=>b.list())
})
test('PA09 Q03 second controller corrects revision 3 while the first observes progress and resolves a lost commit',t=>{
  const {a,b,env,host}=fixture(t)
  let stale
  for(let revision=1;revision<=3;revision++){
    stale=a.prepare({...rule,revision})
    a.commit(stale,'ack'+revision)
    a.status(rule.id)
  }
  assert.equal(a.list()[0].rule.revision,3)
  const update=b.prepare({...rule,revision:4,title:'Corrected preview'})
  assert.throws(()=>a.commit(update,'foreign'))
  b.commit(update,'ack4') // discard final reply
  assert.equal(a.list()[0].unconfirmed,true)
  assert.throws(()=>a.commit(stale,'ack3'))
  const live=a.status(rule.id)
  assert.equal(live.activation,'ack4')
  assert.equal(live.history.at(-1).revision,3)
  assert.equal(live.rule.revision,4)
  env.time=due
  assert.deepEqual(host.poll().map(o=>[o.revision,o.title]),[[4,'Corrected preview']])
  assert.deepEqual(host.poll(),[])
  assert.deepEqual(host.coverage(),[[due,due]])
  env.keys=false
  assert.throws(()=>b.status(rule.id))
})
test('PE11 independent generic warnings survive both controllers and owner going offline',t=>{
  const {a,b,registry,panel,detail,env,warnings,warningFile,host,now}=fixture(t,due-31*60000)
  const proof=a.prepare(rule)
  assert.equal(b.list()[0].state,'prepared')
  a.commit(proof,'ack')
  assert.deepEqual(warnings.take(),[])
  registry.close(panel);registry.close(detail)
  host.close();warnings.close()
  for(const text of [rule.id,rule.title,'alice','laptop',proof.signature])
    assert.equal(readFileSync(warningFile).includes(text),false)
  const independent=openWarnings(warningFile,now)
  try{
    for(const at of [due-30*60000,due-5*60000,due]){
      env.time=at
      assert.deepEqual(independent.take(),[{at,message:'Check local schedule readiness'}])
      assert.deepEqual(independent.take(),[])
    }
  }finally{independent.close()}
})
