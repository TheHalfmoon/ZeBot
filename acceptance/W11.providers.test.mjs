import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {ConnectionRegistry, SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {authenticatedTeam,authenticatedPreferences,providerEditor} from '../packages/teams/providers.ts'

async function setup(t,settingsOverride={}) {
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
      settings.onReceive?.()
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
      delegates:peer?[]:['peer'],maxTokensPerSession:500,maxCost:500,fallback:'off',
      selection:{instanceId:id,provider:peer?'anthropic':'openai',model:id,account:'acct'+id,
        credential:'oskey:'+id,endpoint:'http://127.0.0.1:'+server.address().port+(peer?'/v1/messages':'/v1/chat/completions'),
        version:'v1',context:200,microUnitsPerToken:1,enabled:true}})
  }
  settingsOverride.initialize?.(profiles)
  const access={connections,connection,sessions,identity,ring,currentEpoch:()=>'1',
    available:()=>profiles.map(p=>p.selection),permit:()=>true,
    key:(principal,workspace,bot,route)=>principal==='alice'&&workspace==='office'&&route.credential==='oskey:'+bot?'synthetic-'+bot:null,
    prompt:()=>({text:'Synthetic prompt',reservedInput:100}),
    release:(q,text)=>{released.push(text);return 'result'+q.request}}
  access.configure=(principal,bot,route)=>principal==='alice' && route.instanceId===bot
  access.preferences=authenticatedPreferences(db,'office',access)
  for(const p of profiles) access.preferences.choose(p.id,0,p.selection)
  const team=authenticatedTeam(db,'office',profiles,access)
  const run=(id,request=id,config=access)=>(config===access?team:authenticatedTeam(db,'office',profiles,config)).run({
    path:id==='ze'?['ze']:['ze',id],request,dataClass:'synthetic',intent:'preview',
    evidence:[],tokens:120,expires:Date.now()+20000})
  return {db,access,settings,seen,released,run,profiles,team}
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

for(const variant of [{message:{role:'user'}},{message:{refusal:'declined'}},{usage:{prompt_tokens_details:{cache_write_tokens:2}}},{message:{tool_calls:[{}]}},{message:{function_call:{}}},{usage:{prompt_tokens_details:{cached_tokens:2}}}])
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

test('W11 authenticated selection rechecks workspace, bot, generation and credential before writing',async t=>{
  const {access,db,team}=await setup(t)
  const change=(config,bot='peer')=>authenticatedPreferences(db,'office',config).choose(bot,1,access.available()[1])
  assert.equal(team.edit,undefined)
  assert.throws(()=>change({...access,connection:{verified:true}}))
  assert.throws(()=>change({...access,currentEpoch:()=> '3'}))
  assert.throws(()=>change({...access,identity:{...access.identity,workspace:'wrong'}}))
  assert.throws(()=>change(access,'ze'))
  const delegated=authenticatedPreferences(db,'office',access)
  access.ring.lock('oskey:peer')
  assert.throws(()=>delegated.choose('peer',1,access.available()[1]))
  access.connections.close(access.connection)
  assert.throws(()=>delegated.read('ze'))
  assert.deepEqual(db.prepare('SELECT revision FROM bot_choices').all().map(r=>r.revision),[1,1])
})
test('W11 split prices settle actual units and reject stale or malformed revisions',async t=>{
  const {db,run,access,seen}=await setup(t,{initialize:profiles=>{
    Object.assign(profiles[0].selection,{microUnitsPerToken:3,pricing:{revision:1,input:1,output:3}})
  }})
  await run('ze','first')
  assert.equal(db.prepare('SELECT cost FROM team_holds').get().cost,12)
  const route=access.available()[0]
  route.pricing.revision++
  await assert.rejects(run('ze','drift'))
  assert.throws(()=>access.preferences.choose('ze',1,{...route,pricing:{...route.pricing,revision:1}}))
  for(const pricing of [{revision:0,input:1,output:1},{revision:2,input:4,output:1},{revision:2,input:1.2,output:2}]){
    route.pricing=pricing
    assert.throws(()=>access.preferences.choose('ze',1,route))
  }
  assert.equal(seen.length,1)
})
test('W11 issued generation shares lifetime across reconnects and keeps ambiguous holds across renewal',async t=>{
  const {access,run,settings,seen}=await setup(t,{initialize:profiles=>{profiles[0].maxTokensPerSession=125}})
  await run('ze','spent')
  const reconnect={...access,connection:access.connections.issue('alice','desktop')}
  await assert.rejects(run('ze','reconnect',reconnect),/budget/)
  const generation=g=>({...reconnect,sessions:new SessionTable([{...access.identity,generation:g}])})
  settings.redirect=true
  await assert.rejects(run('ze','unknown',generation('2')),/held/)
  settings.redirect=false
  await assert.rejects(run('ze','new',generation('3')),/budget/)
  assert.equal(seen.length,2)
})
test('W11 C11 lifetime expires across owner rebuild and cannot reopen on clock rewind',async t=>{
  const {access,run,seen}=await setup(t)
  await run('ze','start')
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+1800000)
  await assert.rejects(run('ze','expired',{...access}),/expired/)
  t.mock.method(Date,'now',()=>now+1000)
  await assert.rejects(run('ze','rewound',{...access}),/expired/)
  assert.equal(seen.length,1)
})

