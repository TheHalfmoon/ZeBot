// Trusted owner API only. Never expose registry mutation or path selection to a model.
import type { DatabaseSync } from 'node:sqlite'
import {isDeepStrictEqual as entryEqual} from 'node:util'
import {isKeyReference} from '../policy/keyring.ts'
import {createPlanner, teamRoles, type Profile, type Selection} from './roles.ts'
import {amount, costByCategory, type Price, ModelRouteBudgetTracker} from './reserve.ts'
export {teamRoles} from './roles.ts'

export type Route = Selection & Price & {
  provider:string, endpoint:string, account:string, credential:string, version:string,
  context:number, enabled:boolean
}
export type Bot = Profile & {
  selection:Route, name:string, persona:string, instructions:string, voice:string,
  language:string, tools:string[], permissions:string[], connections:string[],
  maxTokensPerSession:number, maxCost:number, revision:number, fallback:'off'
}
export type Request = {
  request:string, path:string[], intent:string, evidence:string[], expires:number, tokens:number,
  dataClass:'synthetic'
}
export type IntentRoute = {intent:string,path:string[],role:Bot['role']}
export type Assignment = Omit<Request,'path'> & {path?:string[]}
export type Dispatch = {
  request:string, bot:string, route:Route, memoryScope:readonly [string,string],
  intent:string, evidence:string[], tokens:number, maxCost:number,
  persona:string, instructions:string, language:string,
  tools:string[], permissions:string[], connections:string[]
}
export type Adapter = (input:Dispatch, signal:AbortSignal, recheck:(bound:()=>boolean)=>void)=>Promise<{
  tokens:number, cost:number, artifacts:string[]
}>
export interface Owner {
  intentRoutes?:readonly IntentRoute[]
  available:()=>readonly Route[]
  authorize:(request:Request, chain:Bot[])=>boolean
  publish:(request:Request, handle:string)=>boolean
  dispatch:Adapter
}

const id=(s:string)=>typeof s==='string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(s)
function verify(p:Bot) {
  const r=p.selection
  const url=new URL(r.endpoint)
  if (!id(p.id) || !id(r.instanceId) || !isKeyReference(r.credential) ||
    ![r.provider,r.account,r.version,r.model,p.name,p.language,p.voice].every(s=>typeof s==='string' && !!s.trim()) ||
    url.href!==r.endpoint || url.username || url.password || url.search || url.hash ||
    !(url.protocol==='https:' || url.protocol==='http:' && ['127.0.0.1','[::1]'].includes(url.hostname)) ||
    !amount(p.revision) || !amount(r.context) || r.enabled!==true || p.fallback!=='off' ||
    ![p.tools,p.permissions,p.connections,p.delegates].every(list=>Array.isArray(list) && list.every(id)))
    throw Error('Invalid profile')
  amount(p.maxTokensPerSession)
  amount(p.maxCost)
  costByCategory(r,0,0)
}

