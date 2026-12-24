// Adapt W11.providers.test.mjs loopback identity, receiver and profile fixtures.
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openChat} from '../apps/shell/chat.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {ConnectionRegistry, SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {desktopProviderEditor,desktopProviderTeam} from '../packages/teams/providers.ts'
import {Memory} from '../packages/memory/index.ts'

async function setup(t,{parentCap=500,childCap=500}={}) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const connections=new ConnectionRegistry(Date.now)
  const connection=connections.issue('alice','desktop')
  const identity={handle:'session',principal:'alice',channel:'desktop',workspace:'office',
    bot:'ze',botRevision:'1',account:'acctze',subject:'local',epoch:'1',generation:'1',
    osAccount:'alice',applicationKeyRef:'oskey:app',profileUnlocked:true,displayName:'Alice'}
  const sessions=new SessionTable([identity])
  const ring=new Keyring(['app','ze','peer','other'].map(id=>({ref:'oskey:'+id,owner:'alice',locked:false})))
  const seen=[], released=[], profiles=[]
  const settings={redirect:false,revoke:false}
  for (const id of ['ze','peer','other']) {
    const peer=id!=='ze'
    const server=createServer(async (req,res)=>{
      let body=''
      for await(const chunk of req) body+=chunk
      seen.push({id,url:req.url,headers:req.headers,body:JSON.parse(body)})
      if(settings.redirect) return res.writeHead(307,{location:profiles[0].selection.endpoint}).end()
      settings.onReceive?.()
      if(settings.holdResponse)await settings.holdResponse
      if(settings.revoke) connections.close(connection)
      res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(peer?
        {model:id,stop_reason:'end_turn',content:[{type:'text',text:'Research'}],usage:{input_tokens:5,output_tokens:3}}:
        {model:id,choices:[{finish_reason:'stop',message:{role:'assistant',content:'Hello',...settings.message}}],usage:{prompt_tokens:6,completion_tokens:2,total_tokens:8,...settings.usage}}))
    })
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>{server.close();server.closeAllConnections()})
    profiles.push({id,name:id,role:peer?'researcher':'main',persona:'friendly',instructions:'answer',
      language:'en',voice:'default',tools:[],permissions:[],connections:[],revision:1,
      delegates:peer?[]:['peer','other'],maxTokensPerSession:peer?childCap:parentCap,maxCost:500,fallback:'off',
      selection:{instanceId:id,provider:peer?'anthropic':'openai',model:id,account:'acct'+id,
        credential:'oskey:'+id,endpoint:'http://127.0.0.1:'+server.address().port+(peer?'/v1/messages':'/v1/chat/completions'),
        version:'v1',context:200,microUnitsPerToken:1,enabled:true}})
  }

  const root=mkdtempSync(join(tmpdir(),'ze-provider-dispatch-'))
  const chat=openChat(root)
  t.after(()=>{settings.memory?.close();chat.close();rmSync(root,{recursive:true,force:true})})
  const id=chat.run({op:'bot',name:'Research',provider:'ollama',model:'small'}).current.botId
  const other=chat.run({op:'bot',name:'Verify',provider:'ollama',model:'small'}).current.botId
  const ids=['ze',id,other]
  const keys=new Map(ids.map((bot,i)=>[chat.providerIdentity(bot),profiles[i].id]))
  const routes=profiles.map(p=>p.selection)
  const bots=profiles.map(({selection,...p},i)=>({...p,id:ids[i],delegates:i?[]:[id,other]}))
  const access={connections,connection,sessions,identity,ring,currentEpoch:()=>'1',
    available:()=>routes,permit:()=>true,
    configure:(p,b,r)=>p==='alice'&&keys.get(b)===r.instanceId,
    canDisconnect:(p,w,b)=>p==='alice'&&w==='office'&&keys.has(b),
    key:(p,w,b,r)=>p==='alice'&&w==='office'&&r.credential==='oskey:'+keys.get(b)?'synthetic-'+keys.get(b):null,
    prompt:input=>({text:settings.prompt?.(input)??'Synthetic prompt',reservedInput:100}),
    release:(q,text)=>{released.push(text);return 'result'+q.request}}
  const create=()=>desktopProviderTeam(db,'office',access,chat,bots)
  assert.throws(create,/Missing provider/)
  const editors=bots.map(bot=>desktopProviderEditor(db,'office',access,chat,bot.id,()=>bot.name))
  for(const edit of editors){
    const view=edit({op:'view'})
    assert.equal(view.items.length,1)
    edit({op:'select',revision:view.revision,choice:view.items[0].id})
  }
  const team=create()
  const run=(path,request,owner=team)=>owner.run({path,request,dataClass:'synthetic',intent:'preview',
    evidence:[],tokens:120,expires:Date.now()+20000})
  return {id,other,seen,released,settings,run,edit:editors[1],chat,db,root,keys,routes,create,access}
}

