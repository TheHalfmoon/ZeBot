// W23 PK04–05. Reuse C07 experiment and G01/G02 evidence. All inputs
// are inert plans. The owner supplies a fixed answer key and allowed corpus.
import {isDeepStrictEqual} from 'node:util'
import {experiment,type openResearch,type ResearchPlan} from './index.ts'

type Owner=Pick<ReturnType<typeof openResearch>,'build'|'reopen'>
type Candidate={id:string,plan:ResearchPlan}
function check(ok:unknown):asserts ok{if(!ok)throw Error('Comparison unavailable')}

export async function compareClaims(owner:Owner,key:ResearchPlan,proposals:Candidate[],prior?:unknown){
  check(Array.isArray(proposals)&&proposals.length>=2&&proposals.length<=11)
  const reference=structuredClone(key),cases=structuredClone(proposals)
  const truth=owner.build(reference)
  const answers=new Map(truth.spans.map(row=>[row.claim,row.citation]))
  check(!truth.omissions.length&&answers.size===reference.targets.length)
  const sources=new Set(truth.spans.map(row=>row.source))
  const evidence=new Map<string,typeof truth>()
  for(const {id,plan} of cases){
    check(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id)&&!evidence.has(id))
    check(plan.question===reference.question&&plan.year===reference.year&&
      new Set(plan.targets.map(t=>t.claim)).size===plan.targets.length&&
      plan.targets.every(t=>answers.has(t.claim)&&sources.has(t.source)))
    const bundle=owner.build(plan)
    check(bundle.generation===truth.generation&&bundle.profile===truth.profile&&bundle.workspace===truth.workspace)
    evidence.set(id,bundle)
  }
  const ids=[...evidence.keys()]
  const result=await experiment({baseline:ids[0]!,candidates:ids.slice(1),metric:'exact-citations',direction:'max',limit:10,
    evaluate:async id=>{
      const bundle=evidence.get(id)!
      const score=bundle.spans.filter(row=>answers.get(row.claim)===row.citation).length
      return {metric:'exact-citations',score,evidence:bundle.digest,gatesPassed:bundle.omissions.length===0}
    }})
  const report={...result,reference:truth.digest,possible:answers.size,evidence:[...evidence.values()]}
  if(prior!==undefined)check(isDeepStrictEqual(report,prior))
  for(const {id,plan} of cases)owner.reopen(plan,evidence.get(id))
  owner.reopen(reference,truth)
  return report
}
