// PB04 and PI09. Trusted synthetic owner only. Compose W11 createTeam and
// W12 openOwnerMemory directly. See ../teams/README.md and ../memory/PROVENANCE.md.
import {isDeepStrictEqual} from 'node:util'
import type {DatabaseSync} from 'node:sqlite'
import type {Owner} from '../../apps/owner/index.ts'
import type {openOwnerMemory} from '../memory/index.ts'
import {createTeam,type Bot,type Route} from '../teams/index.ts'
import {openResearch,type ResearchPlan} from './index.ts'

type Settings={
  db:DatabaseSync,workspace:string,principal:string,researcher:string,
  profiles:()=>Bot[],available:()=>readonly Route[],
  owner:Pick<Owner,'memoryAllowed'>,memory:ReturnType<typeof openOwnerMemory>,
  grantFor:(subject:string)=>string,authorize:()=>boolean,generation:()=>number,
  // Explicit W12 fact IDs in original page order. Never infer membership
  // from a title, a matching document name or a role template.
  documents:ReadonlyMap<string,readonly string[]>
}
function check(value:unknown):asserts value{if(!value)throw Error('Research access denied')}

export function protectedResearch(settings:Settings){
  const {db,workspace,principal,researcher,profiles,available,owner,memory,grantFor,
    authorize,generation}=settings
  const documents=structuredClone(settings.documents)
  check(documents.size>0&&documents.size<=16&&principal!==researcher)
  for(const [name,pages] of documents)
    check(/^[A-Za-z][\w-]{0,63}$/.test(name)&&Array.isArray(pages)&&pages.length>0&&pages.length<=256)
  const pinned=structuredClone(profiles())
  const main=pinned.find(p=>p.role==='main')
  const specialist=pinned.find(p=>p.id===researcher)
  check(main&&specialist?.role==='researcher'&&main.delegates.includes(researcher))
  const path=[main.id,researcher]
  const subjects=[principal,researcher]
  const grants=subjects.map(grantFor)
  // The coordinator advances this fence on restore, replacement or scope
  // change. Ordinary W12 revisions and tombstones are also checked on read.
  const epoch=generation()
  function allowed(){
    if(authorize()!==true||!isDeepStrictEqual(profiles(),pinned))return false
    const routes=available()
    for(const {selection} of [main!,specialist!]){
      const matches=routes.filter(r=>r.instanceId===selection.instanceId&&r.model===selection.model)
      if(matches.length!==1||!isDeepStrictEqual(matches[0],selection))return false
    }
    return subjects.every((subject,i)=>grantFor(subject)===grants[i]&&
      owner.memoryAllowed(workspace,subject,grants[i]!)===true)&&generation()===epoch
  }
  check(allowed())

  function source(id:string){
    const ids=documents.get(id)
    check(ids&&allowed())
    const selected=new Set(ids)
    const byReader=subjects.map(subject=>new Map(memory.export({workspace,subject})
      .filter(row=>selected.has(row.id)).map(row=>[row.id,row])))
    let revision=0
    const pages=ids.map((key,i)=>{
      const row=byReader[0]!.get(key)
      if(!row||!isDeepStrictEqual(row,byReader[1]!.get(key))||row.source!==id||
        row.page!==i+1||row.offset!==0||row.kind!=='knowledge')return null
      revision=Math.max(revision,row.rev)
      return row.text
    })
    return revision?{revision,pages}:null
  }
  const research=openResearch({workspace,profile:researcher,authorize:allowed,generation,source})
  type Ticket=Readonly<{request:string,profile:string,role:'researcher',generation:number}>
  const tickets=new WeakMap<Ticket,string>()
  return {
    async handoff(request:string,input:ResearchPlan){
      check(allowed())
      const plan=structuredClone(input)
      const evidence=[...new Set(plan.targets.map(t=>t.source))]
      check(evidence.every(id=>documents.has(id)))
      let digest:string|undefined
      // W11 fixes the delegation and accounts for the one local operation.
      // No provider call, inherited tool, connection or arbitrary output port.
      const team=createTeam(db,workspace,pinned,{
        intentRoutes:[{intent:'research',role:'researcher',path}],available,
        authorize:q=>allowed()&&isDeepStrictEqual(q.evidence,evidence),
        async dispatch(job,_signal,recheck){
          check(job.bot===researcher&&isDeepStrictEqual(job.memoryScope,[workspace,researcher])&&
            !job.permissions.length&&!job.tools.length&&!job.connections.length)
          recheck(allowed)
          const result=research.build(plan)
          check(result.spans.length)
          recheck(allowed)
          digest=result.digest
          return {tokens:0,cost:0,artifacts:['evidence']}
        },
        publish:(_,artifact)=>artifact==='evidence'&&allowed()
      })
      const response=await team.run({request,intent:'research',evidence,tokens:1,
        expires:Date.now()+30000,dataClass:'synthetic'})
      // A W12 erase can land while W11 yields to the local adapter, even
      // within one profile generation. Reconstruct before issuing the receipt.
      check(response.bot===researcher&&response.artifacts[0]==='evidence'&&digest&&allowed()&&
        research.build(plan).digest===digest)
      const ticket=Object.freeze({request,profile:researcher,role:'researcher' as const,generation:epoch})
      tickets.set(ticket,digest)
      return ticket
    },
    read(ticket:Ticket,plan:ResearchPlan){
      const expected=tickets.get(ticket)
      check(expected&&allowed())
      const current=research.build(structuredClone(plan))
      check(current.digest===expected&&allowed())
      return current
    },
    withdraw(ticket:Ticket){tickets.delete(ticket)}
  }
}
