import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once,EventEmitter} from 'node:events'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {openTeam,reserveLocal} from '../packages/teams/desktop.mjs'

const profiles=['one','two','three'].map((id,i)=>({id,name:id,instructions:'private-'+id,
  provider:i?'ollama-local':'ollama',model:'model-'+id}))
const task={op:'start',ids:['one','two','three'],lead:'two',mode:'parallel',task:'Compare two local results'}
function setup(t,adapter){
  const root=mkdtempSync(join(tmpdir(),'ze-team-'))
  const events=new EventEmitter(),log=[]
  function emit(state){log.push(state);if(!state.running)events.emit('final',state)}
  let team=openTeam(root,emit,adapter)
  t.after(()=>{team.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  return {root,log,final:()=>once(events,'final').then(([value])=>value),
    run:(cmd,bots=profiles)=>team.run(cmd,bots),
    restart:()=>{team.close();team=openTeam(root,emit,adapter);return team.run({op:'status'})}}
}
for(const mode of ['parallel','sequential'])test('W11 '+mode+' isolates contributors and consolidates through the selected lead',async t=>{
  let active=0,peak=0
  const prompts=[]
  const {run,final,restart}=setup(t,{async generate({messages,model}){
    active++
    peak=Math.max(active,peak)
    prompts.push({messages,model})
    await new Promise(resolve=>setImmediate(resolve))
    active--
    return 'answer-'+model
  }})
  const done=final()
  assert.equal(run({...task,mode}).running,true)
  assert.throws(()=>run(task))
  const result=await done
  assert.equal(result.status,'done')
  assert.equal(peak,result.concurrency)
  assert.ok(peak>=1&&peak<=(mode==='parallel'?2:1))
  assert.equal(prompts.length,4)
  for(const {messages,model} of prompts.slice(0,3)){
    const text=JSON.stringify(messages)
    assert.ok(text.includes('private-'+model.slice(6)))
    assert.ok(!text.includes('answer-model'))
    assert.equal(text.match(/private-/g).length,1)
  }
  const lead=prompts[3]
  assert.equal(lead.model,'model-two')
  for(const profile of profiles)assert.ok(JSON.stringify(lead.messages).includes('answer-model-'+profile.id))
  assert.equal(result.answer,'answer-model-two')
  assert.deepEqual(restart(),result)
  assert.equal(prompts.length,4)
})
test('W11 stop blocks late replies and persists cancellation without replay',async t=>{
  const calls=[]
  const {run,restart}=setup(t,{generate:({signal})=>new Promise(resolve=>calls.push({signal,resolve}))})
  const {concurrency}=run(task)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,concurrency)
  const stopped=run({op:'stop'})
  assert.equal(stopped.status,'cancelled')
  for(const call of calls){assert.ok(call.signal.aborted);call.resolve('late')}
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(restart(),stopped)
})
test('W11 duplicate ids, foreign providers and shared direct/team budget exhaustion prevent dispatch',async t=>{
  const {run,root,final}=setup(t,{async generate(){assert.fail('unexpected generation')}})
  assert.throws(()=>run({...task,ids:['one','one']}))
  assert.throws(()=>run(task,profiles.map(p=>({...p,provider:'hosted'}))))
  const limited={...profiles[0],maxTokensPerSession:3000}
  const settle=reserveLocal(root,limited,[{role:'user',content:'A'}])
  assert.throws(()=>reserveLocal(root,limited,[{role:'user',content:'B'}]))
  settle()
  assert.throws(()=>settle())
  const done=final()
  run({...task,ids:['one'],mode:'sequential'},[limited,...profiles.slice(1)])
  const result=await done
  assert.equal(result.status,'failed')
  assert.equal(result.error,'BUDGET')
  assert.equal(result.answer,'')
})

test('W11 local allowance renews settled usage only, resists clock reversal',t=>{
  const {root,run}=setup(t,{})
  const bot={...profiles[0],maxTokensPerSession:3000}
  const reserve=()=>reserveLocal(root,bot,[])
  const now=Date.now()
  const clock=t.mock.method(Date,'now',()=>now)
  reserve()()
  assert.deepEqual(runUsage(),{scope:'day-'+Math.floor(now/86400000),limit:3000,used:2050,held:0,remaining:950})
  function runUsage(){return run({op:'usage',id:bot.id},[bot])}
  assert.throws(reserve)
  clock.mock.mockImplementation(()=>now-1)
  assert.throws(runUsage,/BUDGET/)
  clock.mock.mockImplementation(()=>now+86400000)
  assert.equal(runUsage().used,0)
  reserve()
  clock.mock.mockImplementation(()=>now+2*86400000)
  assert.equal(runUsage().held,2050)
  assert.throws(reserve)
  clock.mock.mockImplementation(()=>now-86400000)
  assert.throws(reserve)
})

for(const n of [1,2,4,8,16])test('W11 schedules '+n+' assigned agents with bounded synthetic dispatch',async t=>{
  const bots=Array.from({length:n},(_,i)=>({...profiles[0],id:'agent'+i,name:'agent'+i,model:'model'+i}))
  const ids=bots.map(b=>b.id)
  const assignments=Object.fromEntries(ids.map(id=>[id,'Inspect part for '+id]))
  const calls=[]
  let concurrent=0,peak=0
  const {run,final,restart}=setup(t,{async generate({model,messages}){
    calls.push({model,payload:JSON.parse(messages[1].content)})
    peak=Math.max(peak,++concurrent)
    await new Promise(resolve=>setImmediate(resolve))
    concurrent--
    return 'Result for '+model
  }})
  const done=final()
  const strategy=n===1?'quick':'team'
  const initial=run({...task,ids,lead:ids[0],strategy,assignments,concurrency:n===4?1:2},bots)
  assert.equal(initial.scheduled,n)
  assert.equal(initial.steps.length,n===1?1:n+1)
  const result=await done
  assert.equal(result.status,'done')
  assert.equal(result.answer,'Result for model0')
  assert.equal(peak,result.concurrency)
  assert.ok(peak>=1&&peak<=(n===4?1:2))
  assert.equal(calls.length,initial.steps.length)
  for(let i=0;i<n;i++){
    assert.deepEqual(calls[i],{model:bots[i].model,payload:{task:task.task,assignment:assignments[ids[i]]}})
    assert.equal(result.steps[i].botId,ids[i])
    assert.ok(result.steps[i].elapsedMs>=0)
  }
  assert.deepEqual(restart(),result)
  t.diagnostic(JSON.stringify({scheduled:n,syntheticCalls:calls.length,peak,elapsedMs:result.elapsedMs}))
})

test('W11 council isolates candidates then compares disagreements and reconciles using only published answers',async t=>{
  const calls=[]
  const replies=['A costs 5','A costs 7','Conflicting prices. No evidence.','Price unknown. Request receipts.']
  const {run,final,restart}=setup(t,{async generate({model,messages}){
    calls.push({model,system:messages[0].content,input:messages[1].content})
    return replies[calls.length-1]
  }})
  const done=final()
  run({...task,ids:['one','two'],lead:'three',strategy:'council',assignments:{one:'Use first offer',two:'Use second offer'}})
  const result=await done
  assert.deepEqual(result.steps.map(s=>s.phase),['candidate','candidate','critique','reconciliation'])
  assert.deepEqual(calls.map(c=>c.model),['model-one','model-two','model-three','model-three'])
  assert.equal(JSON.parse(calls[0].input).assignment,'Use first offer')
  assert.equal(JSON.parse(calls[1].input).assignment,'Use second offer')
  for(let i=2;i<=3;i++){
    assert.deepEqual(JSON.parse(calls[i].input).answers.map(a=>a.text),replies.slice(0,i))
    assert.doesNotMatch(calls[i].input,/private-|offer/)
  }
  assert.match(calls[2].system,/contradictions/)
  assert.match(calls[3].system,/unresolved disagreements/)
  assert.equal(result.answer,replies[3])
  assert.deepEqual(restart(),result)
})

test('W11 rejects inconsistent modes, unselected assignments and oversized schedules before dispatch',t=>{
  const {run}=setup(t,{})
  const many=Array.from({length:17},(_,i)=>({...profiles[0],id:'id'+i}))
  assert.throws(()=>run({...task,ids:many.map(b=>b.id),lead:'id0'},many))
  for(const invalid of [{strategy:'quick'},{strategy:'council',ids:['one']},{strategy:'other'},
    {assignments:{outside:'other'}},{assignments:{one:'x'.repeat(4097)}},{concurrency:3}])
    assert.throws(()=>run({...task,...invalid}))
  assert.equal(run({op:'status'}).status,'idle')
})

test('W11 abrupt owner exit retains holds, interrupts outstanding work and never repeats completed steps',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-team-cut-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}))
  // Exit from the second generation without calling close or signalling success.
  const program=[
    "import {openTeam} from './packages/teams/desktop.mjs'",
    "let calls=0",
    "const owner=openTeam(process.argv[1],()=>{},{async generate(){if(++calls===2)process.exit(73);return 'completed'}})",
    "owner.run(JSON.parse(process.argv[2]),JSON.parse(process.argv[3]))"
  ].join('\n')
  const cut=spawnSync(process.execPath,['--input-type=module','-e',program,root,
    JSON.stringify({...task,mode:'sequential'}),JSON.stringify(profiles)],{windowsHide:true,timeout:30000})
  assert.equal(cut.status,73,cut.stderr.toString())
  let replay=0
  for(let i=0;i<2;i++){
    const team=openTeam(root,()=>{},{async generate(){replay++;return 'unexpected'}})
    try{
      const result=team.run({op:'status'})
      assert.equal(result.status,'interrupted')
      assert.equal(result.running,false)
      assert.equal(result.answer,'')
      assert.deepEqual(result.steps.map(row=>row.status),['done','interrupted','interrupted','interrupted'])
      assert.equal(result.steps[0].text,'completed')
    }finally{team.close()}
  }
  assert.equal(replay,0)
  const db=new DatabaseSync(join(root,'local-budgets.sqlite'),{readOnly:true})
  try{
    assert.deepEqual(db.prepare('SELECT status FROM team_holds ORDER BY rowid').all().map(r=>r.status),['settled','held'])
  }finally{db.close()}
})