for(const [provider,path] of [
  ['ollama','/v1/chat/completions'],['lmstudio','/v1/chat/completions'],
  ['deepseek','/v1/chat/completions'],['xai','/v1/chat/completions'],
  ['gemini','/v1beta/openai/chat/completions'],['openrouter','/api/v1/chat/completions'],
  ['openai-compatible','/v1/chat/completions']
])test('W11 '+provider+' compatibility profile uses only the pinned loopback account',async t=>{
  const {run,seen,released,settings}=await setup(t,{initialize([root]){
    const route=root.selection
    route.provider=provider
    route.endpoint=new URL(path,route.endpoint).href
  }})
  assert.equal((await run('ze')).provider,provider)
  assert.equal(seen[0].url,path)
  assert.equal(seen[0].headers.authorization,'Bearer synthetic-ze')
  assert.equal(seen[0].body.max_tokens,20)
  assert.equal(seen[0].body.max_completion_tokens,undefined)
  assert.deepEqual(released,['Hello'])
  settings.usage={prompt_cache_hit_tokens:1}
  await assert.rejects(run('ze','cache'),/held/)
  assert.deepEqual(released,['Hello'])
})
for(const [label,change] of [
  ['cloud model',{provider:'ollama',model:'demo:cloud'}],
  ['hosted LM Studio',{provider:'lmstudio',endpoint:'https://example.invalid/v1/chat/completions'}],
  ['path mismatch',{provider:'openrouter'}],
  ['unknown version',{provider:'deepseek',version:'v2'}],
  ['hosted endpoint',{provider:'gemini',endpoint:'https://example.invalid/v1beta/openai/chat/completions'}],
  ['unknown provider',{provider:'not-registered'}]
])test('W11 compatibility preflight denies '+label+' before holds or credential lookup',async t=>{
  const {run,seen,access,db}=await setup(t,{initialize([root]){Object.assign(root.selection,change)}})
  let requests=0
  access.key=()=>{requests++;return null}
  await assert.rejects(run('ze'),/Denied/)
  assert.equal(requests,0)
  assert.equal(seen.length,0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM team_holds').get().n,0)
})

test('W11 loopback provider ignores proxy settings and the global dispatcher',async t=>{
  let proxied=0
  const proxy=createServer((_req,res)=>{proxied++;res.writeHead(502).end()})
  proxy.listen(0,'127.0.0.1')
  await once(proxy,'listening')
  t.after(()=>{proxy.close();proxy.closeAllConnections()})
  const original={...process.env}
  const endpoint='http://127.0.0.1:'+proxy.address().port
  const keys={NODE_USE_ENV_PROXY:'1',NO_PROXY:'',no_proxy:'',HTTP_PROXY:endpoint,http_proxy:endpoint}
  t.after(()=>{for(const key of Object.keys(keys)){
    if(original[key]===undefined)delete process.env[key]
    else process.env[key]=original[key]
  }})
  Object.assign(process.env,keys)
  t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected global fetch')})
  const {run,seen}=await setup(t,{initialize([root]){root.selection.provider='openai-compatible'}})
  await run('ze')
  assert.equal(seen.length,1)
  assert.equal(proxied,0)
})

test('W11 explicit disconnect survives registry loss and invalidates stale writes and dispatch',async t=>{
  const {access,db,run,seen,profiles}=await setup(t)
  const service=()=>authenticatedPreferences(db,'office',{...access,
    canDisconnect:(principal,workspace,bot)=>principal==='alice'&&workspace==='office'&&bot==='peer'})
  const editor=service()
  assert.throws(()=>access.preferences.disconnect('peer',1),/Denied/)
  assert.throws(()=>editor.disconnect('ze',1),/Denied/)
  assert.throws(()=>editor.disconnect('peer',0))
  assert.deepEqual(editor.binding('peer'),{revision:1,configured:true})
  profiles[1].selection.enabled=false
  assert.throws(()=>editor.read('peer'))
  assert.deepEqual(editor.disconnect('peer',1),{revision:2,configured:false})
  assert.deepEqual(service().binding('peer'),{revision:2,configured:false})
  assert.equal(service().read('peer'),undefined)
  await run('ze','stillActive')
  await run('ze','rebuilt',{...access})
  await assert.rejects(run('peer','removed',{...access}),/denied/i)
  assert.deepEqual(seen.map(s=>s.id),['ze','ze'])
  seen.length=0
  profiles[1].selection.enabled=true
  await assert.rejects(run('peer'),/Denied/)
  assert.throws(()=>editor.disconnect('peer',2))
  for(const rev of [0,1])assert.throws(()=>editor.choose('peer',rev,profiles[1].selection),/Stale/)
  assert.equal(editor.choose('peer',2,profiles[1].selection).revision,3)
  await assert.rejects(run('peer'),/Denied/)
  assert.equal(seen.length,0)
  await run('ze')
  assert.deepEqual(seen.map(s=>s.id),['ze'])
})
test('W11 a caller revoked during disconnect authorization cannot change the binding',async t=>{
  const {access,db}=await setup(t)
  const editor=authenticatedPreferences(db,'office',{...access,canDisconnect:()=>{
    access.connections.close(access.connection)
    return true
  }})
  assert.throws(()=>editor.disconnect('peer',1),/Denied/)
  assert.equal(db.prepare('SELECT revision FROM bot_choices WHERE bot=?').get('peer').revision,1)
})

test('W11 ancestor disconnect during leaf key lookup blocks transmission',async t=>{
  const {access,db,seen,run,released}=await setup(t)
  const editor=authenticatedPreferences(db,'office',{...access,canDisconnect:()=>true})
  const key=access.key
  access.key=(...args)=>{
    editor.disconnect('ze',1)
    return key(...args)
  }
  await assert.rejects(run('peer'),/held/)
  assert.deepEqual(seen,[])
  assert.deepEqual(released,[])
  assert.equal(editor.binding('ze').configured,false)
})

for(const saved of [true,false])for(const edge of ['prompt','key','registry','permit','configure','expiry']){
  test('W11 rechecks ancestor authority after '+edge+' with preferences '+saved,async t=>{
    const {access,profiles,seen,released,run}=await setup(t)
    const config={...access,preferences:saved?access.preferences:undefined}
    let lookups=0
    config.prompt=input=>{
      if(edge==='prompt')access.ring.lock('oskey:ze')
      return access.prompt(input)
    }
    config.key=(...args)=>{
      lookups++
      if(edge==='permit')config.permit=()=>false
      if(edge==='configure')config.configure=()=>false
      if(edge==='expiry'){
        const late=Date.now()+21000
        t.mock.method(Date,'now',()=>late)
      }
      if(edge==='key')access.ring.lock('oskey:ze')
      if(edge==='registry')profiles[0].selection.enabled=false
      return access.key(...args)
    }
    await assert.rejects(run('peer','delegated',config),/held/)
    assert.equal(lookups,edge==='prompt'?0:1)
    assert.deepEqual(seen,[])
    assert.deepEqual(released,[])
  })
}

test('W11 owner editor projects only approved labels and commits a one-time account choice',async t=>{
  const {db,access,profiles,seen,released,run}=await setup(t)
  const other={...profiles[1].selection,instanceId:'alternate',account:'other-account',credential:'oskey:peer2'}
  const ring=new Keyring(['app','ze','peer','peer2'].map(id=>({ref:'oskey:'+id,owner:'alice',locked:false})))
  const config={...access,ring,available:()=>[...access.available(),other],
    canDisconnect:(_,w,b)=>w==='office'&&b==='peer',
    configure:(_,b,r)=>b===r.instanceId||b==='peer'&&r.instanceId==='alternate',
    key:(principal,w,b,r)=>r.credential==='oskey:peer2'?'synthetic-other':access.key(principal,w,b,r)}
  const label=a=>a==='other-account'?'Writing':'Research'
  assert.throws(()=>providerEditor(db,'office',config,'ze',label))
  const editor=providerEditor(db,'office',config,'peer',label)
  const view=editor.view()
  assert.deepEqual(view.items.map(i=>[i.account,i.selected]),[['Research',true],['Writing',false]])
  assert.doesNotMatch(JSON.stringify(view),/oskey|other-account|acctpeer|127\.0\.0\.1|credential|endpoint/)
  const choice=view.items[1].id
  assert.deepEqual(editor.select(1,choice),{revision:2,configured:true})
  assert.throws(()=>editor.select(1,choice))
  await run('peer','second',config)
  assert.equal(seen[0].headers['x-api-key'],'synthetic-other')
  assert.deepEqual(released,['Research'])
  ring.lock('oskey:peer2')
  const unavailable=editor.view()
  assert.equal(unavailable.items.length,1)
  assert.equal(unavailable.items[0].selected,false)
  assert.deepEqual(editor.clear(2),{revision:3,configured:false})
  await assert.rejects(run('peer','gone',config))
  assert.equal(seen.length,1)
})

test('W11 editor refuses stale, forged, repriced and revoked selections',async t=>{
  const {db,access,profiles}=await setup(t)
  const config={...access,canDisconnect:()=>true}
  const editor=providerEditor(db,'office',config,'peer',()=>'Research')
  const id=editor.view().items[0].id
  editor.view()
  assert.throws(()=>editor.select(1,id))
  editor.view()
  assert.throws(()=>editor.select(1,'oskey:peer'))
  const valid=editor.view().items[0].id
  profiles[1].selection.microUnitsPerToken++
  assert.throws(()=>editor.select(1,valid))
  const last=editor.view().items[0].id
  access.connections.close(access.connection)
  assert.throws(()=>editor.select(1,last))
  assert.throws(()=>editor.view())
  assert.throws(()=>editor.clear(1))
  assert.equal(db.prepare("SELECT revision FROM bot_choices WHERE bot='peer'").get().revision,1)
})

test('W11 rejects mislabeled accounts, duplicate routes and unsafe UI values',async t=>{
  const {access,db,profiles}=await setup(t)
  const route=profiles[1].selection
  let label='Study'
  const editor=providerEditor(db,'office',{...access,canDisconnect:()=>true},'peer',()=>label)
  const stale=editor.view().items[0].id
  label='Other'
  assert.throws(()=>editor.select(1,stale))
  const valid=editor.view().items[0].id
  profiles.push({selection:{...route,account:'other'}})
  assert.throws(()=>editor.select(1,valid))
  assert.deepEqual(editor.view().items,[])
  profiles.pop()
  for(const changes of [{model:'oskey:peer'},{model:'demo/oskey:peer'},{context:0},{microUnitsPerToken:-1}]){
    profiles[1].selection={...route,...changes}
    assert.deepEqual(editor.view().items,[])
  }
  assert.equal(db.prepare("SELECT revision FROM bot_choices WHERE bot='peer'").get().revision,1)
})

test('W11 ambiguous labels prevent selection but never trap a connected account',async t=>{
  const {access,db,profiles}=await setup(t)
  const config={...access,canDisconnect:()=>true,configure:(_,b,r)=>b==='peer'&&r.provider==='anthropic'}
  const editor=providerEditor(db,'office',config,'peer',()=>'Same')
  const prior=editor.view().items[0].id
  profiles.push({selection:{...profiles[1].selection,account:'other',instanceId:'distinct'}})
  assert.throws(()=>editor.select(1,prior))
  assert.deepEqual(editor.view(),{revision:1,configured:true,items:[]})
  assert.equal(editor.clear(1).configured,false)
})

import {windowsTestCredentials} from '../packages/teams/providers.ts'
import {localAnchor} from '../packages/fencing/anchor.ts'
import {mkdtempSync,readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('W11 Windows synthetic credentials survive reopen and reject rollback, substitution and stale access',
  {skip:process.platform!=='win32'},async t=>{
  const {access,profiles,run,seen,settings,released}=await setup(t)
  const root=mkdtempSync(join(tmpdir(),'ze-w11-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const coordinator=mkdtempSync(join(tmpdir(),'ze-w11-head-'))
  const path=join(coordinator,'head.sqlite')
  let anchor=localAnchor(path)
  t.after(()=>{anchor.close();rmSync(coordinator,{recursive:true,force:true})})
  const open=()=>windowsTestCredentials('office',access,root,anchor)
  const vault=open()
  const [ze,peer]=profiles.map(p=>p.selection)
  vault.provision('ze',ze)
  const file=join(root,readdirSync(root)[0])
  const original=readFileSync(file)
  vault.provision('peer',peer)
  assert.throws(()=>vault.provision('ze',ze))
  anchor.close()
  anchor=localAnchor(path)
  const restored=open()
  const {key}=restored
  const send=id=>run(id,'vault'+id,{...access,key})
  await send('ze')
  await send('peer')
  const bearer=seen[0].headers.authorization.slice(7)
  assert.ok(bearer.startsWith('synthetic-')&&bearer!==seen[1].headers['x-api-key'])
  assert.ok(!original.includes(Buffer.from(bearer.slice(10),'hex')))
  assert.ok(key('alice','office','ze',ze)?.value===bearer)
  assert.equal(key('bob','office','ze',ze),null)
  assert.equal(key('alice','other','ze',ze),null)
  const lookup=()=>key('alice','office','ze',ze)
  for(const [field,value] of [['account','acctpeer'],['endpoint','https://example.org/v1/chat/completions'],['model','other'],['credential','oskey:peer']]){
    const old=ze[field]
    ze[field]=value
    assert.equal(lookup(),null)
    ze[field]=old
  }
  writeFileSync(file,readFileSync(join(root,readdirSync(root).find(f=>join(root,f)!==file))))
  assert.equal(lookup(),null)
  writeFileSync(file,original)
  access.available=()=>[peer]
  assert.throws(()=>restored.revoke('ze',ze))
  access.canDisconnect=(actor,workspace,bot)=>actor==='alice'&&workspace==='office'&&bot==='ze'
  access.available=()=>[ze,peer]
  settings.onReceive=()=>{restored.revoke('ze',ze)}
  await assert.rejects(run('ze','withdrawn',{...access,key}),/Denied/)
  assert.equal(released.length,2)
  assert.equal(restored.revoke('ze',ze),false)
  writeFileSync(file,original)
  anchor.close()
  anchor=localAnchor(path)
  access.available=()=>[ze,peer]
  assert.equal(open().key('alice','office','ze',ze),null)
  assert.throws(()=>open().provision('ze',ze))
  access.ring.lock('oskey:peer')
  assert.equal(key('alice','office','peer',peer),null)
  access.available=()=>[]
  access.canDisconnect=(_actor,_workspace,bot)=>bot==='peer'
  assert.ok(open().revoke('peer',peer))
  access.connections.close(access.connection)
  assert.throws(()=>open())
  assert.equal(seen.length,3)
})

test('W11 revocation after local dispatch withholds publication and settles verified usage',async t=>{
  const {access,settings,released,run,db,seen}=await setup(t)
  let live=true
  settings.onReceive=()=>{live=false}
  const key=()=>({value:'synthetic-lease',current:()=>live})
  await assert.rejects(run('ze','late',{...access,key}),/Denied/)
  assert.deepEqual(released,[])
  assert.equal(db.prepare("SELECT tokens FROM team_holds WHERE status='settled'").get().tokens,8)
  await assert.rejects(run('ze','stale',{...access,key}),/held/)
  assert.equal(seen.length,1)
})

test('W11 lease read failures do not expose private storage details during publication',async t=>{
  const {access,settings,released,run}=await setup(t)
  let dispatched=false
  settings.onReceive=()=>{dispatched=true}
  const key=()=>({value:'synthetic-lease',current:()=>{
    if(dispatched)throw Error('private path')
    return true
  }})
  await assert.rejects(run('ze','lost',{...access,key}),{message:'Denied'})
  assert.deepEqual(released,[])
})

import {openChat} from '../apps/shell/chat.mjs'
import {desktopProviderEditor} from '../packages/teams/providers.ts'

test('W11 existing desktop bots retain distinct authenticated choices across restart without exposing endpoints',async t=>{
  const {db,access}=await setup(t)
  const root=mkdtempSync(join(tmpdir(),'ze-provider-bots-'))
  let chat=openChat(root)
  t.after(()=>{chat.close();rmSync(root,{recursive:true,force:true})})
  const ids=['North','West'].map(name=>chat.run({op:'bot',name,provider:'ollama',model:'small'}).current.botId)
  const keys=ids.map(id=>chat.providerIdentity(id))
  assert.deepEqual(keys,ids.map(id=>'bot-'+id))
  assert.equal(chat.providerIdentity('ze'),'ze')
  assert.throws(()=>chat.providerIdentity(keys[0]))
  assert.throws(()=>chat.providerIdentity('00000000-0000-4000-8000-000000000000'))
  const config={...access,canDisconnect:(p,w,b)=>p==='alice'&&w==='office'&&keys.includes(b),
    configure:(p,b,r)=>p==='alice'&&r.instanceId===['ze','peer'][keys.indexOf(b)]}
  const editor=i=>desktopProviderEditor(db,'office',config,chat,ids[i],()=>i?'West':'North')
  const [a,b]=[editor(0),editor(1)]
  const first=a({op:'view'}),other=b({op:'view'})
  assert.equal(first.items.length,1)
  assert.equal(other.items.length,1)
  assert.doesNotMatch(JSON.stringify([first,other]),/oskey:|127\.0\.0\.1/)
  const choose=choice=>({op:'select',revision:0,choice})
  assert.throws(()=>a({...choose(first.items[0].id),account:'forged'}))
  assert.throws(()=>b(choose(first.items[0].id)))
  assert.equal(a(choose(first.items[0].id)).configured,true)
  assert.equal(b(choose(b({op:'view'}).items[0].id)).configured,true)
  chat.close()
  chat=openChat(root)
  assert.throws(()=>a({op:'view'}))
  assert.deepEqual(ids.map(id=>chat.providerIdentity(id)),keys)
  const again=editor(0)
  assert.equal(again({op:'view'}).items[0].selected,true)
  assert.equal(again({op:'clear',revision:1}).configured,false)
  assert.equal(editor(1)({op:'view'}).items[0].selected,true)
})
