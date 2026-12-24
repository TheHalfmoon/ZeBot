// Adapt W11.providers owner, session and credential fixtures. No live account.
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {providerRoutes} from '../packages/providers/routes.ts'

const request={input:30,output:10,capabilities:['structured'],restricted:false}
function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const connections=new ConnectionRegistry(Date.now)
  const connection=connections.issue('alice','desktop')
  const identity={handle:'session',principal:'alice',channel:'desktop',workspace:'office',
    bot:'ze',botRevision:'1',account:'main',subject:'local',epoch:'1',generation:'1',
    osAccount:'alice',applicationKeyRef:'oskey:app',profileUnlocked:true,displayName:'Alice'}
  const ring=new Keyring(['app','a','b','c','d'].map(id=>({ref:'oskey:'+id,owner:'alice',locked:false})))
  const routes=['a','b','c','d'].map((id,i)=>({
    provider:i===2?'openai':'ollama',instanceId:id,model:'same',version:'v1',
    endpoint:'http://127.0.0.1:'+(4100+i)+'/v1/chat/completions',enabled:true,account:'account-'+id,
    credential:'oskey:'+id,microUnitsPerToken:i,context:128,
    local:i!==2,capabilities:i===3?['text']:['text','structured']
  }))
  const access={identity,ring,connections,connection,sessions:new SessionTable([identity]),
    currentEpoch:()=> '1',available:()=>routes,canDisconnect:()=>true,
    configure:(who,bot,r)=>who==='alice'&&((bot==='A'&&r.instanceId!=='b')||(bot==='B'&&r.instanceId==='b'))}
  const profiles={A:{id:'A',revision:1,persona:'Writer',restricted:false},
    B:{id:'B',revision:1,persona:'Editor',restricted:true}}
  return {db,routes,access,profiles,open:id=>providerRoutes(db,'office',access,()=>profiles[id])}
}
function choose(service,instanceId,history='none'){
  const {items,revision}=service.review(request)
  const item=items.find(x=>x.instanceId===instanceId)
  assert.ok(item)
  return service.choose(revision,item.id,history)
}
test('PB13–16 changing A leaves B pinned to its own offline model, persona and reference',t=>{
  const {open,routes}=setup(t)
  const a=open('A'),b=open('B')
  choose(a,'a')
  choose(b,'b')
  const pending=b.prepare(request)
  choose(a,'c','selected')
  routes[2].enabled=false
  assert.throws(()=>a.prepare(request))
  assert.deepEqual(pending.release({amount:7}),{amount:7})
  const resumed=open('B').prepare(request)
  assert.equal(resumed.persona,'Editor')
  assert.equal(resumed.route.account,'account-b')
  assert.equal(resumed.route.credential,'oskey:b')
  assert.equal(resumed.route.endpoint,routes[1].endpoint)
  assert.equal(resumed.route.model,'same')
  assert.equal(resumed.history,'none')
})
test('PC11–15 restricted routes exclude hosted and unauthorized fallbacks, removed pins stay unavailable',t=>{
  const {open,routes,access}=setup(t)
  const a=open('A')
  choose(a,'a')
  const pending=a.prepare(request)
  routes[0].enabled=false
  assert.throws(()=>pending.release('late'))
  assert.throws(()=>a.prepare(request))
  assert.deepEqual(a.review({...request,restricted:true}).items,[])
  assert.deepEqual(a.review({...request,output:120}).items,[])
  const view=a.review(request)
  assert.deepEqual(view.items.map(x=>x.instanceId),['c'])
  assert.equal(view.configured,true)
  assert.ok(!JSON.stringify(view).includes('oskey:'))
  assert.equal(view.items[0].cost,80)
  assert.throws(()=>a.choose(view.revision,view.items[0].id,'all'))
  assert.throws(()=>a.choose(view.revision,view.items[0].id,'none'))
  choose(a,'c')
  assert.throws(()=>a.prepare({...request,restricted:true}))
  const approved=a.prepare(request)
  access.ring.lock('oskey:c')
  assert.throws(()=>approved.release('late'))
  assert.throws(()=>a.prepare(request))
})
test('PN21 explicit portable selection preserves structured output and rejects stale responses',t=>{
  const {open,routes,profiles}=setup(t)
  const a=open('A')
  choose(a,'a')
  const first=a.prepare(request)
  const result={total:42,items:['one','two']}
  const value=first.release(result)
  assert.throws(()=>first.release(result))
  const pending=a.prepare(request)
  choose(a,'c','selected')
  assert.throws(()=>pending.release(result))
  const second=a.prepare(request)
  assert.equal(second.history,'selected')
  assert.notEqual(first.route.endpoint,second.route.endpoint)
  assert.deepEqual(value,second.release(result))
  const stale=a.review(request)
  routes[2].microUnitsPerToken++
  assert.throws(()=>a.choose(stale.revision,stale.items.find(i=>i.instanceId==='c').id,'none'))
  assert.throws(()=>a.prepare(request))
  choose(a,'c')
  profiles.A.revision++
  assert.throws(()=>a.prepare(request))
})
test('PC11–15 disconnection fences outstanding work and ambiguous labels cannot cross destinations',t=>{
  const {open,access,routes}=setup(t)
  const b=open('B')
  const unsafe={...routes[1]}
  for(const patch of [{endpoint:'https://example.invalid/v1/chat/completions'},{model:'same-cloud'},
    {endpoint:unsafe.endpoint+'?key=example'},{endpoint:'http://127.0.0.1/private/secret'},
    {local:false},{capabilities:['image']},{version:'unsupported'}]){
    Object.assign(routes[1],unsafe,patch)
    assert.deepEqual(b.review(request).items,[])
  }
  Object.assign(routes[1],unsafe)
  routes.push({...unsafe,account:'other'})
  assert.deepEqual(b.review(request).items,[])
  routes.pop()
  const saved=choose(b,'b')
  const pending=b.prepare(request)
  assert.equal(b.disconnect(saved.revision).configured,false)
  assert.throws(()=>pending.release('late'))
  assert.throws(()=>b.prepare(request))
  choose(b,'b')
  assert.throws(()=>b.disconnect(saved.revision))
  const binding=b.prepare(request)
  access.connections.close(access.connection)
  assert.throws(binding.check)
  assert.throws(()=>b.review(request))
})

