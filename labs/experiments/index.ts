// Trusted owner only. C07/W23 frozen comparison, C11/W11 spend accounting.
// Candidates are inert JSON selectors. Never run candidate code or load a plugin.
import {hash,randomUUID} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,writeFileSync,readFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openResearch} from '../../packages/research/index.ts'
import {compareClaims} from '../../packages/research/comparison.ts'
import {amount} from '../../packages/teams/reserve.ts'

type Owner={db:DatabaseSync,authority:()=>boolean,clock?:()=>{cpu:number,elapsed:number}}
type Plan={id:string,method:string}
const digest=(value:unknown)=>hash('sha256',JSON.stringify(value))
const limits=Object.freeze({elapsed:2000,cpu:500000,units:128,trials:3})
const objective=digest({version:1,metric:'exact-citations',arabicRecall:1,limits,seeds:[17,28,39]})
function check(ok:unknown):asserts ok{if(!ok)throw Error('Experiment unavailable')}
function clock(){
  const cpu=process.cpuUsage()
  return {cpu:cpu.user+cpu.system,elapsed:performance.now()}
}
function corpus(seed:number){
  const hidden=seed===0
  const docs=['a','b','c'].map((source,i)=>({
    source,text:(hidden?'HIDDEN ':'')+(i===2?'المكتبة':String((hidden?9:12)+i+seed)+' May'),
    target:{claim:i===2?'venue':'date',source,page:1,line:1}
  }))
  if(seed%2)docs.reverse()
  const owner=openResearch({workspace:'local',profile:'lab',authorize:()=>true,generation:()=>1,
    source:id=>{const row=docs.find(x=>x.source===id);return row?{revision:1,pages:[row.text]}:null}})
  const plan=(method:string)=>({question:'When and where?',targets:docs.filter(x=>
    method==='all'||(method==='english'?x.source!=='c':x.source!=='b')).map(x=>x.target)})
  return {owner,plan}
}
function readPlan(plan:Plan){
  const root=mkdtempSync(join(tmpdir(),'ze-trial-'))
  const path=join(root,'selector.json')
  let written=false
  try{
    const bytes=JSON.stringify(plan)
    writeFileSync(path,bytes,{flag:'wx',mode:0o600})
    written=true
    check(readFileSync(path,'utf8')===bytes)
    return JSON.parse(bytes) as Plan
  }finally{
    if(written)unlinkSync(path)
    rmdirSync(root)
  }
}
function authorize(owner:Owner){
  check(owner.authority()===true)
}
export async function evaluate(owner:Owner,plans:Plan[]){
  authorize(owner)
  check(Array.isArray(plans)&&plans.length>=1&&plans.length<=limits.trials)
  const ids=new Set(['baseline'])
  const cases=[{id:'baseline',method:'first'}]
  for(const plan of plans){
    check(plan&&typeof plan.id==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(plan.id)&&!ids.has(plan.id))
    ids.add(plan.id)
    const valid=Reflect.ownKeys(plan).length===2&&Object.hasOwn(plan,'id')&&Object.hasOwn(plan,'method')&&
      ['first','english','all'].includes(plan.method)
    cases.push({id:plan.id,method:valid?plan.method:'invalid'})
  }
  const now=owner.clock??clock
  const runs:{id:string,seed:number|'holdout',score:number,digest:string,spans:unknown[],reason:string,units:number,cpu:number,elapsed:number}[]=[]
  const rejected=new Set<string>()
  let energyUnits=0,exhausted=false
  for(const seed of [17,28,39,0]){
    if(exhausted)break
    const {owner:grader,plan}=corpus(seed)
    for(const candidate of cases){
      authorize(owner)
      if(rejected.has(candidate.id))continue
      const start=now()
      const units=candidate.method==='invalid'?1:4
      energyUnits=amount(energyUnits+units)
      check(energyUnits<=limits.units)
      let score=0,reason='',evidence='',spans:unknown[]=[]
      try{
        const {id,method}=readPlan(candidate)
        if(method==='invalid')reason='invalid-plan'
        else{
          const answer=plan('all')
          const proposal=[{id:'reference',plan:answer},{id:'trial',plan:plan(method)}]
          const comparison=await compareClaims(grader,answer,proposal)
          const bundle=comparison.evidence[1]!
          const trial=comparison.trials[1]!
          check('score' in trial&&!trial.rejected)
          score=trial.score
          evidence=bundle.digest
          if(!bundle.spans.some(x=>x.claim==='venue'))reason='recall'
          if(seed)spans=bundle.spans
          check(id===candidate.id)
        }
      }catch{reason='invalid-run'}
      const end=now(),elapsed=end.elapsed-start.elapsed,cpu=end.cpu-start.cpu
      if(!(elapsed>=0&&elapsed<limits.elapsed&&cpu>=0&&cpu<limits.cpu)){
        reason='budget'
        exhausted=true
      }
      runs.push({id:candidate.id,seed:seed||'holdout',score,digest:digest([objective,evidence,score,reason]),
        spans,reason,units,cpu,elapsed})
      if(reason)rejected.add(candidate.id)
      if(exhausted||rejected.has('baseline')){exhausted=true;break}
    }
  }
  const base=runs.filter(x=>x.id==='baseline')
  const winner=exhausted?null:cases.slice(1).find(({id})=>{
    const rows=runs.filter(x=>x.id===id)
    return !rejected.has(id)&&rows.length===4&&rows.every((x,i)=>x.seed===base[i]!.seed&&x.score>base[i]!.score)
  })?.id??null
  const report={id:randomUUID(),objective,cases,runs,rejected:[...rejected],energyUnits,winner,promotion:'human-review-required'}
  authorize(owner)
  owner.db.exec('CREATE TABLE IF NOT EXISTS trials(id TEXT PRIMARY KEY,body TEXT,digest TEXT) STRICT')
  owner.db.prepare('INSERT INTO trials VALUES(?,?,?)').run(report.id,JSON.stringify(report),digest(report))
  return history(owner,report.id) as typeof report
}
export function history(owner:Owner,id:string):unknown{
  authorize(owner)
  const row=owner.db.prepare('SELECT body,digest FROM trials WHERE id=?').get(id)
  check(row&&typeof row.body==='string')
  const report=JSON.parse(row.body)
  check(report.id===id&&report.objective===objective&&digest(report)===row.digest)
  authorize(owner)
  return report
}