test('PN19 desktop UUID intent bindings survive same-role siblings without permitting path substitution',async t=>{
  const {id,other,seen,access,create}=await setup(t)
  access.intentRoutes=[
    {intent:'answer',role:'main',path:['ze']},
    {intent:'research',role:'researcher',path:['ze',id]},
    {intent:'verify',role:'researcher',path:['ze',other]}
  ]
  const team=create()
  const run=(intent,path)=>team.run({intent,path,request:intent,dataClass:'synthetic',
    evidence:[],tokens:120,expires:Date.now()+20000})
  await assert.rejects(run('research',['ze',other]),/Intent denied/)
  await assert.rejects(run('missing'),/Intent denied/)
  assert.equal(seen.length,0)
  await Promise.all([run('answer'),run('research'),run('verify')])
  assert.deepEqual(seen.map(s=>s.id).sort(),['other','peer','ze'])
})

test('W11 single-assistant rollback fences active and queued W04 delegates while direct Ze survives',{timeout:15000},async t=>{
  const {id,other,seen,released,settings,run,db,create}=await setup(t)
  const team=create()
  const received=Promise.withResolvers(),respond=Promise.withResolvers()
  settings.onReceive=()=>{if(seen.length===4)received.resolve()}
  settings.holdResponse=respond.promise
  t.after(()=>{respond.resolve();team.close()})
  const requests=[
    run(['ze',id],'first',team),
    run(['ze',other],'second',team),
    run(['ze',id],'third',team),
    run(['ze'],'direct',team),
    run(['ze',other],'queued',team)
  ]
  const results=Promise.allSettled(requests)
  await received.promise
  const holds=()=>db.prepare('SELECT request,status,tokens,cost FROM team_holds ORDER BY request').all().map(r=>({...r}))
  assert.deepEqual(holds().map(r=>r.request),['direct','first','second','third'])
  assert.ok(holds().every(r=>r.status==='held'&&r.tokens===120&&r.cost===120))
  team.singleAssistant()
  respond.resolve()
  const finished=await results
  for(const delegate of finished.slice(0,3)){
    assert.equal(delegate.status,'rejected')
    assert.match(delegate.reason.message,/budget held/)
  }
  assert.equal(finished[3].status,'fulfilled')
  assert.equal(finished[3].value.bot,'ze')
  assert.equal(finished[4].status,'rejected')
  assert.match(finished[4].reason.message,/Delegation denied/)
  await assert.rejects(run(['ze',id],'late',team),/Delegation denied/)
  assert.deepEqual(seen.map(s=>s.id).sort(),['other','peer','peer','ze'])
  assert.deepEqual(released,['Hello'])
  assert.equal((await run(['ze'],'after',team)).bot,'ze')
  assert.equal(seen.length,5)
  assert.deepEqual(released,['Hello','Hello'])
  assert.deepEqual(holds(),[
    ...['after','direct'].map(request=>({request,status:'settled',tokens:8,cost:8})),
    ...['first','second','third'].map(request=>({request,status:'held',tokens:120,cost:120}))
  ])
  assert.equal(db.prepare("SELECT count(*) n FROM team_scopes WHERE request IN ('queued','late')").get().n,0)
})

test('W11 saved desktop identities route Ze and a custom agent independently through W04',async t=>{
  const {id,seen,released,run,db}=await setup(t)
  await assert.rejects(run(['ze','bot-'+id],'forged'))
  assert.equal(seen.length,0)
  await Promise.all([run(['ze'],'lead'),run(['ze',id],'research')])
  assert.deepEqual(released.sort(),['Hello','Research'])
  assert.equal(seen.length,2)
  for(const {id,headers,body} of seen){
    assert.equal(body.model,id)
    assert.equal(headers.authorization,id==='ze'?'Bearer synthetic-ze':undefined)
    assert.equal(headers['x-api-key'],id==='peer'?'synthetic-peer':undefined)
  }
  assert.equal(db.prepare("SELECT sum(tokens) n FROM team_holds WHERE status='settled'").get().n,16)
})

for(const mode of ['disconnect','close','revoke'])test('W11 desktop refuses stale release during '+mode,async t=>{
  const {id,settings,seen,released,run,edit,chat}=await setup(t)
  settings.onReceive=()=>{
    if(mode==='close')chat.close()
    else if(mode==='disconnect')edit({op:'clear',revision:edit({op:'view'}).revision})
    else settings.revoke=true
  }
  await assert.rejects(run(['ze',id],'initial'))
  await assert.rejects(run(['ze',id],'stale'))
  assert.equal(seen.length,1)
  assert.deepEqual(released,[])
})

test('W11 removal during prompt assembly prevents the first send and any provider charge',async t=>{
  const {id,seen,released,settings,run,routes,db}=await setup(t)
  settings.prompt=()=>{
    routes.splice(1,1)
    return 'Do not deliver'
  }
  await assert.rejects(run(['ze',id],'withdrawn'),/held/)
  assert.equal(seen.length,0)
  assert.deepEqual(released,[])
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='settled'").get().n,0)
  assert.equal(db.prepare("SELECT status FROM team_holds WHERE request='withdrawn'").get().status,'held')
})

