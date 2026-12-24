// W31 trusted owner boundary, using W11 C11 SQLite reservations and C12
// exact registry matching. Frame input is decoded by the transport adapter.
import type {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'
import {isKeyReference,hideSecrets} from '../policy/keyring.ts'
import {ModelRouteBudgetTracker,amount,costByCategory} from '../teams/reserve.ts'
import type {Route} from '../teams/index.ts'
import {proposalStream,eventStream,type Context} from './stream.ts'

type Limit={maxTokensPerSession:number,maxCost:number}
type Plan={request:string,bot:string,route:Route,current:()=>Route|undefined,authorized:()=>boolean,
  limit:Limit,workspaceLimit:Limit,context:Context}
const valid=(s:string)=>typeof s==='string'&&hideSecrets(s)===s&&/^[\w-]{1,100}$/.test(s)
function deny():never{throw Error('Provider stream unavailable')}

export function providerStreams(db:DatabaseSync,workspace:string,session:string){
  if(!valid(workspace)||typeof session!=='string'||!session||session.length>512)deny()
  const tracker=new ModelRouteBudgetTracker(db,workspace,session)
  const shared='@provider-streams'
  return {
    trace(request:string){
      const row=db.prepare(`SELECT t.instance,t.account,t.provider,t.model,t.version,h.status,h.tokens,h.cost
        FROM team_route_trace t JOIN team_requests r USING(workspace,request)
        JOIN team_holds h USING(workspace,request)
        WHERE t.workspace=? AND t.request=? AND r.scope=?`).get(workspace,request,session)
      return row?{...row}:null
    },
    usage(request:string){
      const row=db.prepare(`SELECT h.status,h.tokens,h.cost,s.bot FROM team_holds h
        JOIN team_requests r USING(workspace,request) JOIN team_scopes s USING(workspace,request)
        WHERE h.workspace=? AND h.request=? AND r.scope=? AND s.bot<>?
        AND EXISTS(SELECT 1 FROM team_scopes p WHERE p.workspace=h.workspace AND p.request=h.request AND p.bot=?)`)
        .get(workspace,request,session,shared,shared)
      return row?{...row}:null
    },
    open({request,bot,route:source,current,authorized,limit,workspaceLimit,context:input}:Plan){
      const route=structuredClone(source),context=structuredClone(input)
      const total=amount(amount(context.textTokens)+amount(context.imageTokens)+amount(context.outputTokens))
      const url=new URL(route.endpoint)
      if(!valid(request)||!valid(bot)||!valid(route.instanceId)||!valid(route.account)||!valid(route.version)||
        /oskey:|:\/\/|\.\./i.test(route.model)||hideSecrets(route.model)!==route.model||
        !valid(context.invoice)||!/^sha256:[a-f0-9]{64}$/.test(context.image)||!context.textTokens||
        !context.imageTokens||!context.outputTokens||!route.enabled||!isKeyReference(route.credential)||
        !['openai-compatible','openai','lmstudio','ollama','llama.cpp','deepseek','xai'].includes(route.provider)||typeof route.model!=='string'||!/^[a-z0-9_][a-z0-9_./:@+-]{0,255}$/i.test(route.model)||
        !['127.0.0.1','[::1]'].includes(url.hostname)||url.pathname!=='/v1/chat/completions'||
        url.username||url.password||url.search||url.hash||!['http:','https:'].includes(url.protocol)||
        total>amount(route.context))deny()
      amount(context.total)
      const unit=amount(route.microUnitsPerToken)
      costByCategory(route,context.textTokens+context.imageTokens,context.outputTokens)
      const deadline=tracker.deadline()
      let active=true
      function check(){
        if(!active||authorized()!==true||!isDeepStrictEqual(current(),route)||Date.now()>=deadline)deny()
      }
      check()
      const settle=tracker.reserve(request,[{...limit,id:bot},{...workspaceLimit,id:shared}],total,amount(unit*total),undefined,route)
      const reader=proposalStream(route.model,context)
      return {
        cancel(){active=false},
        push(frame:unknown){
          try{check();reader.push(structuredClone(frame))}
          catch{active=false;deny()}
        },
        finish(){
          try{
            check()
            const {usage,proposal}=reader.finish()
            if(tracker.deadline()!==deadline)deny()
            const charge=costByCategory(route,usage.input,usage.output)
            check()
            settle(usage.input+usage.output,charge)
            return proposal
          }catch{deny()}finally{active=false}
        }
      }
    }
  }
}

// Open a credential-free parser after W04 and C12 approve the profile.
// The owner still controls the transport. Renderer input cannot choose the
// target, supply a budget or attach an executable tool.
export function pinnedReview(db:DatabaseSync,
  profiles:ReturnType<typeof import('./routes.ts').providerRoutes>,
  work:Pick<Plan,'context'|'request'|'limit'|'workspaceLimit'>){
  const {context,request,limit,workspaceLimit}=structuredClone(work)
  const pin=profiles.prepare({input:context.textTokens+context.imageTokens,output:context.outputTokens,
    capabilities:['text','image','structured','stream','tools'],restricted:true})
  const streams=providerStreams(db,pin.workspace,pin.session)
  const handle=streams.open({request,bot:pin.bot,limit,workspaceLimit,context,route:pin.route,
    current:()=>pin.route,authorized:()=>{pin.check();return true}})
  const wire=eventStream(handle)
  return {write:wire.write,cancel:wire.cancel,usage:()=>{pin.check();return streams.usage(request)},
    finish(){return pin.release(wire.finish())}}
}