import {pinnedReview} from '../packages/providers/index.ts'
import fixture from '../fixtures/W31.json' with {type:'json'}
test('W31 W04 profile pins the streamed proposal and denies late release after retiring and rolling back a replacement',t=>{
  const {db,routes,profiles,open}=setup(t)
  routes[0].capabilities=['text','stream','image','structured','tools']
  const service=open('A')
  choose(service,'a')
  const limit={maxTokensPerSession:100,maxCost:100}
  const job=request=>pinnedReview(db,service,{context:fixture.context,request,limit,workspaceLimit:limit})
  const wire=Buffer.from([
    {id:'one',model:'same',choices:[{index:0,delta:{tool_calls:[{index:0,id:'review1',type:'function',
      function:{name:'review',arguments:JSON.stringify(fixture.expected.arguments)}}]},finish_reason:'tool_calls'}]},
    {id:'one',model:'same',choices:[],usage:{prompt_tokens:26,completion_tokens:8,total_tokens:34}}
  ].map(frame=>'data: '+JSON.stringify(frame)+'\n\n').join('')+'data: [DONE]\n\n')
  const old=service.prepare(request)
  profiles.A.revision++
  assert.throws(()=>old.release({}))
  choose(service,'a')
  const a=job('first')
  assert.equal(a.usage().tokens,40)
  a.write(wire)
  assert.deepEqual(a.finish(),fixture.expected)
  routes[2].local=true
  routes[2].provider='ollama'
  routes[2].capabilities=routes[0].capabilities.slice()
  choose(service,'c')
  const b=job('second')
  b.write(wire)
  routes[2].enabled=false
  choose(service,'a')
  assert.throws(()=>b.finish())
  assert.equal(open('A').prepare(request).route.instanceId,'a')
  assert.throws(()=>job('over-budget'))
  assert.deepEqual(db.prepare('SELECT instance,tokens,status FROM team_route_trace JOIN team_holds USING(workspace,request) ORDER BY request').all().map(r=>[r.instance,r.tokens,r.status]),[['a',34,'settled'],['c',40,'held']])
  assert.equal(db.prepare("SELECT status FROM team_holds WHERE request='second'").get().status,'held')
})

test('PB13–16 Arabic reconfiguration cannot redirect English wire, profile or settlement',t=>{
  const {db,open,profiles,routes}=setup(t)
  profiles.A.persona='محرر عربي'
  profiles.B.persona='English editor'
  routes[0].model='arabic-v1'
  routes[1].model='english-v2'
  routes[1].capabilities=['text','image','tools','stream','structured']
  const a=open('A'),b=open('B')
  choose(a,'a')
  choose(b,'b')
  const previous=b.prepare(request)
  const limit={maxTokensPerSession:100,maxCost:100}
  const wire=pinnedReview(db,b,{context:fixture.context,request:'english',limit,workspaceLimit:limit})
  choose(a,'c','selected')
  routes[2].enabled=false
  assert.throws(()=>a.prepare(request))
  const again=open('B').prepare(request)
  assert.deepEqual(again.route,previous.route)
  assert.equal(again.route.credential,'oskey:b')
  assert.equal(again.persona,'English editor')
  assert.equal(again.history,'none')
  for(const data of [
    {choices:[{index:0,delta:{tool_calls:[{index:0,id:'review',type:'function',
      function:{name:'review',arguments:JSON.stringify(fixture.expected.arguments)}}]},finish_reason:'tool_calls'}]},
    {choices:[],usage:{prompt_tokens:25,completion_tokens:6,total_tokens:31}}
  ])wire.write(Buffer.from('data: '+JSON.stringify({...data,model:'english-v2',id:'reply'})+'\n\n'))
  wire.write(Buffer.from('data: [DONE]\n\n'))
  assert.deepEqual(wire.finish(),fixture.expected)
  assert.deepEqual({...db.prepare(`SELECT instance,account,model,tokens,cost FROM team_route_trace
    JOIN team_holds USING(workspace,request) WHERE request='english'`).get()},
    {instance:'b',account:'account-b',model:'english-v2',tokens:31,cost:31})
})
