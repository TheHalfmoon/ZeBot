// Owner-only bridge. Profiles, endpoint registry and credential bindings are trusted
// control-plane inputs. Never deserialize an Access object from a client.
import {isDeepStrictEqual} from 'node:util'
import type {DatabaseSync} from 'node:sqlite'
import type {SessionTable, ConnectionRegistry, IdentityRequest, VerifiedConnection} from '../policy/session.ts'
import {hideSecrets,type Keyring} from '../policy/keyring.ts'
import {createTeam,type Bot,type Request,type Route,type Dispatch} from './index.ts'
import {amount,costByCategory} from './reserve.ts'
import {preferences} from './preferences.ts'
import {isId} from '../policy/session.ts'

type Access = {
  sessions: SessionTable, connections: ConnectionRegistry, connection: VerifiedConnection,
  identity: IdentityRequest, currentEpoch:(workspace:string)=>string|undefined, ring: Keyring,
  available:()=>readonly Route[],
  configure:(principal:string,bot:string,route:Route)=>boolean,
  preferences?:Pick<ReturnType<typeof import('./preferences.ts').preferences>,'read'>,
  permit:(principal:string,q:Request,chain:Bot[])=>boolean,
  // Vault must match the complete pinned endpoint, model, account and credential.
  key:(principal:string,workspace:string,bot:string,route:Route)=>string|null,
  prompt:(input:Dispatch)=>{text:string,reservedInput:number},
  release:(request:Request,text:string)=>string
}

async function readReply(response: Response) {
  if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0]!=='application/json') {
    await response.body?.cancel()
    throw Error('Provider unavailable')
  }
  const reader=response.body.getReader()
  const chunks:Uint8Array[]=[]
  let size=0
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if (done) break
      size+=value.byteLength
      if (size>1048576) throw Error('Oversized response')
      chunks.push(value)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } finally { await reader.cancel() }
}

function bind(workspace:string,access:Access){
  const {sessions,connections,connection,ring,currentEpoch}=access
  const identity=structuredClone(access.identity)
  return ()=>{
    const result=sessions.resolve(identity,connections.lookup(connection),currentEpoch,ref=>ring.isUnlocked(ref))
    if (!result.ok || result.identity.workspace!==workspace || !isId(result.session.generation) ||
        !ring.lookup(result.session.applicationKeyRef,result.identity.principal).ok) return
    const {principal,epoch,generation}=result.session
    return {...result.identity,scope:JSON.stringify([principal,epoch,generation])}
  }
}

export function authenticatedPreferences(db:DatabaseSync,workspace:string,access:Access){
  const caller=bind(workspace,access)
  const {configure,ring,available}=access
  const store=preferences(db,workspace,{available,allowed:(_,bot,route)=>{
    const actor=caller()
    return !!actor && (actor.bot!==bot || actor.account===route.account) &&
      configure(actor.principal,bot,structuredClone(route))===true &&
      !!caller() && ring.lookup(route.credential,actor.principal).ok
  }})
  return {
    read(bot:string){
      if(!caller())throw Error('Denied')
      return store.read(bot)
    },
    choose(bot:string,revision:number,route:Route){
      if(!caller())throw Error('Denied')
      return store.choose(bot,revision,structuredClone(route))
    }
  }
}

