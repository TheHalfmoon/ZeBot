import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {ConnectionRegistry, SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {preferences} from '../packages/teams/preferences.ts'
import {authenticatedTeam} from '../packages/teams/providers.ts'

async function setup(t) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const connections=new ConnectionRegistry(Date.now)
  const connection=connections.issue('alice','desktop')
  const identity={handle:'session',principal:'alice',channel:'desktop',workspace:'office',
    bot:'ze',botRevision:'1',account:'acctze',subject:'local',epoch:'1',generation:'1',
    osAccount:'alice',applicationKeyRef:'oskey:app',profileUnlocked:true,displayName:'Alice'}
  const sessions=new SessionTable([identity])
  const ring=new Keyring(['app','ze','peer'].map(id=>({ref:'oskey:'+id,owner:'alice',locked:false})))
  const seen=[], released=[], profiles=[]
  const settings={redirect:false,revoke:false}
  for (const id of ['ze','peer']) {
    const peer=id==='peer'
    const server=createServer(async (req,res)=>{
      let body=''
      for await(const chunk of req) body+=chunk
      seen.push({id,url:req.url,headers:req.headers,body:JSON.parse(body)})
      if(settings.redirect) return res.writeHead(307,{location:profiles[0].selection.endpoint}).end()
      if(settings.revoke) connections.close(connection)
      res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(peer?
        {model:id,stop_reason:'end_turn',content:[{type:'text',text:'Research'}],usage:{input_tokens:5,output_tokens:3}}:
        {model:id,choices:[{finish_reason:'stop',message:{content:'Hello',...settings.message}}],usage:{prompt_tokens:6,completion_tokens:2,total_tokens:8,...settings.usage}}))
    })
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>{server.close();server.closeAllConnections()})
    profiles.push({id,name:id,role:peer?'researcher':'main',persona:'friendly',instructions:'answer',
      language:'en',voice:'default',tools:[],permissions:[],connections:[],revision:1,
      delegates:peer?[]:['peer'],maxTokensPerSession:500,maxCost:500,fallback:'off',
      selection:{instanceId:id,provider:peer?'anthropic':'openai',model:id,account:'acct'+id,
        credential:'oskey:'+id,endpoint:'http://127.0.0.1:'+server.address().port+(peer?'/v1/messages':'/v1/chat/completions'),
        version:'v1',context:200,microUnitsPerToken:1,enabled:true}})
  }
  const access={connections,connection,sessions,identity,ring,currentEpoch:()=>'1',
    available:()=>profiles.map(p=>p.selection),permit:()=>true,
    key:(principal,workspace,bot,route)=>principal==='alice'&&workspace==='office'&&route.credential==='oskey:'+bot?'synthetic-'+bot:null,
    prompt:()=>({text:'Synthetic prompt',reservedInput:100}),
    release:(q,text)=>{released.push(text);return 'result'+q.request}}
  access.preferences=preferences(db,'office',{available:access.available,allowed:()=>true})
  for(const p of profiles) access.preferences.choose(p.id,0,p.selection)
  const team=authenticatedTeam(db,'office',profiles,access)
  const run=(id,request=id,config=access)=>(config===access?team:authenticatedTeam(db,'office',profiles,config)).run({
    path:id==='ze'?['ze']:['ze',id],request,dataClass:'synthetic',intent:'preview',
    evidence:[],tokens:120,expires:Date.now()+20000})
  return {db,access,settings,seen,released,run}
}

test('W11 independent authenticated providers use distinct local endpoints and settle shared reservations',async t=>{
  const {db,run,seen,released}=await setup(t)
  const replies=await Promise.all([run('ze'),run('peer')])
  assert.deepEqual(replies.map(r=>r.provider),['openai','anthropic'])
  assert.deepEqual(released.sort(),['Hello','Research'])
  assert.equal(seen.length,2)
  for(const {id,url,headers,body} of seen){
    assert.equal(body.model,id)
    assert.equal(JSON.stringify(body).includes('synthetic-'),false)
    assert.equal(headers.authorization,id==='ze'?'Bearer synthetic-ze':undefined)
    assert.equal(headers['x-api-key'],id==='peer'?'synthetic-peer':undefined)
    assert.equal(url,id==='ze'?'/v1/chat/completions':'/v1/messages')
    assert.equal(body.max_completion_tokens??body.max_tokens,20)
  }
  assert.equal(db.prepare("SELECT sum(tokens) n FROM team_holds WHERE status='settled'").get().n,16)
})

test('W11 forged connection, stale epoch and locked child key cannot dispatch',async t=>{
  const {run,access,seen}=await setup(t)
  for(const override of [{connection:{verified:true}},{currentEpoch:()=> '2'},{identity:{...access.identity,account:'other'}}])
    await assert.rejects(run('peer','test',{...access,...override}),/Denied/)
  access.ring.lock('oskey:peer')
  await assert.rejects(run('peer'),/Denied/)
  assert.deepEqual(seen,[])
})

test('W11 denied redirects and mid-flight revocation retain holds and release nothing',async t=>{
  const {run,settings,seen,released,db}=await setup(t)
  settings.redirect=true
  await assert.rejects(run('peer'),/held/)
  settings.redirect=false
  settings.revoke=true
  await assert.rejects(run('ze'),/held/)
  assert.equal(seen.length,2)
  assert.deepEqual(released,[])
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='held'").get().n,2)
})

for(const variant of [{message:{tool_calls:[{}]}},{message:{function_call:{}}},{usage:{prompt_tokens_details:{cached_tokens:2}}}])
  test('W11 refuses mixed tool results and cached usage '+JSON.stringify(variant),async t=>{
    const {run,settings,released}=await setup(t)
    Object.assign(settings,variant)
    await assert.rejects(run('ze'),/held/)
    assert.deepEqual(released,[])
  })

test('W11 an old session cannot use a revised provider selection',async t=>{
  const {run,access,seen}=await setup(t)
  access.preferences.choose('peer',1,access.available()[1])
  await assert.rejects(run('peer'),/Denied/)
  assert.deepEqual(seen,[])
})
