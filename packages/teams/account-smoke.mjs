// Isolated --chat-smoke fixture only. Adapt W11.desktop-provider's W04
// connection and two local HTTP receivers. No production provisioning.
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {realpathSync} from 'node:fs'
import {createServer} from 'node:http'
import {basename,dirname,resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'
import {ConnectionRegistry,SessionTable} from '../policy/session.ts'
import {Keyring} from '../policy/keyring.ts'

const prompt='Synthetic connection check'
const path='/v1/chat/completions'
const workspace='office',principal='alice'

function receiver(expected){
  return createServer(async(req,res)=>{
    const deny=()=>res.writeHead(403).end()
    if(req.method!=='POST'||req.url!==path||req.headers['content-type']!=='application/json')return deny()
    try{
      const chunks=[]
      let size=0
      for await(const chunk of req){
        size+=chunk.length
        if(size>4096)return deny()
        chunks.push(chunk)
      }
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
      const secret=expected.get(body.model)
      if(!secret||req.headers.authorization!=='Bearer '+secret||
        !isDeepStrictEqual(body,{model:body.model,max_completion_tokens:20,messages:[
          {role:'system',content:'Fixture\nCheck connection\nen'},{role:'user',content:prompt}
        ]}))return deny()
      res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({model:body.model,
        choices:[{finish_reason:'stop',message:{role:'assistant',content:'Verified'}}],
        usage:{prompt_tokens:6,completion_tokens:2,total_tokens:8}}))
    }catch{deny()}
  })
}

export async function provision(root,store){
  if(resolve(root)!==root||realpathSync.native(root)!==root||basename(root)!=='profile'||
     !/^ze-chat-[a-f0-9]{32}$/.test(basename(dirname(root))))throw Error('Isolated chat fixture required')
  const state=store.run()
  const existing=state.bots.filter(bot=>bot.name==='Research')
  if(existing.length>1)throw Error('Ambiguous fixture')
  let id=existing[0]?.id
  if(!id){
    id=store.run({op:'bot',name:'Research',provider:'ollama',model:'small'}).current.botId
    store.run({op:'select',id:state.current.id})
  }
  const profiles=['ze',id].map((bot,i)=>({id:bot,name:i?'Research':'Ze',role:i?'researcher':'main',
    persona:'Fixture',instructions:'Check connection',language:'en',voice:'default',tools:[],
    permissions:[],connections:[],revision:1,delegates:i?[]:[id],maxTokensPerSession:500,maxCost:500,fallback:'off'}))
  const connections=new ConnectionRegistry(Date.now)
  const connection=connections.issue(principal,'desktop')
  const identity={handle:'session',principal,channel:'desktop',workspace,bot:'ze',botRevision:'1',
    account:'north',subject:'local',epoch:'1',generation:'1',osAccount:'alice',applicationKeyRef:'oskey:app',
    profileUnlocked:true,displayName:'Alice'}
  const db=new DatabaseSync(':memory:')
  const servers=[],bindings=new Map(),secrets=new Map()
  function close(){
    connections.close(connection)
    for(const server of servers.splice(0)){server.close();server.closeAllConnections()}
    secrets.clear()
    if(db.isOpen)db.close()
  }
  try{
    for(const profile of profiles){
      const bot=store.providerIdentity(profile.id)
      const expected=new Map()
      const server=receiver(expected)
      servers.push(server)
      server.listen(0,'127.0.0.1')
      await once(server,'listening')
      const endpoint='http://127.0.0.1:'+server.address().port+path
      for(const account of bot==='ze'?['north']:['east','west']){
        const credential='oskey:'+(bot==='ze'?'ze':account)
        const model='fixture-'+account
        const key='synthetic-'+randomUUID()
        expected.set(model,key)
        secrets.set(credential,key)
        bindings.set(credential,{bot,route:{instanceId:account,provider:'openai',account,model,credential,
          endpoint,version:'v1',context:200,microUnitsPerToken:1,enabled:true}})
      }
    }
    function configure(p,bot,route){
      const binding=bindings.get(route.credential)
      return p===principal&&binding?.bot===bot&&isDeepStrictEqual(binding?.route,route)&&
        secrets.has(route.credential)&&!!connections.lookup(connection)
    }
    const access={connections,connection,identity,sessions:new SessionTable([identity]),
      ring:new Keyring(['oskey:app',...secrets.keys()].map(ref=>({ref,owner:principal,locked:false}))),
      currentEpoch:()=> '1',available:()=>structuredClone([...bindings.values()].map(b=>b.route)),
      configure,canDisconnect:(p,w,b)=>p===principal&&w===workspace&&[...bindings.values()].some(row=>row.bot===b),
      permit:(p,q)=>p===principal&&q.intent==='check'&&q.tokens===30&&q.evidence.length===0,
      key:(p,w,b,r)=>w===workspace&&configure(p,b,r)?secrets.get(r.credential):null,
      prompt:()=>({text:prompt,reservedInput:10}),
      release:(_,text)=>{if(text!=='Verified')throw Error('Unexpected fixture reply');return text}}
    const label=account=>new Map([['north','North'],['east','East'],['west','West']]).get(account)
    return {db,workspace,access,store,profiles,label,close}
  }catch(error){close();throw error}
}