test('W11 user-saved workflow survives restart without restoring grants, output or starting work',async t=>{
  let calls=0
  const {final,run,restart}=setup(t,{async generate(){calls++;return 'private result'}})
  const done=final()
  const assignments={one:'Inspect dates'}
  const {id}=run({...task,assignments})
  assert.throws(()=>run({op:'save',id,title:'Early'}))
  await done
  run({op:'save',id,title:'Daily desk'})
  restart()
  assert.equal(run({op:'saved'})[0].title,'Daily desk')
  const plan=run({op:'restore',id})
  assert.deepEqual(plan,{ids:task.ids,lead:task.lead,strategy:'team',task:task.task,mode:task.mode,assignments})
  assert.equal(calls,4)
  assert.throws(()=>run({op:'restore',id},profiles.map(p=>({...p,model:'replacement'}))))
  for(const patch of [{disabled:true},{enabled:false},{disconnected:true}]){
    assert.throws(()=>run({op:'restore',id},profiles.map((p,i)=>i?p:{...p,...patch})))
  }
  assert.throws(()=>run({op:'restore',id},[...profiles,profiles[0]]))
  run({op:'forget',id})
  assert.throws(()=>run({op:'restore',id}))
  assert.equal(run({op:'status',id}).answer,'private result')
})