export function authenticatedTeam(db:DatabaseSync,workspace:string,profiles:Bot[],access:Access) {
  const caller=bind(workspace,access)
  const initial=caller()
  const choices=access.preferences && authenticatedPreferences(db,workspace,access)
  const revisions=new Map<string,number>()
  if(choices && initial) profiles=profiles.map(bot=>{
    const saved=choices.read(bot.id)
    if(!saved)throw Error('Missing provider selection')
    revisions.set(bot.id,saved.revision)
    return {...bot,selection:saved.selection}
  })
  const current=(bot:Bot)=>{
    if(!choices)return true
    const saved=choices.read(bot.id)
    return !!saved && saved.revision===revisions.get(bot.id) && isDeepStrictEqual(saved.selection,bot.selection)
  }
  const pending=new Map<string,string>()
  const team=createTeam(db,workspace,profiles,{
    available:access.available,
    authorize(q,chain){
      const actor=caller(), root=chain[0]!
      return !!actor && actor.scope===initial?.scope && actor.bot===root.id && actor.botRevision===String(root.revision) &&
        actor.account===root.selection.account &&
        chain.every(b=>access.ring.lookup(b.selection.credential,actor.principal).ok && current(b) &&
          access.configure(actor.principal,b.id,structuredClone(b.selection))===true) &&
        access.permit(actor.principal,q,chain)===true
    },
    async dispatch(input,signal){
      const route=input.route
      const anthropic=route.provider==='anthropic'
      if ((!anthropic && route.provider!=='openai') || route.version!=='v1' ||
          new URL(route.endpoint).pathname!==(anthropic?'/v1/messages':'/v1/chat/completions'))
        throw Error('Unsupported route')
      const {text,reservedInput}=access.prompt(structuredClone(input))
      const cap=input.tokens-amount(reservedInput)
      if (!reservedInput || cap<=0 || typeof text!=='string' || !text.trim()) throw Error('Invalid prompt')
      const system=[input.persona,input.instructions,input.language].join('\n')
      const user={role:'user',content:text}
      const actor=caller()
      if (!actor || !access.ring.lookup(route.credential,actor.principal).ok) throw Error('Denied')
      const key=access.key(actor.principal,workspace,input.bot,structuredClone(route))
      if (!key || !/^[!-~]+$/.test(key) || !caller() ||
          !access.ring.lookup(route.credential,actor.principal).ok ||
          !access.available().some(r=>isDeepStrictEqual(r,route)) ||
          (choices && revisions.get(input.bot)!==choices.read(input.bot)?.revision)) throw Error('Denied')
      const headers:Record<string,string>={'content-type':'application/json'}
      if (anthropic) {
        headers['x-api-key']=key
        headers['anthropic-version']='2023-06-01'
      } else headers.authorization='Bearer '+key
      const body=anthropic?{model:route.model,system,messages:[user],max_tokens:cap}:
        {model:route.model,messages:[{role:'system',content:system},user],max_completion_tokens:cap}
      const reply=await readReply(await fetch(route.endpoint,{
        method:'POST',body:JSON.stringify(body),signal,redirect:'error',headers
      }))
      const usage=reply.usage
      const sent=amount(anthropic?usage.input_tokens:usage.prompt_tokens)
      const received=amount(anthropic?usage.output_tokens:usage.completion_tokens)
      const tokens=amount(sent+received)
      const result=anthropic?reply.content:reply.choices
      if (reply.model!==route.model || !Array.isArray(result) || result.length!==1 ||
          !sent || !received || sent>reservedInput || received>cap ||
          (anthropic?result[0].type!=='text' || reply.stop_reason!=='end_turn' ||
            (usage.cache_creation_input_tokens??0)!==0 || (usage.cache_read_input_tokens??0)!==0:
            result[0].finish_reason!=='stop' || usage.total_tokens!==tokens ||
            result[0].message?.tool_calls!=null || result[0].message?.function_call!=null ||
            (usage.prompt_tokens_details?.cached_tokens??0)!==0))
        throw Error('Unverified result')
      const answer=anthropic?result[0].text:result[0].message.content
      if (typeof answer!=='string' || !answer.trim() || answer.includes(key)) throw Error('Unsafe result')
      pending.set(input.request,hideSecrets(answer))
      return {tokens,cost:costByCategory(route,sent,received),artifacts:['response']}
    },
    publish(q,h){return h==='response' && pending.has(q.request)}
  },initial?.scope)
  const active=new Set<string>()
  return {stop:team.stop,singleAssistant:team.singleAssistant,async run(input:Request){
    const q=structuredClone(input)
    if (active.has(q.request)) throw Error('Busy')
    active.add(q.request)
    try {
      const result=await team.run(q)
      const answer=pending.get(q.request)
      if (!answer || !caller() || !result.artifacts.includes('response') ||
          (choices && q.path.some(id=>choices.read(id)?.revision!==revisions.get(id)))) throw Error('Denied')
      return {...result,artifacts:[access.release(q,answer)]}
    } finally {
      pending.delete(q.request)
      active.delete(q.request)
    }
  }}
}