export function createTeam(db:DatabaseSync, workspace:string, profiles:Bot[], owner:Owner, budgetScope?:string) {
  if (!id(workspace) || profiles.length>17) throw Error('Invalid team')
  const budget=new ModelRouteBudgetTracker(db,workspace,budgetScope)
  const active=new Map<string,{controller:AbortController, path:string[]}>()
  let single=false
  function compile(input:Bot[]) {
    const bots=structuredClone(input)
    bots.forEach(verify)
    const planner=createPlanner(workspace,bots,()=>owner.available().filter(r=>r.enabled===true))
    const byId=new Map(bots.map(p=>[p.id,p]))
    function check(bot:Bot, path:string[]) {
      if (path.length>=3 || path.includes(bot.id)) throw Error('Invalid delegation graph')
      for (const child of bot.delegates) check(byId.get(child)!,[...path,bot.id])
    }
    for (const p of bots) check(p,[])
    return {bots,byId,planner}
  }
  let state=compile(profiles)

  // C02 validates explicit chains. Pin the owner's chosen chain and final
  // role per intent, so a request cannot pick a sibling or widen its reach.
  const routes=new Map<string,IntentRoute>()
  if(owner.intentRoutes!==undefined){
    if(!Array.isArray(owner.intentRoutes))throw Error('Invalid intent policy')
    for(const rule of structuredClone(owner.intentRoutes)){
      if(!id(rule.intent)||routes.has(rule.intent)||!teamRoles.includes(rule.role)||
         !Array.isArray(rule.path)||!rule.path.every(id))throw Error('Invalid intent policy')
      const chain=state.planner.plan(rule.path)
      if(chain[0]?.role!=='main'||chain.at(-1)?.role!==rule.role)throw Error('Invalid intent target')
      routes.set(rule.intent,rule)
    }
  }
  const scoped=owner.intentRoutes!==undefined
  function assignment(input:Assignment):Request{
    const q=structuredClone(input)
    if(!scoped){
      if(!q.path)throw Error('Invalid handoff')
      return {...q,path:q.path}
    }
    const rule=routes.get(q.intent)
    if(!rule||(q.path!==undefined&&!entryEqual(q.path,rule.path)))throw Error('Intent denied')
    return {...q,path:[...rule.path]}
  }

  function resolve(q:Request) {
    if (!id(q.request) || !Array.isArray(q.path) || !q.path.every(id) ||
        q.dataClass!=='synthetic' || !id(q.intent) || !Array.isArray(q.evidence) ||
        q.evidence.length>16 || !q.evidence.every(id) || !Number.isSafeInteger(q.expires) ||
        q.expires<=Date.now() || q.expires-Date.now()>900000) throw Error('Invalid handoff')
    const steps=state.planner.plan(q.path)
    if(scoped&&steps.at(-1)?.role!==routes.get(q.intent)?.role)throw Error('Intent denied')
    if (steps[0]?.role!=='main' || (single && steps.length!==1)) throw Error('Delegation denied')
    const chain=steps.map(step=>state.byId.get(step.bot)!)
    if (owner.authorize(structuredClone(q),structuredClone(chain))!==true) throw Error('Denied')
    const registry=owner.available()
    for (const p of chain) {
      const matches=registry.filter(r=>r.instanceId===p.selection.instanceId && r.model===p.selection.model)
      if (matches.length!==1 || !entryEqual(matches[0],p.selection)) throw Error('Pinned route unavailable')
    }
    const bot=chain.at(-1)!
    if (!amount(q.tokens) || q.tokens>bot.selection.context) throw Error('Context ceiling')
    return {chain,bot,memoryScope:steps.at(-1)!.memoryScope}
  }

  return {
    route:assignment,
    edit(next:Bot) {
      const old=state.byId.get(next.id)
      if (!old || next.revision!==old.revision+1) throw Error('Stale profile')
      state=compile(state.bots.map(p=>p.id===next.id?next:p))
      for (const task of active.values()) if (task.path.includes(next.id)) task.controller.abort()
    },
    stop(request:string) { active.get(request)?.controller.abort() },
    singleAssistant() {
      single=true
      for (const task of active.values()) if (task.path.length>1) task.controller.abort()
    },
    async run(input:Assignment) {
      const q=assignment(input)
      const {chain,bot,memoryScope}=resolve(q)
      if (active.size>=4 || active.has(q.request)) throw Error('Busy')
      const route=bot.selection
      const maxCost=amount(route.microUnitsPerToken*q.tokens)
      const intersect=(key:'tools'|'permissions'|'connections')=>
        bot[key].filter(t=>chain.every(p=>p[key].includes(t)))
      const controller=new AbortController()
      const expires=Math.min(q.expires,budget.deadline())
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(Math.max(0,expires-Date.now()))])
      const settle=budget.reserve(q.request,chain,q.tokens,maxCost)
      active.set(q.request,{controller,path:q.path})
      try {
        resolve(q)
        budget.deadline()
        signal.throwIfAborted()
        const reply=await owner.dispatch(structuredClone({
          request:q.request,bot:bot.id,route,memoryScope,intent:q.intent,evidence:q.evidence,
          tokens:q.tokens,maxCost,persona:bot.persona,instructions:bot.instructions,language:bot.language,
          tools:intersect('tools'),permissions:intersect('permissions'),connections:intersect('connections')
        }),signal,bound=>{
          signal.throwIfAborted()
          resolve(q)
          if(!bound())throw Error('Denied')
          budget.deadline()
          // A synchronous vault call can outlast the deadline before timers run.
          if(Date.now()>=expires)throw Error('Expired')
          signal.throwIfAborted()
        })
        signal.throwIfAborted()
        resolve(q)
        budget.deadline()
        const tokens=amount(reply.tokens), cost=amount(reply.cost)
        if (tokens>q.tokens || cost>maxCost) throw Error('Provider exceeded ceiling')
        if (!Array.isArray(reply.artifacts) || reply.artifacts.length>16) throw Error()
        const artifacts=[...new Set(reply.artifacts)].filter(h=>id(h) && owner.publish(structuredClone(q),h)===true)
        settle(tokens,cost)
        return {bot:bot.id,provider:route.provider,model:route.model,account:route.account,artifacts}
      } catch {
        throw Error('Dispatch unverified, budget held')
      } finally {
        active.delete(q.request)
      }
    }
  }
}