test('a correction during synthesis reruns only one specialist and all dependent work',async t=>{
  const calls=[]
  let ready
  const reviewing=new Promise(resolve=>{ready=resolve})
  const {run,final}=setup(t,{async generate({model,messages,signal}){
    calls.push({model,messages,signal})
    if(calls.length===4){
      ready()
      return new Promise(resolve=>signal.addEventListener('abort',()=>resolve('stale synthesis')))
    }
    return 'reply '+calls.length
  }})
  const done=final()
  const {id,revision}=run({...task,lead:'one',mode:'sequential'})
  await reviewing
  const correction={op:'correct',id,revision,index:1,focus:'Change date to Sunday'}
  run(correction)
  assert.throws(()=>run(correction))
  const state=await done
  assert.equal(calls.length,6)
  assert.equal(calls[3].signal.aborted,true)
  assert.match(JSON.stringify(calls[4].messages),/Sunday/)
  assert.doesNotMatch(JSON.stringify(calls[5].messages),/reply 2|reply 5|stale synthesis|Sunday/)
  assert.deepEqual(state.steps.map(s=>s.text),['reply 1','reply 5','reply 3','reply 6'])
})
test('resumption requires matching configuration and cannot repeat completed local work',async t=>{
  let n=0
  const {run,final,restart}=setup(t,{async generate(){if(++n===2)throw Error('stopped');return 'reply '+n}})
  let done=final()
  run({...task,mode:'sequential'})
  const {id,revision}=await done
  restart()
  const resume={op:'resume',id,revision}
  assert.throws(()=>run(resume,profiles.map(b=>({...b,model:'new'}))))
  done=final()
  run(resume)
  assert.throws(()=>run(resume))
  const result=await done
  assert.equal(result.steps[0].text,'reply 1')
  assert.equal(result.answer,'reply 5')
  assert.equal(n,5)
})

