import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createTeam} from '../packages/teams/index.ts'
import f from '../fixtures/W11.json' with {type:'json'}

const ok=()=>({tokens:1,cost:1,artifacts:['shared','private'],text:'secret'})
function setup(send=ok,limit=10,role='researcher',policy) {
  const db=new DatabaseSync(':memory:')
  const calls=[]
  const bots=['ze','a','b','c'].map((id,i)=>({
    id,role:['main',role,'secretary','operations'][i],name:id,persona:i?f.persona:'Ze',
    language:i?'ar':'en',voice:'default',instructions:'research',permissions:['read'],
    tools:i?['read','write']:['read'],connections:[],revision:1,fallback:'off',
    selection:{provider:['local','A','B','C'][i],instanceId:id,model:'model-'+id,
      account:'acct-'+id,endpoint:i?'https://'+id+'.invalid/':'http://127.0.0.1/',
      credential:'oskey:'+id,version:'v1',context:100,microUnitsPerToken:1,enabled:true},
    maxTokensPerSession:i?10:limit,maxCost:i?10:limit,delegates:i?[]:['a','b','c']
  }))
  const routes=bots.map(b=>b.selection)
  const owner={
    available:()=>routes,
    authorize:q=>q.evidence.every(h=>h==='shared'),
    publish:(_,h)=>h==='shared',
    dispatch:async(x,signal)=>{calls.push(x);return send(x,signal)}
  }
  policy?.(bots,owner)
  const team=createTeam(db,f.workspace,bots,owner)
  const call=(bot,request=bot)=>({path:bot==='ze'?['ze']:['ze',bot],intent:f.intent,
    request,evidence:['shared'],expires:Date.now()+30000,tokens:6,dataClass:'synthetic'})
  return {team,call,db,calls,bots,routes,owner}
}

test('AW11 aggregate reservation precedes dispatch, ambiguous charges stay held',async()=>{
  const {team,call,db,calls} = setup(async()=>{throw Error('secret')})
  const results=await Promise.allSettled([team.run(call('a')),team.run(call('b'))])
  assert.match(results[0].reason.message,/held/)
  assert.match(results[1].reason.message,/budget/)
  assert.equal(calls.length,1)
  assert.equal(db.prepare("select count(*) n from team_holds where status='held'").get().n,1)
  db.close()
})

test('AW11 malformed or excess usage holds the reservation before any artifact release check',async()=>{
  for(const usage of [{tokens:7},{cost:7},{tokens:-1},{cost:NaN}]) {
    const {team,owner,call,db}=setup(()=>({...ok(),...usage}))
    let releases=0
    owner.publish=()=>{releases++;return true}
    await assert.rejects(team.run(call('a')),/held/)
    assert.equal(releases,0)
    const row=db.prepare('SELECT status,tokens,cost FROM team_holds').get()
    assert.deepEqual({...row},{status:'held',tokens:6,cost:6})
    db.close()
  }
})

test('AW11 pinned route removal, changed account and exhausted child never dispatch',async()=>{
  const {team,call,db,calls,routes}=setup(()=>({...ok(),tokens:6,cost:6}),50)
  await team.run(call('a'))
  await assert.rejects(team.run(call('a','next')),/budget/)
  routes.pop()
  await assert.rejects(team.run(call('c')),/Pinned/)
  routes[2].account='wrong'
  await assert.rejects(team.run(call('b')),/Pinned/)
  assert.equal(calls.length,1)
  db.close()
})

test('PB01-11 role templates never grant sibling facts or additional tools',async()=>{
  for(const role of f.roles.slice(1)) {
    const {team,call,db,calls}=setup(ok,10,role)
    await assert.rejects(team.run({...call('a'),evidence:['sibling']}),/Denied/)
    const result=await team.run(call('a'))
    assert.deepEqual(result,{bot:'a',provider:'A',model:'model-a',account:'acct-a',artifacts:['shared']})
    assert.deepEqual(calls[0].tools,['read'])
    assert.deepEqual(calls[0].memoryScope,[f.workspace,'a'])
    assert.equal(calls.length,1)
    db.close()
  }
})

test('PB12 PB18-22 PN19 PN22 independent profiles and four simultaneous requests',async()=>{
  const {team,call,db,calls,bots}=setup(ok,30)
  team.edit({...bots[1],revision:2,persona:'new'})
  const requests=['ze','a','b','c'].map(id=>team.run({...call(id),intent:'task_'+id}))
  await assert.rejects(team.run(call('b','extra')),/Busy/)
  await Promise.all(requests)
  assert.deepEqual(calls.map(c=>c.route.credential),['oskey:ze','oskey:a','oskey:b','oskey:c'])
  assert.deepEqual(calls.map(c=>c.persona),['Ze','new',f.persona,f.persona])
  assert.throws(()=>team.edit({...bots[2],revision:2,delegates:['ze']}),/graph/)
  await assert.rejects(team.run(call('b')),/UNIQUE/)
  db.close()
})

