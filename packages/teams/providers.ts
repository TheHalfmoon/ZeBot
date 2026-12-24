// Owner-only bridge. Profiles, endpoint registry and credential bindings are trusted
// control-plane inputs. Never deserialize an Access object from a client.
import {teamQueue} from './queue.ts'
import {readInvoice} from '../report/reader.ts'
import {dpapi} from '../memory/windows.ts'
import {join,relative} from 'node:path'
import {realpathSync,lstatSync,writeFileSync,unlinkSync} from 'node:fs'
import type {Anchor} from '../fencing/anchor.ts'
import {hash,randomBytes,randomUUID} from 'node:crypto'
import {request as httpRequest,type IncomingMessage} from 'node:http'
import {request as httpsRequest} from 'node:https'
import {isDeepStrictEqual} from 'node:util'
import type {DatabaseSync} from 'node:sqlite'
import type {SessionTable, ConnectionRegistry, IdentityRequest, VerifiedConnection} from '../policy/session.ts'
import {hideSecrets,type Keyring} from '../policy/keyring.ts'
import {createTeam,type Bot,type Request,type Route,type Dispatch,type IntentRoute,type Assignment} from './index.ts'
import {amount,costByCategory} from './reserve.ts'
import {preferences} from './preferences.ts'
import {isId} from '../policy/session.ts'

type Access = {
  intentRoutes?:readonly IntentRoute[],
  sessions: SessionTable, connections: ConnectionRegistry, connection: VerifiedConnection,
  identity: IdentityRequest, currentEpoch:(workspace:string)=>string|undefined, ring: Keyring,
  available:()=>readonly Route[],
  // Explicit owner authorization even if the model or key has disappeared.
  canDisconnect?:(principal:string,workspace:string,bot:string)=>boolean,
  configure:(principal:string,bot:string,route:Route)=>boolean,
  preferences?:Pick<ReturnType<typeof import('./preferences.ts').preferences>,'read'>,
  permit:(principal:string,q:Request,chain:Bot[])=>boolean,
  // Vault must match the complete pinned endpoint, model, account and credential.
  key:(principal:string,workspace:string,bot:string,route:Route)=>string|{value:string,current:()=>boolean}|null,
  prompt:(input:Dispatch)=>{text:string,reservedInput:number},
  release:(request:Request,text:string)=>string
}

// Explicit compatibility routes for trusted local contract receivers only.
// No endpoint guessing, redirects, automatic retries or fallback accounts.
const compatible=new Map([
  ['lmstudio','/v1/chat/completions'],
  ['ollama','/v1/chat/completions'],
  ['deepseek','/v1/chat/completions'],
  ['xai','/v1/chat/completions'],
  ['openrouter','/api/v1/chat/completions'],
  ['gemini','/v1beta/openai/chat/completions'],
  ['openai-compatible','/v1/chat/completions']
])

function supported(route:Route){
  // Reuse local.mjs safeName for owner-pinned local compatibility servers.
  if((route.provider==='ollama'||route.provider==='lmstudio')&&
     (route.model.length>256||!/^[a-z0-9_][a-z0-9_./:@+-]*$/i.test(route.model)||
      /(?:^|[-.:/@_])cloud(?:$|[-.:/@_])|ollama\.com|\.\./i.test(route.model)))return false
  if(route.version!=='v1')return false
  const url=new URL(route.endpoint)
  if(route.provider==='anthropic')return url.pathname==='/v1/messages'
  if(route.provider==='openai')return url.pathname==='/v1/chat/completions'
  return ['127.0.0.1','[::1]'].includes(url.hostname)&&compatible.get(route.provider)===url.pathname
}

