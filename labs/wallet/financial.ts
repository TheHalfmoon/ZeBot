// PB07. Adapt W23 protectedResearch's W11 delegation for the C06 simulator.
// Trusted local owner only. See README.md and ../../packages/teams/README.md.
import type {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual as equal} from 'node:util'
import {createTeam,type Bot,type Route} from '../../packages/teams/index.ts'
import {openWallet} from './index.ts'
import {check,id} from './ledger.ts'

type Config=Parameters<typeof openWallet>[0]
type Actor=Parameters<Config['permit']>[0]
type Quote=Parameters<ReturnType<typeof openWallet>['offer']>[1]
type Settings={
  db:DatabaseSync,wallet:Config,actor:Actor,intent:string,
  profiles:()=>Bot[],available:()=>readonly Route[],
  authorize:(actor:Readonly<Actor>,intent:string)=>boolean,generation:()=>number
}

// The owner arms a mandate separately. A specialist receives only a task
// and intent reference. A handoff never arms, submits or settles a charge.
export function financialAssistant(settings:Settings){
  const {db,profiles,available,authorize,generation,intent,wallet}=settings
  const {workspace,profile,bot,task}=settings.actor
  const actor=Object.freeze({workspace,profile,bot,task})
  for(const field of [workspace,profile,bot,task,intent])id(field)
  const pinned=structuredClone(profiles())
  const main=pinned.find(p=>p.role==='main')
  const specialist=pinned.find(p=>p.id===bot)
  check(main&&specialist?.role==='finance'&&main.delegates.includes(bot))
  const path=[main.id,bot],evidence=[task,intent],epoch=generation()
  check(Number.isSafeInteger(epoch)&&epoch>0)
  let closed=false
  function current(){
    if(closed||authorize(actor,intent)!==true)return false
    const routes=available()
    for(const {selection} of [main!,specialist!]){
      const matches=routes.filter(r=>r.instanceId===selection.instanceId&&r.model===selection.model)
      if(matches.length!==1||!equal(matches[0],selection))return false
    }
    return equal(profiles(),pinned)&&generation()===epoch&&!closed
  }
  check(current())
  const team=createTeam(db,workspace,pinned,{
    available,intentRoutes:[{intent:'reviewQuote',role:'finance',path}],
    authorize:q=>equal(q.evidence,evidence)&&current(),
    async dispatch(job,_signal,recheck){
      check(job.bot===bot&&equal(job.memoryScope,[workspace,bot])&&equal(job.evidence,evidence)&&
        !job.permissions.length&&!job.connections.length&&!job.tools.length)
      recheck(current)
      return {tokens:0,cost:0,artifacts:['reviewed']}
    },
    publish:(_,artifact)=>artifact==='reviewed'&&current()
  })
  const {permit}=wallet
  let deadline=0
  const simulation=openWallet({...wallet,permit:a=>equal(a,actor)&&permit(a)===true&&current()&&Date.now()<deadline})
  type Ticket=Readonly<{request:string,role:'finance',actor:Readonly<Actor>,intent:string}>
  const pending=new WeakMap<Ticket,{quote:Quote,expires:number}>()
  return Object.freeze({
    async handoff(request:string,input:Quote){
      const quote=structuredClone(input)
      check(quote.workspace===workspace&&quote.profile===profile&&quote.bot===bot&&quote.task===task&&
        quote.intent===intent&&current())
      const expires=Date.now()+30000
      const response=await team.run({request,intent:'reviewQuote',evidence,tokens:1,expires,dataClass:'synthetic'})
      check(response.bot===bot&&response.artifacts[0]==='reviewed'&&current()&&Date.now()<expires)
      const ticket=Object.freeze({request,role:'finance' as const,actor,intent})
      pending.set(ticket,{quote,expires})
      return ticket
    },
    reserve(ticket:Ticket){
      const item=pending.get(ticket)
      pending.delete(ticket)
      check(item&&!deadline&&current()&&Date.now()<item.expires)
      deadline=item.expires
      try{return simulation.offer(actor,item.quote)}finally{deadline=0}
    },
    close(){closed=true;simulation.close()}
  })
}
