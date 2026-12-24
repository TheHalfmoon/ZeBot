// W31 owner-only. Reuse W11 authenticatedPreferences and adapt providerEditor.
// Zain C02/C11/C12 at dac15f2df131f5e6c1074fd84d999c76ee749e29.
// Registry, privacy classification, bot and request policy are trusted inputs.
import {hash,randomUUID} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'
import {authenticatedPreferences} from '../teams/providers.ts'
import type {Route} from '../teams/index.ts'
import {amount,costByCategory} from '../teams/reserve.ts'
import {hideSecrets,isKeyReference} from '../policy/keyring.ts'

type Capability='text'|'structured'|'tools'|'image'|'stream'
export type ProfileRoute=Route & {local:boolean,capabilities:readonly Capability[]}
type Access=Omit<Parameters<typeof authenticatedPreferences>[2],'available'> & {available:()=>readonly ProfileRoute[]}
type Profile={id:string,revision:number,persona:string,restricted:boolean}
type Demand={input:number,output:number,capabilities:readonly Capability[],restricted:boolean}
type History='none'|'selected'
const slug=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
function deny():never{throw Error('Provider selection unavailable')}
function features(values:readonly Capability[]){
  return Array.isArray(values)&&values.length>0&&values.length<=5&&new Set(values).size===values.length&&
    Array.from(values).every(c=>['text','structured','tools','image','stream'].includes(c))
}
// Restrict previews to the W11 compatibility and W31 probe paths. Do not
// render arbitrary registry URLs, which may embed credentials in the path.
function dialect(r:ProfileRoute,path:string){
  if(r.version!=='v1')return false
  if(r.provider==='anthropic')return path==='/v1/messages'
  if(r.provider==='openrouter')return path==='/api/v1/chat/completions'
  if(r.provider==='gemini')return path==='/v1beta/openai/chat/completions'||
    path==='/v1beta/models/'+r.model+':generateContent'
  if(r.provider==='ollama'&&path==='/api/chat')return true
  if(r.provider==='openai'&&path==='/v1/responses')return true
  return ['openai','ollama','lmstudio','openai-compatible','llama.cpp','deepseek','xai'].includes(r.provider)&&
    path==='/v1/chat/completions'
}
function eligible(r:ProfileRoute,profile:Profile,d:Demand){
  try{
    if(r.enabled!==true||typeof r.local!=='boolean'||((profile.restricted||d.restricted)&&!r.local)||
      !features(r.capabilities)||!d.capabilities.every(c=>r.capabilities.includes(c))||
      !Number.isSafeInteger(r.context)||r.context<d.input+d.output||!isKeyReference(r.credential)||
      ![r.provider,r.instanceId,r.version,r.account].every(s=>typeof s==='string'&&slug.test(s)&&hideSecrets(s)===s)||
      typeof r.model!=='string'||!/^[a-z0-9_][a-z0-9_./:@+-]{0,255}$/i.test(r.model)||
      /oskey:|:\/\/|\.\./i.test(r.model)||hideSecrets(r.model)!==r.model)return false
    const url=new URL(r.endpoint)
    const loopback=['127.0.0.1','[::1]'].includes(url.hostname)
    if(url.href!==r.endpoint||url.username||url.password||url.search||url.hash||
      hideSecrets(r.endpoint)!==r.endpoint||!dialect(r,url.pathname)||
      (url.protocol!=='https:'&&!(loopback&&url.protocol==='http:')))return false
    if(r.local&&(!loopback||!['ollama','lmstudio','llama.cpp'].includes(r.provider)||
      /(?:^|[-.:/@_])cloud(?:$|[-.:/@_])|ollama\.com/i.test(r.model)))return false
    costByCategory(r,d.input,d.output)
    return true
  }catch{return false}
}