test('revocation during dispatch and rollback quarantine unknown results',async()=>{
  const {team,call,db,routes}=setup(ok,40)
  const a=team.run(call('a'))
  routes.splice(1,1)
  await assert.rejects(a,/held/)
  const b=team.run(call('b'))
  team.singleAssistant()
  await assert.rejects(b,/held/)
  await assert.rejects(team.run(call('c')),/denied/)
  assert.equal((await team.run(call('ze'))).provider,'local')
  db.close()
})

function intentPolicy(){
  return [
    {intent:'answer',role:'main',path:['ze']},
    {intent:'research',role:'researcher',path:['ze','a']},
    {intent:'organize',role:'secretary',path:['ze','b']},
    {intent:'coordinate',role:'operations',path:['ze','c']}
  ]
}
test('PN19 configured specialist intents use only their authorized path and one parent budget',async t=>{
  const policy=intentPolicy()
  const {team,call,db,calls,bots}=setup(ok,18,'researcher',(_,owner)=>{owner.intentRoutes=policy})
  t.after(()=>db.close())
  const request=(intent,key=intent)=>{
    const {path,...rest}=call('ze',key)
    return {...rest,intent}
  }
  policy[1].path[1]='b'
  await assert.rejects(team.run(request('unknown')),/Intent denied/)
  await assert.rejects(team.run({...request('organize'),path:['ze','a']}),/Intent denied/)
  await assert.rejects(team.run({...request('research'),evidence:['private']}),/Denied/)
  assert.equal(db.prepare('SELECT count(*) n FROM team_holds').get().n,0)
  const pending=['research','organize','coordinate'].map(intent=>team.run(request(intent)))
  assert.deepEqual(calls.map(c=>[c.intent,c.bot,c.memoryScope,c.tools]),[
    ['research','a',[f.workspace,'a'],['read']],
    ['organize','b',[f.workspace,'b'],['read']],
    ['coordinate','c',[f.workspace,'c'],['read']]
  ])
  const held=db.prepare("SELECT sum(tokens) tokens,sum(cost) cost FROM team_holds JOIN team_scopes USING(workspace,request) WHERE bot='ze' AND status='held'").get()
  assert.deepEqual({...held},{tokens:18,cost:18})
  await assert.rejects(team.run(request('answer')),/budget exhausted/)
  await Promise.all(pending)
  team.edit({...bots[1],role:'secretary',revision:2})
  await assert.rejects(team.run(request('research','changedRole')),/Intent denied/)
  team.singleAssistant()
  await assert.rejects(team.run(request('coordinate','afterRollback')),/Delegation denied/)
  assert.equal((await team.run(request('answer','direct'))).bot,'ze')
  assert.deepEqual(calls.map(c=>c.bot),['a','b','c','ze'])
})

test('PN19 ambiguous configuration, incorrect roles and empty owner policy deny delegation',async t=>{
  const {db,bots,owner,call,calls}=setup()
  t.after(()=>db.close())
  const [direct,research]=intentPolicy()
  for(const intentRoutes of [[direct,direct],[{...research,role:'secretary'}],[{...research,path:['a']}]]){
    assert.throws(()=>createTeam(db,f.workspace,bots,{...owner,intentRoutes}))
  }
  const empty=createTeam(db,f.workspace,bots,{...owner,intentRoutes:[]})
  await assert.rejects(empty.run(call('a')),/Intent denied/)
  assert.deepEqual(calls,[])
})

test('PN22 four active roles across two accounts meet the synthetic dispatch p95 budget',async t=>{
  const offered=new Map(),latencies=[]
  let gate
  const {team,db,calls}=setup(async input=>{
    latencies.push(performance.now()-offered.get(input.request))
    await gate.promise
    return ok()
  },120,'researcher',(bots,owner)=>{
    owner.intentRoutes=intentPolicy()
    bots.forEach((bot,i)=>{
      bot.selection.account='acct-'+i%2
      bot.maxTokensPerSession=bot.maxCost=120
    })
  })
  t.after(()=>db.close())
  // Dispatch only. Queue delay, alert and stop priority have separate P6 tests.
  for(let round=0;round<25;round++){
    gate=Promise.withResolvers()
    const pending=intentPolicy().map(({intent})=>{
      const request=intent+round
      offered.set(request,performance.now())
      return team.run({intent,request,evidence:['shared'],expires:Date.now()+30000,tokens:6,dataClass:'synthetic'})
    })
    try{
      assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='held'").get().n,4)
      await assert.rejects(team.run({intent:'research',request:'extra'+round,evidence:['shared'],
        expires:Date.now()+30000,tokens:6,dataClass:'synthetic'}),/Busy/)
    }finally{gate.resolve()}
    await Promise.all(pending)
  }
  assert.equal(latencies.length,100)
  assert.equal(new Set(calls.map(c=>c.route.account)).size,2)
  for(const bot of ['ze','a','b','c'])assert.equal(calls.filter(c=>c.bot===bot).length,25)
  const p95=latencies.sort((a,b)=>a-b)[Math.ceil(.95*latencies.length)-1]
  t.diagnostic('PN22 offer to synthetic dispatch p95 '+p95.toFixed(3)+' ms across 100 dispatches')
  assert.ok(p95<=250)
  assert.equal(db.prepare("SELECT sum(cost) cost FROM team_holds WHERE status='settled'").get().cost,100)
})