// Reuse local.mjs direct single-use transport for every loopback endpoint.
// No global fetch dispatcher, proxy agent, credential forwarding or redirects.
async function post(endpoint:string,headers:Record<string,string>,body:string,signal:AbortSignal){
  const url=new URL(endpoint)
  if(!['127.0.0.1','[::1]'].includes(url.hostname))
    return readReply(await fetch(url,{method:'POST',body,signal,redirect:'error',headers}))
  const send=url.protocol==='https:'?httpsRequest:httpRequest
  signal.throwIfAborted()
  const response=await new Promise<IncomingMessage>((resolve,reject)=>{
    const req=send(url,{method:'POST',headers,agent:false,signal},resolve)
    req.on('error',reject)
    req.end(body)
  })
  try{
    if(response.statusCode!==200||response.headers['content-type']?.split(';')[0]!=='application/json')
      throw Error('Provider unavailable')
    const chunks:Buffer[]=[]
    let size=0
    for await(const chunk of response){
      signal.throwIfAborted()
      size+=chunk.length
      if(size>1048576)throw Error('Oversized response')
      chunks.push(chunk)
    }
    if(!response.complete)throw Error('Incomplete response')
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
  }finally{response.destroy()}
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

function bind(workspace:string,access:Omit<Access,'key'>){
  const {sessions,connections,connection,ring,currentEpoch}=access
  const identity=structuredClone(access.identity)
  return ()=>{
    const result=sessions.resolve(identity,connections.lookup(connection),currentEpoch,ref=>ring.isUnlocked(ref))
    if (!result.ok || result.identity.workspace!==workspace || !isId(result.session.generation) ||
        !ring.lookup(result.session.applicationKeyRef,result.identity.principal).ok) return
    const {principal,epoch,generation}=result.session
    return {...result.identity,channel:result.session.channel,scope:JSON.stringify([principal,epoch,generation])}
  }
}

export function authenticatedPreferences(db:DatabaseSync,workspace:string,access:Access){
  const caller=bind(workspace,access)
  const {configure,ring,available,canDisconnect}=access
  function manage(bot:string){
    const actor=caller()
    if(!actor||typeof bot!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(bot)||
       canDisconnect?.(actor.principal,workspace,bot)!==true||caller()?.scope!==actor.scope)throw Error('Denied')
  }
  const store=preferences(db,workspace,{available,allowed:(_,bot,route)=>{
    const actor=caller()
    return !!actor && (actor.bot!==bot || actor.account===route.account) &&
      configure(actor.principal,bot,structuredClone(route))===true &&
      !!caller() && ring.lookup(route.credential,actor.principal).ok
  }})
  return {
    binding(bot:string){
      manage(bot)
      return store.binding(bot)
    },
    disconnect(bot:string,revision:number){
      manage(bot)
      return store.disconnect(bot,revision)
    },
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
  if(choices && initial){
    const missing=new Set<string>()
    profiles=profiles.flatMap(bot=>{
      const saved=choices.read(bot.id)
      if(!saved){
        if(bot.role==='main')throw Error('Missing provider selection')
        missing.add(bot.id)
        return []
      }
      revisions.set(bot.id,saved.revision)
      return [{...bot,selection:saved.selection}]
    }).map(bot=>({...bot,delegates:bot.delegates.filter(id=>!missing.has(id))}))
  }
  const pinned=new Map(profiles.map(b=>[b.id,structuredClone(b.selection)]))
  const active=new Map<string,readonly string[]>()
  function bound(path:readonly string[]|undefined){
    if(!path?.length||!initial)return false
    if(choices&&path.some(id=>choices.read(id)?.revision!==revisions.get(id)))return false
    // A later policy or vault callback can revoke an earlier participant.
    // Inspect the whole path again, including sessions without saved choices.
    const available=access.available()
    if(caller()?.scope!==initial.scope)return false
    const lookup=choices&&db.prepare("SELECT revision FROM bot_choices WHERE workspace=? AND bot=? AND digest<>''")
    return path.every(id=>{
      const route=pinned.get(id)
      if(!route||!access.ring.lookup(route.credential,initial.principal).ok)return false
      const matches=available.filter(r=>r.instanceId===route.instanceId&&r.model===route.model)
      return matches.length===1&&isDeepStrictEqual(matches[0],route)&&
        (!lookup||revisions.has(id)&&lookup.get(workspace,id)?.revision===revisions.get(id))
    })
  }
  const current=(bot:Bot)=>{
    if(!choices)return true
    const saved=choices.read(bot.id)
    return !!saved && saved.revision===revisions.get(bot.id) && isDeepStrictEqual(saved.selection,bot.selection)
  }
  const leases=new Map<string,()=>boolean>()
  function credentialCurrent(request:string){
    const check=leases.get(request)
    try{return !check||check()===true}catch{return false}
  }
  const pending=new Map<string,string>()
  const team=createTeam(db,workspace,profiles,{
    intentRoutes:access.intentRoutes,
    available:access.available,
    authorize(q,chain){
      const actor=caller(), root=chain[0]!
      return !!actor && actor.scope===initial?.scope && actor.bot===root.id && actor.botRevision===String(root.revision) &&
        actor.account===root.selection.account &&
        chain.every(b=>supported(b.selection) && access.ring.lookup(b.selection.credential,actor.principal).ok && current(b) &&
          access.configure(actor.principal,b.id,structuredClone(b.selection))===true) &&
        access.permit(actor.principal,q,chain)===true
    },
    async dispatch(input,signal,recheck){
      const route=input.route
      const anthropic=route.provider==='anthropic'
      if(!supported(route))throw Error('Unsupported route')
      const path=compatible.get(route.provider)
      const {text,reservedInput}=access.prompt(structuredClone(input))
      const cap=input.tokens-amount(reservedInput)
      if (!reservedInput || cap<=0 || typeof text!=='string' || !text.trim()) throw Error('Invalid prompt')
      const system=[input.persona,input.instructions,input.language].join('\n')
      const user={role:'user',content:text}
      const actor=caller()
      const check=()=>bound(active.get(input.request))
      recheck(check)
      if (!actor || !access.ring.lookup(route.credential,actor.principal).ok) throw Error('Denied')
      const credential=access.key(actor.principal,workspace,input.bot,structuredClone(route))
      const key=typeof credential==='string'?credential:credential?.value
      if(credential&&typeof credential!=='string'){
        if(typeof credential.current!=='function')throw Error('Denied')
        leases.set(input.request,credential.current)
      }
      if (typeof key!=='string'|| !key || !/^[!-~]+$/.test(key))throw Error('Denied')
      recheck(()=>check()&&credentialCurrent(input.request))
      const headers:Record<string,string>={'content-type':'application/json'}
      if (anthropic) {
        headers['x-api-key']=key
        headers['anthropic-version']='2023-06-01'
      } else headers.authorization='Bearer '+key
      const body=anthropic?{model:route.model,system,messages:[user],max_tokens:cap}:
        {model:route.model,messages:[{role:'system',content:system},user],...(path?{max_tokens:cap}:{max_completion_tokens:cap})}
      const reply=await post(route.endpoint,headers,JSON.stringify(body),signal)
      const usage=reply.usage
      const sent=amount(anthropic?usage.input_tokens:usage.prompt_tokens)
      const received=amount(anthropic?usage.output_tokens:usage.completion_tokens)
      const tokens=amount(sent+received)
      const result=anthropic?reply.content:reply.choices
      if (reply.error!=null || reply.model!==route.model || !Array.isArray(result) || result.length!==1 ||
          !sent || !received || sent>reservedInput || received>cap ||
          (anthropic?result[0].type!=='text' || reply.stop_reason!=='end_turn' ||
            (usage.cache_creation_input_tokens??0)!==0 || (usage.cache_read_input_tokens??0)!==0:
            result[0].finish_reason!=='stop' || usage.total_tokens!==tokens ||
            result[0].message?.role!=='assistant' || result[0].message?.refusal!=null ||
            (usage.prompt_tokens_details?.cache_write_tokens??0)!==0 ||
            result[0].message?.tool_calls!=null || result[0].message?.function_call!=null ||
            (usage.prompt_tokens_details?.cached_tokens??0)!==0 || (usage.prompt_cache_hit_tokens??0)!==0))
        throw Error('Unverified result')
      const answer=anthropic?result[0].text:result[0].message.content
      if (typeof answer!=='string' || !answer.trim() || answer.includes(key)) throw Error('Unsafe result')
      pending.set(input.request,hideSecrets(answer))
      return {tokens,cost:costByCategory(route,sent,received),artifacts:['response']}
    },
    publish(q,h){return h==='response' && pending.has(q.request)}
  },initial?.scope)
  return {stop:team.stop,singleAssistant:team.singleAssistant,async run(input:Assignment){
    const q=team.route(input)
    if (active.has(q.request)) throw Error('Busy')
    active.set(q.request,q.path)
    try {
      const result=await team.run(q)
      const answer=pending.get(q.request)
      if (!answer || !caller() || !result.artifacts.includes('response') ||
          !bound(q.path) || !credentialCurrent(q.request) || Date.now()>=q.expires) throw Error('Denied')
      return {...result,artifacts:[access.release(q,answer)]}
    } finally {
      leases.delete(q.request)
      pending.delete(q.request)
      active.delete(q.request)
    }
  }}
}

// Owner-held editor for a single approved bot. Only view()/select()/clear()
// results cross a UI boundary. Never serialize the closure or its pinned routes.
export function providerEditor(db:DatabaseSync,workspace:string,access:Access,bot:string,
  accountLabel:(account:string)=>string|undefined){
  const caller=bind(workspace,access)
  const initial=caller()
  const choices=authenticatedPreferences(db,workspace,access)
  const options=new Map<string,{route:Route,account:string}>()
  let revision=-1
  function authorize(){
    if(!initial||caller()?.scope!==initial.scope)throw Error('Denied')
    const current=choices.binding(bot)
    if(caller()?.scope!==initial.scope)throw Error('Denied')
    return current
  }
  authorize()
  function allowed(route:Route,routes:readonly Route[]){
    if(!initial||route.enabled!==true||typeof route.model!=='string'||/oskey:|:\/\//i.test(route.model)||
      !Number.isSafeInteger(route.context)||route.context<=0||
      !Number.isSafeInteger(route.microUnitsPerToken)||route.microUnitsPerToken<0||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(route.instanceId)||!supported(route)||
      routes.filter(r=>r.instanceId===route.instanceId&&r.model===route.model).length!==1||
      initial.bot===bot&&route.account!==initial.account||
      access.configure(initial.principal,bot,structuredClone(route))!==true||
      !access.ring.lookup(route.credential,initial.principal).ok)return false
    const url=new URL(route.endpoint)
    return ['127.0.0.1','[::1]'].includes(url.hostname)&&!url.username&&!url.password&&
      !url.search&&!url.hash&&['http:','https:'].includes(url.protocol)&&url.href===route.endpoint
  }
  function visible(){
    const routes=structuredClone(access.available())
    if(routes.length>256)return []
    const labels=new Map<string,{route:Route,account:string}|null>()
    for(const route of routes){
      if(!allowed(route,routes))continue
      const account=accountLabel(route.account)
      if(typeof account!=='string'||!account.trim()||!/^[\p{L}\p{N} _-]{1,48}$/u.test(account)||
        !/^[a-z0-9_][a-z0-9_./:@+-]{0,255}$/i.test(route.model)||
        hideSecrets(account)!==account||hideSecrets(route.model)!==route.model)continue
      const label=JSON.stringify([route.provider,route.model,account.normalize('NFC').trim()])
      labels.set(label,labels.has(label)?null:{route,account})
    }
    return [...labels.values()].filter(item=>item!==null)
  }
  function consume(expected:number){
    const current=authorize()
    if(revision<0||expected!==revision||current.revision!==revision)throw Error('Stale selection')
    revision=-1
    options.clear()
  }
  return {
    view(){
      revision=-1
      options.clear()
      const current=authorize()
      let selected:Route|undefined
      try{selected=choices.read(bot)?.selection}catch{ /* Allow disconnect of a lost account. */ }
      const items=[]
      for(const {route,account} of visible()){
        const id=randomUUID()
        options.set(id,{route,account})
        items.push({id,provider:route.provider,model:route.model,account,context:route.context,
          ceiling:route.microUnitsPerToken,selected:isDeepStrictEqual(selected,route)})
      }
      if(!isDeepStrictEqual(current,authorize()))throw Error('Stale selection')
      revision=current.revision
      return {...current,items}
    },
    select(expected:number,id:string){
      const option=options.get(id)
      consume(expected)
      if(!option||!visible().some(item=>isDeepStrictEqual(item,option)))throw Error('Denied')
      const saved=choices.choose(bot,expected,option.route)
      return {revision:saved.revision,configured:true}
    },
    clear(expected:number){
      consume(expected)
      return choices.disconnect(bot,expected)
    }
  }
}

// Trusted owner only. No credential input, IPC, hosted endpoint or recovery
// by reprovisioning a missing envelope. The coordinator retains the anchor.
export function windowsTestCredentials(workspace:string,access:Omit<Access,'key'>,root:string,anchor:Anchor){
  const caller=bind(workspace,access)
  const initial=caller()
  const deny=():never=>{throw Error('Credential unavailable')}
  function directory(){
    if(process.platform!=='win32'||!/^[a-z]:[\\/]/i.test(root)||root.slice(2).includes(':')||
       relative(root,realpathSync.native(root))!==''||!lstatSync(root).isDirectory())deny()
  }
  directory()
  if(!initial)throw Error('Denied')
  const {scope,principal}=initial
  function address(bot:string,route:Route){
    const id=JSON.stringify(['ZeBot.test.provider.v1',workspace,principal,bot,route.instanceId,
      route.provider,route.version,route.endpoint,route.account,route.model,route.credential])
    const name=hash('sha256',id)
    return {name,file:join(root,name+'.dpapi'),binding:Buffer.from(name,'hex')}
  }
  function slot(bot:string,route:Route){
    const url=new URL(route.endpoint)
    const matches=access.available().filter(r=>r.instanceId===route.instanceId&&r.model===route.model)
    if(!/^[a-z][a-z0-9_-]{0,63}$/i.test(bot)||!route.enabled||!supported(route)||
       !['127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password||url.search||url.hash||
       !['http:','https:'].includes(url.protocol)||url.href!==route.endpoint||
       matches.length!==1||!isDeepStrictEqual(matches[0],route)||
       initial?.bot===bot&&route.account!==initial.account||
       caller()?.scope!==scope||access.configure(principal,bot,structuredClone(route))!==true||
       !access.ring.lookup(route.credential,principal).ok||caller()?.scope!==scope)deny()
    directory()
    return address(bot,route)
  }
  const revoked='0'.repeat(64)
  return {
    provision(bot:string,selection:Route){
      const route=structuredClone(selection)
      const {name,file,binding}=slot(bot,route)
      if(anchor.current(name)!==undefined)deny()
      const bytes=randomBytes(32)
      try{
        const envelope=dpapi(true,binding,bytes)
        slot(bot,route)
        writeFileSync(file,envelope,{flag:'wx',flush:true})
        if(!readInvoice(file).equals(envelope)||!anchor.replace(name,null,hash('sha256',envelope)))deny()
      }finally{bytes.fill(0)}
    },
    revoke(bot:string,selection:Route){
      const {name,file}=address(bot,structuredClone(selection))
      if(caller()?.scope!==scope||access.canDisconnect?.(principal,workspace,bot)!==true||
         caller()?.scope!==scope)deny()
      directory()
      const previous=anchor.current(name)
      if(previous===revoked||!anchor.replace(name,previous??null,revoked))return false
      try{unlinkSync(file)}catch{ /* Tombstone remains authoritative even if cleanup fails. */ }
      return true
    },
    key(actor:string,space:string,bot:string,selection:Route){
      if(actor!==principal||space!==workspace)return null
      try{
        const route=structuredClone(selection)
        const {name,file,binding}=slot(bot,route)
        const envelope=readInvoice(file)
        const digest=hash('sha256',envelope)
        if(anchor.current(name)!==digest)return null
        const bytes=dpapi(false,binding,envelope)
        try{
          slot(bot,route)
          // The release check retains only the file identity and committed head.
          const current=()=>anchor.current(name)===digest&&hash('sha256',readInvoice(file))===digest
          return current()?{value:'synthetic-'+bytes.toString('hex'),current}:null
        }finally{bytes.fill(0)}
      }catch{return null}
    }
  }
}

// The trusted desktop owner supplies the store, session and approved route
// registry. No UI-provided account, key, endpoint or identity is accepted.
export function desktopProviderEditor(db:DatabaseSync,workspace:string,access:Access,
  store:{providerIdentity:(id:string)=>string},id:string,label:(account:string)=>string|undefined){
  const bot=store.providerIdentity(id)
  const editor=providerEditor(db,workspace,access,bot,label)
  return (request:unknown)=>{
    if(store.providerIdentity(id)!==bot||!request||typeof request!=='object'||Array.isArray(request))
      throw Error('Denied')
    if(Object.getPrototypeOf(request)!==Object.prototype||
       Object.keys(request).some(k=>!['op','revision','choice'].includes(k)))throw Error('Denied')
    const fields=Object.keys(request).sort().join(',')
    const {op,revision,choice}=request as Record<string,unknown>
    if(op==='view'&&fields==='op')return editor.view()
    if(typeof revision==='number'&&Number.isSafeInteger(revision)&&revision>=0){
      if(op==='select'&&fields==='choice,op,revision'&&typeof choice==='string')
        return editor.select(revision,choice)
      if(op==='clear'&&fields==='op,revision')return editor.clear(revision)
    }
    throw Error('Denied')
  }
}

// Trusted desktop owner only. Profiles and paths come from its approved
// assignment, never from a renderer. Resolve the same IDs and saved choices
// as desktopProviderEditor. No profile may supply an alternate route.
export function desktopProviderTeam(db:DatabaseSync,workspace:string,access:Access,
  store:{providerIdentity:(id:string)=>string},profiles:Omit<Bot,'selection'>[]){
  const bots=structuredClone(profiles)
  const ids=new Map(bots.map(p=>[p.id,store.providerIdentity(p.id)]))
  const originals=new Map([...ids].map(([id,key])=>[key,id]))
  if(ids.size!==bots.length||originals.size!==bots.length)throw Error('Ambiguous bot')
  function resolve(id:string){
    const key=ids.get(id)
    if(!key||store.providerIdentity(id)!==key)throw Error('Unknown bot')
    return key
  }
  const actor=bind(workspace,access)()
  if(!actor||actor.channel!=='desktop')throw Error('Denied')
  const scoped:Access={...access,configure(principal,bot,route){
    const original=originals.get(bot)
    return !!original&&resolve(original)===bot&&
      ['127.0.0.1','[::1]'].includes(new URL(route.endpoint).hostname)&&
      access.configure(principal,bot,route)===true
  }}
  const choices=authenticatedPreferences(db,workspace,scoped)
  const selected=bots.map(profile=>{
    if('selection' in profile)throw Error('Unexpected route')
    const id=resolve(profile.id)
    const saved=choices.read(id)
    if(!saved)throw Error('Missing provider selection')
    return {...profile,id,delegates:profile.delegates.map(resolve),selection:saved.selection}
  })
  // authenticatedTeam pins revisions and repeats W04, vault, route, budget
  // and permission checks through final publication. Keep its stop controls.
  if(scoped.intentRoutes!==undefined&&!Array.isArray(scoped.intentRoutes))throw Error('Invalid intent policy')
  const intentRoutes=scoped.intentRoutes?.map(rule=>({...rule,path:rule.path.map(resolve)}))
  const team=authenticatedTeam(db,workspace,selected,{...scoped,preferences:choices,intentRoutes})
  const queue=teamQueue(team)
  return {stop:queue.stop,close:queue.close,singleAssistant:team.singleAssistant,async run(input:Assignment){
    const q=structuredClone(input)
    return queue.run(q.path===undefined?q:{...q,path:q.path.map(resolve)})
  }}
}