test('a failed correction write leaves the original dispatch and revision intact',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-team-write-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}))
  openTeam(root).close()
  const db=new DatabaseSync(join(root,'team-jobs.sqlite'))
  try{
    db.exec(`CREATE TRIGGER refuse_correction BEFORE UPDATE ON jobs
      WHEN json_extract(new.payload,'$.revision')=2 BEGIN SELECT raise(ABORT,'write refused'); END`)
  }finally{db.close()}
  const calls=[]
  let finish
  const done=new Promise(resolve=>{finish=resolve})
  const team=openTeam(root,state=>{if(!state.running)finish(state)},{
    generate:({signal})=>new Promise(resolve=>calls.push({signal,resolve}))
  })
  try{
    const {id,revision}=team.run({...task,strategy:'quick',ids:['one']},profiles)
    await new Promise(resolve=>setImmediate(resolve))
    assert.throws(()=>team.run({op:'correct',id,revision,index:0,focus:'new focus'},profiles),/write refused/)
    assert.equal(calls[0].signal.aborted,false)
    calls[0].resolve('original')
    const result=await done
    assert.equal(result.revision,revision)
    assert.equal(result.answer,'original')
    assert.equal(result.steps[0].assignment,'')
    assert.equal(calls.length,1)
  }finally{team.close()}
})

test('resume rejects stale stops and late replies while retaining previous reservations',async t=>{
  const calls=[]
  const {run,final,restart}=setup(t,{generate:({signal})=>new Promise(resolve=>calls.push({signal,resolve}))})
  const {id,revision}=run({...task,strategy:'quick',ids:['one']})
  await new Promise(resolve=>setImmediate(resolve))
  const stop={op:'stop',id,revision}
  const cancelled=run(stop)
  const done=final()
  const resumed=run({op:'resume',id,revision})
  assert.throws(()=>run(stop),/STALE/)
  assert.throws(()=>run({...stop,id:'other',revision:resumed.revision}),/STALE/)
  calls[0].resolve('late')
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls[1].signal.aborted,false)
  calls[1].resolve('current')
  const result=await done
  assert.equal(result.answer,'current')
  assert.ok(result.elapsedMs>=cancelled.elapsedMs)
  assert.equal(result.steps[0].budget,2*cancelled.steps[0].budget)
  const usage=run({op:'usage',id:'one'})
  assert.equal(usage.held,cancelled.steps[0].budget)
  assert.equal(usage.used,result.steps[0].budget)
  assert.deepEqual(restart(),result)
})

test('W11 binds drafts, retries and workflows to the reviewed membership revision',async t=>{
  let calls=0
  const {run,final,restart}=setup(t,{async generate(){return 'response '+(++calls)}})
  const draft={op:'rosterSave',title:'Review',ids:task.ids,lead:'two',paused:['three']}
  const {id,revision}=run(draft)
  const roster={id,revision}
  const start={...task,ids:['one'],roster}
  assert.throws(()=>run({...start,lead:'three'}))
  assert.throws(()=>run({...start,ids:['three']}))
  const complete=final()
  const saved=run(start)
  assert.throws(()=>run({...draft,id,revision}))
  await complete
  run({op:'save',id:saved.id,title:'Weekly'})
  assert.deepEqual(run({op:'restore',id:saved.id}).roster,roster)
  const interrupted=run(start)
  run({op:'stop'})
  restart()
  run({...draft,id,revision,paused:['one']})
  assert.throws(()=>run(start))
  assert.throws(()=>run({op:'restore',id:saved.id}))
  assert.throws(()=>run({op:'resume',id:interrupted.id,revision:1}))
  assert.equal(calls,2)
})

test('W11 releases only the selected correction to Council, never to siblings or saved workflow grants',async t=>{
  const calls=[]
  const {run,final,restart}=setup(t,{async generate({messages}){
    calls.push(JSON.parse(messages.at(-1).content))
    return 'independent answer'
  }})
  const {id,revision}=run({...task,lead:'one',strategy:'council',assignments:{one:'private A',two:'private B',three:'private C'}})
  const command={op:'correct',id,revision,index:1,focus:'Sunday'}
  assert.throws(()=>run({...command,shareWithLead:'true'}))
  run({...command,shareWithLead:true})
  run({op:'stop'})
  restart()
  const done=final()
  run({op:'resume',id,revision:2})
  assert.equal((await done).status,'done')
  assert.equal(calls.length,5)
  for(const i of [0,2])assert.doesNotMatch(JSON.stringify(calls[i]),/Sunday/)
  for(const i of [3,4]){
    assert.deepEqual(calls[i].userUpdates,[{index:1,requirement:'Sunday'}])
    assert.doesNotMatch(JSON.stringify(calls[i]),/private/)
  }
  run({op:'save',id,title:'Recheck'})
  assert.doesNotMatch(JSON.stringify(run({op:'restore',id})),/shareWithLead|userUpdates/)
})