export function providerRoutes(db:DatabaseSync,workspace:string,access:Access,profile:()=>Profile){
  const choices=authenticatedPreferences(db,workspace,access)
  const bot=profile().id
  const identity=structuredClone(access.identity)
  const options=new Map<string,{route:ProfileRoute,demand:Demand,profile:Profile,revision:number}>()
  db.exec(`CREATE TABLE IF NOT EXISTS provider_policies(
    workspace TEXT,bot TEXT,revision INTEGER,history TEXT,digest TEXT,PRIMARY KEY(workspace,bot)
  ) STRICT`)
  function live(){
    const actor=access.sessions.resolve(identity,access.connections.lookup(access.connection),
      access.currentEpoch,ref=>access.ring.isUnlocked(ref))
    const current=structuredClone(profile())
    if(!actor.ok||actor.identity.workspace!==workspace||typeof bot!=='string'||!slug.test(bot)||
      current.id!==bot||typeof current.persona!=='string'||typeof current.restricted!=='boolean'||
      !Number.isSafeInteger(current.revision)||current.revision<1)deny()
    return {current,actor:actor.identity,binding:choices.binding(bot),
      session:JSON.stringify([actor.session.principal,actor.session.epoch,actor.session.generation])}
  }
  function visible(d:Demand){
    if(!features(d.capabilities)||typeof d.restricted!=='boolean'||!amount(d.output))deny()
    amount(amount(d.input)+d.output)
    const before=live()
    const {actor,current}=before
    const registry:readonly ProfileRoute[]=structuredClone(access.available())
    if(registry.length>256)deny()
    const routes=registry.filter(r=>eligible(r,current,d)&&
      registry.filter(other=>other.instanceId===r.instanceId&&other.model===r.model).length===1&&
      (actor.bot!==bot||r.account===actor.account)&&access.configure(actor.principal,bot,structuredClone(r))===true&&
      access.ring.lookup(r.credential,actor.principal).ok)
    if(!isDeepStrictEqual(before,live()))deny()
    return {...before,routes}
  }
  function digest(p:Profile,r:ProfileRoute,history:History,principal:string){
    // W11 also binds the complete endpoint, model, credential, context and prices.
    return hash('sha256',JSON.stringify([workspace,principal,bot,p.revision,p.persona,p.restricted,
      r.local,r.capabilities,history]))
  }
  function resolve(d:Demand){
    const snapshot=visible(d)
    const {current,actor,routes,binding}=snapshot
    const saved=choices.read(bot)
    const policy=db.prepare('SELECT * FROM provider_policies WHERE workspace=? AND bot=?').get(workspace,bot)
    const route=routes.find(r=>isDeepStrictEqual(saved?.selection,r))
    if(!route||!policy||!saved||saved.revision!==binding.revision||policy.revision!==saved.revision||
      (policy.history!=='none'&&policy.history!=='selected')||
      policy.digest!==digest(current,route,policy.history,actor.principal)||
      !isDeepStrictEqual(snapshot,visible(d)))deny()
    return {workspace,bot,session:snapshot.session,route,persona:current.persona,revision:saved.revision,history:policy.history}
  }
  return {
    review(requirements:Demand){
      options.clear()
      const demand=structuredClone(requirements)
      const snapshot=visible(demand)
      const {binding,current,routes}=snapshot
      let selected:ReturnType<typeof resolve>|undefined
      try{selected=resolve(demand)}catch{ /* Allow explicit replacement of an unavailable pin. */ }
      const items=routes.map(route=>{
        const id=randomUUID()
        options.set(id,{route,demand,profile:current,revision:binding.revision})
        const {provider,instanceId,model,account,endpoint,context,local,capabilities}=route
        return {id,provider,instanceId,model,account,endpoint,context,local,capabilities:[...capabilities],
          cost:costByCategory(route,demand.input,demand.output),selected:isDeepStrictEqual(selected?.route,route)}
      })
      if(!isDeepStrictEqual(snapshot,visible(demand))){options.clear();deny()}
      return {...binding,history:selected?.history,items}
    },
    choose(revision:number,id:string,history:History){
      const chosen=options.get(id)
      options.clear()
      if(!chosen||chosen.revision!==revision||!['none','selected'].includes(history))deny()
      db.exec('BEGIN IMMEDIATE')
      try{
        const {current,actor,routes}=visible(chosen.demand)
        if(!isDeepStrictEqual(current,chosen.profile)||!routes.some(r=>isDeepStrictEqual(r,chosen.route)))deny()
        const saved=choices.choose(bot,revision,chosen.route)
        db.prepare('INSERT OR REPLACE INTO provider_policies VALUES(?,?,?,?,?)').run(
          workspace,bot,saved.revision,history,digest(current,chosen.route,history,actor.principal))
        const pin=resolve(chosen.demand)
        if(!isDeepStrictEqual(pin.route,chosen.route))deny()
        db.exec('COMMIT')
        return {revision:saved.revision,configured:true}
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
    },
    disconnect(revision:number){options.clear();return choices.disconnect(bot,revision)},
    prepare(requirements:Demand){
      const demand=structuredClone(requirements)
      const pin=resolve(demand)
      let closed=false
      function check(){
        if(closed)deny()
        try{if(!isDeepStrictEqual(pin,resolve(demand)))deny()}
        catch{closed=true;deny()}
      }
      return {...structuredClone(pin),check,release<T>(result:T){
        check()
        closed=true
        return structuredClone(result)
      }}
    }
  }
}
