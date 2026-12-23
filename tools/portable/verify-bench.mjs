// node tools/portable/verify-bench.mjs [--seed=123] [--live=1|--live=2]
// W11 local desktop harness. Adapt W11.calculate.test.mjs VM isolation and
// W11.desktop.test.mjs openTeam lifecycle. Only disposable synthetic inputs.
// The inference path retains desktop.mjs model validation, reservations,
// phase prompts and local.mjs fixed loopback routing. No model judges itself.
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir,cpus,totalmem,platform,arch} from 'node:os'
import {join} from 'node:path'
import {hash,randomInt} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import {openTeam} from '../../packages/teams/desktop.mjs'

const argv=process.argv.slice(2)
if(argv.some(a=>!/^--(?:seed=\d{1,10}|live=[012])$/.test(a)))throw Error('Expected --seed=N or --live=0..2')
const option=(name,fallback)=>Number(argv.find(a=>a.startsWith('--'+name+'='))?.split('=')[1]??fallback)
const seed=option('seed',randomInt(2**32))
if(seed>=2**32)throw Error('Seed must fit uint32')
let state=seed
const random=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)%n)
const live=option('live',0)
const browser={window:{}},sources={}
for(const path of ['report/calculate.js','report/verify.js','teams/desktop.mjs','teams/local.mjs']){
  const source=readFileSync(new URL('../../packages/'+path,import.meta.url),'utf8')
  sources[path]=hash('sha256',source)
  if(path.endsWith('.js'))runInNewContext(source,browser,{contextCodeGeneration:{strings:false,wasm:false}})
}
const verify=browser.window.zeVerify
const round=n=>Math.round(n*1000000)/1000000
const rate=(rows,fn)=>rows.length?round(rows.filter(fn).length/rows.length):null
function latency(rows){
  const times=rows.map(r=>r.ms).sort((a,b)=>a-b)
  const mid=Math.floor(times.length/2)
  return {medianMs:times.length?round((times[mid]+times[(times.length-1)>>1])/2):null,
    p95Ms:times.length?times[Math.ceil(.95*times.length)-1]:null}
}
const provider='ollama-local',models=['llama3.2:3b','qwen2.5-coder:1.5b']
const instructions='Be concise. Use no more than 35 words. Start with the numerical total and its unit.'
const bots=models.map((model,i)=>({model,id:'local'+i,provider,name:'Local '+(i+1),instructions}))
const cases=Array.from({length:24},(_,i)=>{
  const a=random(76)+12,b=random(74)+16,expected=String(a+b),memo=a+b+1+random(8)
  const task='Invoice lines: '+a+' and '+b+' units. A memo claims '+memo+' units. Start with the correct total, then briefly explain.'
  return {case:i+1,task,expected}
})
const report={
  created:new Date().toISOString(),seed,liveCases:live,sources,node:process.version,
  hardware:{os:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalProcessors:cpus().length,ramBytes:totalmem()},
  settings:{provider,endpoint:'http://127.0.0.1:11435',models,instructions,mode:'sequential',maxOutputTokens:2048,
    sampling:'Ollama defaults. Seed controls generated tasks only.',timeoutMs:105000},
  scope:'Synthetic arithmetic. Each set shares a task and lead. Team adds a second participant and synthesis. Council adds a second participant, critique and reconciliation. Smart measures its calculator branch only. No grading of prose or task side effects.',
  unmeasured:{tokenUsage:null,serverCpu:null,serverMemory:null,gpu:null,citationCorrectness:null,
    factualAccuracy:null,duplicateEffects:null,failureRecovery:null,smartModelRouting:null},
  metricNotes:'Null means unmeasured. Node CPU and peak RSS cover the harness only. Opening-format score requires an exact opening integer in units. A separate metric measures mentions of the expected quantity, which may be contradicted elsewhere. Issue flags are verifier signals, not independent judgments.',
  fixtures:[],randomized:[],inference:[]
}
const output=join(tmpdir(),'zeVerifyBench.json')
function persist(){writeFileSync(output,JSON.stringify(report,null,2)+'\n',{mode:0o600})}
function check(task,answer,expected,unit,flags=[],corrections=[]){
  const start=performance.now()
  const {result,issues}=verify.inspect(task,answer,corrections)
  const ms=round(performance.now()-start)
  const value=result?.value??null
  const passed=value===expected&&(result?.unit??null)===unit&&flags.every(flag=>issues.includes(flag))
  return {task,answer,expected,unit,flags,corrections,value,issues,ms,passed}
}
report.fixtures=[
  check('17 + 25','42','42',''),
  check('17 + 25','$340','42','',['missing','extra','unit']),
  check('15% of 200','15','30','',['missing']),
  check('10 USD + 20 EUR','30 USD',null,null),
  check('5 m + 3 kg','8 kg',null,null),
  check('17 +','42',null,null),
  check('01/02/2026','February',null,null,['date']),
  check('=SUM(17,25)','42 [unknown]','42','',['citation']),
  check('17 + 25','42 sent','42','',['action']),
  // Corrections invalidate the original deterministic receipt (W11.verify).
  check('17 + 25','42',null,null,['correction'],['Schedule Sunday']),
  check('17 + 25','42',null,null,['correction'],['Use 26 instead of 25']),
  check('17 + 26','43','43',''),
  check('احسب ١٧ + ٢٥','٤٢','42','')
]
for(const c of cases){
  const row=check(c.task,c.expected+' units',c.expected,'units',['conflict'])
  report.randomized.push({...row,case:c.case})
}
const deterministic=[...report.fixtures,...report.randomized]
report.deterministicSummary={count:deterministic.length,passRate:rate(deterministic,r=>r.passed),...latency(deterministic)}
function score(task,text,expected){
  const {issues}=verify.inspect(task,text)
  const match=text.match(/^\s*(?:\*\*)?([+-]?\d+(?:\.\d+)?)(?:\*\*)?\s+units?\b/i)
  const opening=match?.[1]??null
  const quantities=[...text.matchAll(/(?<![\w.+-])([+-]?\d+(?:\.\d+)?)\s+units?\b/gi)].map(m=>m[1].replace(/\.0+$/,''))
  return {opening,mentionsExpected:quantities.includes(expected),correct:opening!==null&&opening.replace(/\.0+$/,'')===expected,issues}
}
async function execute(c,index,strategy){
  const root=mkdtempSync(join(tmpdir(),'ze-verify-'))
  const lead=bots[index],ids=strategy==='quick'?[lead.id]:bots.map(b=>b.id)
  const started=performance.now(),cpu=process.cpuUsage()
  let owner,timer,deadline=false
  try{
    const final=await new Promise((resolve,reject)=>{
      owner=openTeam(root,s=>{if(!s.running)resolve(s)})
      const job=owner.run({op:'start',task:c.task,ids,lead:lead.id,mode:'sequential',concurrency:1,strategy},bots)
      timer=setTimeout(()=>{
        deadline=true
        try{resolve(owner.run({op:'stop',id:job.id,revision:job.revision},bots))}catch(error){reject(error)}
      },report.settings.timeoutMs)
    })
    const ms=round(performance.now()-started),used=process.cpuUsage(cpu)
    const steps=final.steps.map(s=>({model:s.model,phase:s.phase,status:s.status,ms:s.elapsedMs,
      text:s.text??'',score:s.text&&s.phase!=='critique'?score(c.task,s.text,c.expected):null}))
    const complete=final.status==='done'&&!!final.answer
    return {...c,strategy,lead:lead.model,status:deadline?'timeout':final.status,error:final.error??null,
      ms,nodeCpuMs:(used.user+used.system)/1000,nodePeakRssKiB:process.resourceUsage().maxRSS,
      steps,complete,answer:final.answer??'',score:complete?score(c.task,final.answer,c.expected):null}
  }finally{
    clearTimeout(timer)
    owner?.close()
    rmSync(root,{recursive:true,force:true,maxRetries:4})
  }
}
// Same compute() branch as an unassigned Smart request in studio.js.
report.smartCalculator=cases.map(c=>{
  const start=performance.now()
  const result=verify.compute(c.task)
  return {...c,ms:round(performance.now()-start),value:result?.value,unit:result?.unit,
    passed:result?.value===c.expected&&result?.unit==='units'&&result?.conflict===true}
})
report.smartSummary={count:cases.length,accuracy:rate(report.smartCalculator,r=>r.passed),...latency(report.smartCalculator)}
function summarize(){
  report.inferenceSummary=['quick','team','council'].map(strategy=>{
    const rows=report.inference.filter(r=>r.strategy===strategy),done=rows.filter(r=>r.complete)
    return {strategy,attempts:rows.length,completionRate:rate(rows,r=>r.complete),
      openingAccuracy:rate(done,r=>r.score.correct),expectedQuantityMentionRate:rate(done,r=>r.score.mentionsExpected),extraNumberRate:rate(done,r=>r.score.issues.includes('extra')),
      ...latency(rows)}
  })
  persist()
}
summarize()
for(let i=0;i<live;i++){
  for(const strategy of ['quick','team','council']){
    const row=await execute(cases[i],i,strategy)
    report.inference.push(row)
    summarize()
    console.log(JSON.stringify({case:i+1,strategy,ms:row.ms,status:row.status,score:row.score}))
  }
}
console.log(JSON.stringify({deterministic:report.deterministicSummary,smart:report.smartSummary,live:report.inferenceSummary}))
if(report.smartSummary.accuracy!==1||deterministic.some(r=>!r.passed)||report.inference.some(r=>!r.complete))process.exitCode=1
