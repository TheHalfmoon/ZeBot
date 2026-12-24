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

  const root=mkdtempSync(join(tmpdir(),'ze-provider-dispatch-'))
  const chat=openChat(root)
  t.after(()=>{chat.close();rmSync(root,{recursive:true,force:true})})
  const id=chat.run({op:'bot',name:'Research',provider:'ollama',model:'small'}).current.botId
  const keys=new Map([['ze','ze'],[chat.providerIdentity(id),'peer']])
  const routes=profiles.map(p=>p.selection)
  const bots=profiles.map(({selection,...p},i)=>({...p,id:i?id:'ze',delegates:i?[]:[id]}))
  const access={connections,connection,sessions,identity,ring,currentEpoch:()=>'1',
    available:()=>routes,permit:()=>true,
    configure:(p,b,r)=>p==='alice'&&keys.get(b)===r.instanceId,
    canDisconnect:(p,w,b)=>p==='alice'&&w==='office'&&keys.has(b),
    key:(p,w,b,r)=>p==='alice'&&w==='office'&&r.credential==='oskey:'+keys.get(b)?'synthetic-'+keys.get(b):null,
    prompt:()=>({text:'Synthetic prompt',reservedInput:100}),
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
  const run=(path,request)=>team.run({path,request,dataClass:'synthetic',intent:'preview',
    evidence:[],tokens:120,expires:Date.now()+20000})
  return {id,seen,released,settings,run,edit:editors[1],chat,db}
}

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