test('W11 removed model holds the active attempt and requires explicit editor recovery without fallback',async t=>{
  const {id,seen,released,settings,run,edit,db,routes,create}=await setup(t)
  const path=['ze',id]
  const original=routes[1]
  // Same endpoint and account, but a different model. Never inherit approval.
  settings.onReceive=()=>{routes[1]={...original,model:'replacement'}}
  await assert.rejects(run(path,'interrupted'),/held/)
  assert.deepEqual(released,[])
  assert.equal(db.prepare("SELECT status FROM team_holds WHERE request='interrupted'").get().status,'held')
  await assert.rejects(run(path,'noFallback'))
  assert.throws(create)
  const lost=edit({op:'view'})
  assert.equal(lost.items.length,1)
  assert.equal(lost.items[0].selected,false)
  edit({op:'clear',revision:lost.revision})
  delete settings.onReceive
  routes[1]=original
  assert.throws(create,/Missing provider/)
  const restored=edit({op:'view'})
  assert.equal(restored.configured,false)
  edit({op:'select',revision:restored.revision,choice:restored.items[0].id})
  await assert.rejects(run(path,'staleTeam'))
  assert.deepEqual(seen.map(s=>s.body.model),['peer'])
  const current=create()
  await assert.rejects(run(path,'interrupted',current))
  assert.equal(seen.length,1)
  await run(path,'explicitNewRequest',current)
  assert.deepEqual(seen.map(s=>s.body.model),['peer','peer'])
  assert.deepEqual(released,['Research'])
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='held'").get().n,1)
})

test('W11 sibling dispatches compete for the same parent ceiling across desktop team handles',async t=>{
  const {id,other,run,seen,released,db,create}=await setup(t,{parentCap:120})
  const second=create()
  const results=await Promise.allSettled([run(['ze',id],'first'),run(['ze',other],'second',second)])
  assert.equal(results[0].status,'fulfilled')
  assert.match(results[1].reason.message,/budget exhausted/)
  assert.deepEqual(seen.map(s=>s.id),['peer'])
  assert.equal(released.length,1)
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds").get().n,1)
  assert.equal(db.prepare("SELECT count(*) n FROM team_scopes WHERE request='second'").get().n,0)
  assert.equal(db.prepare("SELECT tokens FROM team_holds WHERE request='first'").get().tokens,8)
})

test('W11 an exhausted child cannot borrow a sibling route or charge a refused request',async t=>{
  const {id,other,run,seen,released,db}=await setup(t,{childCap:120})
  await run(['ze',id],'used')
  await assert.rejects(run(['ze',id],'overCap'),/budget exhausted/)
  assert.equal(seen.length,1)
  await run(['ze',other],'independent')
  assert.deepEqual(seen.map(s=>s.id),['peer','other'])
  assert.equal(released.length,2)
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE request='overCap'").get().n,0)
})

test('W11 W12 private notes follow the selected desktop subject to its receiver only',async t=>{
  const {id,other,run,seen,root,keys,settings}=await setup(t)
  // Adapt W12.test.mjs consent and independent citation checks to W11 scopes.
  const notes=new Map([...keys].map(([subject,label])=>[subject,'Private note for '+label]))
  const memory=new Memory({profile:'synthetic',file:join(root,'facts'),ledger:join(root,'ledger'),
    now:()=>1,active:({workspace,subject})=>workspace==='office'&&notes.has(subject),
    source:({subject},ref,page)=>ref==='memo'&&page===1?notes.get(subject):undefined})
  settings.memory=memory
  for(const [subject,text] of notes)memory.save({workspace:'office',subject},
    {source:'memo',page:1,text,expires:50,consent:true,kind:'project'})
  settings.prompt=({memoryScope:[workspace,subject]})=>memory.export({workspace,subject}).map(m=>m.text).join('\n')
  await Promise.all([run(['ze'],'parent'),run(['ze',id],'child'),run(['ze',other],'sibling')])
  assert.equal(seen.length,3)
  for(const {id,body} of seen){
    assert.equal(body.messages.at(-1).content,'Private note for '+id)
    for(const label of keys.values())if(label!==id)assert.equal(JSON.stringify(body).includes('Private note for '+label),false)
  }
})

test('W11 desktop queued work can be stopped before the provider sees it',async t=>{
  const {create,run,seen,db}=await setup(t)
  const owner=create()
  const first=Array.from({length:4},(_,i)=>run(['ze'],'early'+i,owner))
  const pending=run(['ze'],'queued',owner)
  owner.stop('queued')
  await assert.rejects(pending,/Stopped before dispatch/)
  await Promise.all(first)
  assert.equal(seen.length,4)
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE request='queued'").get().n,0)
  owner.close()
  await assert.rejects(run(['ze'],'later',owner),/Queue closed/)
})