test('W11 a private message cannot reach a different reviewer, workflow or later run',async t=>{
  const calls=[]
  const {run,final,restart}=setup(t,{async generate({messages}){calls.push(messages);return 'ack'}})
  const {id,revision}=run({op:'rosterSave',title:'Design',ids:task.ids,lead:'two',paused:[]})
  const roster={id,revision}
  const {seq}=run({...roster,op:'messagePost',text:'indigo canary',recipients:['one']})
  restart()
  const start={...task,roster,ids:['one'],contextSeqs:[seq]}
  assert.throws(()=>run(start))
  assert.throws(()=>run({...start,ids:['one','two'],lead:'one'}))
  assert.throws(()=>run({...start,roster:undefined}))
  const first=final()
  run({...start,strategy:'quick',lead:'one'})
  const result=await first
  assert.equal(calls.length,1)
  assert.match(JSON.stringify(calls[0]),/indigo canary/)
  assert.throws(()=>run({op:'save',id:result.id,title:'copy'}))
  const second=final()
  run({...start,contextSeqs:[]})
  await second
  assert.doesNotMatch(JSON.stringify(calls.slice(1)),/indigo canary/)
})

for(const strategy of ['team','council'])test('W11 '+strategy+' receives independent invoice arithmetic only during final synthesis',async t=>{
  const prompts=[]
  const {run,final}=setup(t,{async generate({messages}){
    prompts.push(messages[0].content)
    return '62 units'
  }})
  const done=final()
  run({...task,strategy,mode:'sequential',task:'Invoice lines: 17 and 25 units. A memo claims 45 units.'})
  const state=await done
  assert.equal(state.answer,'62 units')
  assert.ok(prompts.slice(0,-1).every(x=>!x.includes('Independent invoice sum')))
  assert.match(prompts.at(-1),/Independent invoice sum: 17 \+ 25 = 42 units/)
})

test('W11 a restored arithmetic change never reasserts the old task sum',async t=>{
  const prompts=[]
  const {run,final}=setup(t,{async generate({messages}){
    prompts.push(messages[0].content)
    return '43 units'
  }})
  const finished=final()
  const start={...task,strategy:'council',mode:'sequential',task:'Invoice lines: 17 and 25 units.'}
  const {id,revision}=run(start)
  run({op:'correct',id,revision,index:1,focus:'Use 26 instead of 25',shareWithLead:true})
  await finished
  run({op:'save',id,title:'Corrected'})
  const restored=run({op:'restore',id})
  assert.equal(restored.assignments.two,'Use 26 instead of 25')
  const next=final()
  run({...start,assignments:restored.assignments})
  await next
  assert.ok(prompts.every(x=>!x.includes('Independent invoice sum')))
})

test('W11 desktop daily caps survive reopen and include direct, delegated and old route holds',async t=>{
  let calls=0
  const {root,run,restart,final}=setup(t,{async generate(){calls++;return 'local answer'}})
  const a=profiles[0],b=profiles[1]
  const policy=(id=a.id)=>run({op:'allowance',id})
  const set=(limit,revision=0)=>run({op:'setAllowance',id:a.id,revision,limit})
  assert.deepEqual(policy(),{limit:2000000,maximum:2000000,revision:0})
  for(const invalid of [2000001,1.2,-1,'42',null])assert.throws(()=>set(invalid))
  assert.deepEqual(set(3000),{limit:3000,maximum:2000000,revision:1})
  const settle=reserveLocal(root,{...a,model:'prior'},[])
  assert.equal(settle.units,2050)
  assert.throws(()=>set(0,0),{code:'STALE'})
  assert.throws(()=>reserveLocal(root,a,[]),{code:'BUDGET'})
  const done=final()
  run({...task,ids:[a.id],mode:'sequential'})
  assert.equal((await done).error,'BUDGET')
  assert.equal(calls,0)
  restart()
  assert.equal(policy().limit,3000)
  assert.equal(policy(b.id).limit,2000000)
  assert.equal(run({op:'usage',id:a.id}).held,2050)
  assert.equal(set(0,1).limit,0)
  settle()
  assert.throws(()=>reserveLocal(root,a,[]),{code:'BUDGET'})
  reserveLocal(root,b,[])()
  assert.equal(set(5000,2).limit,5000)
  assert.equal(run({op:'usage',id:a.id}).remaining,2950)
  assert.throws(()=>reserveLocal(root,{...a,maxTokensPerSession:2500},[]),{code:'BUDGET'})
  reserveLocal(root,a,[])()
  assert.equal(run({op:'usage',id:a.id}).remaining,900)
})
