// W11.desktop fixtures. Exercise the local owner with isolated synthetic adapters.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once,EventEmitter} from 'node:events'
import {openTeam} from '../packages/teams/desktop.mjs'

const bots=['first','second','lead','four','five'].map(id=>({id,name:id,instructions:'persona-'+id,
  provider:'ollama',model:'model-'+id}))
const task={op:'start',ids:['first','second'],lead:'lead',mode:'sequential',strategy:'autopilot',
  task:'Prepare a comparison',assignments:{first:'private-one',second:'private-two'}}
const research={...task,strategy:'research',sources:['Price: SAR 10','Price: SAR 12','Stock = yes']}
function setup(t,generate){
  const root=mkdtempSync(join(tmpdir(),'ze-modes-'))
  const events=new EventEmitter(),calls=[]
  const open=()=>openTeam(root,state=>{if(!state.running)events.emit('end',state)},
    {generate(args){calls.push(args);return generate(calls.length,args)}})
  let team=open()
  t.after(()=>{team.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  return {calls,run:(command,profiles=bots)=>team.run(command,profiles),
    final:()=>once(events,'end').then(([state])=>state),
    restart(){team.close();team=open();return team.run({op:'status'})}}
}
test('W11 research uses numbered originals only, compares conflicting values and isolates member focus',async t=>{
  const quotes=['[1] Price: SAR 10','[2] Price: SAR 12']
  const bad='[1] Price: SAR 999\n[99] Invented\nSee https://invalid.example'
  const f=setup(t,n=>[quotes[0]+'\n'+bad,quotes[1],quotes.join('\n'),[...quotes,bad].join('\n')][n-1])
  const done=f.final(),sources=[...research.sources]
  f.run({...research,sources})
  sources[0]='Changed'
  const result=await done
  assert.equal(result.status,'done')
  assert.deepEqual(result.steps.map(s=>s.phase),['evidence','evidence','comparison','researchSummary'])
  assert.ok(result.steps.every(s=>s.budget>0))
  assert.deepEqual(result.sources,research.sources)
  assert.equal(result.answer,quotes.join('\n'))
  assert.deepEqual(result.research,{references:[1,2],gaps:[3],contradictions:[[1,2]],rejected:6})
  assert.doesNotMatch(JSON.stringify(result),/999|Invented|invalid\.example/)
  assert.deepEqual(f.calls.map(c=>c.model),['model-first','model-second','model-lead','model-lead'])
  for(const [i,c] of f.calls.entries()){
    const text=c.messages[1].content
    assert.match(text,/\[1\] Price: SAR 10/)
    assert.doesNotMatch(text,/999|Invented|persona-/)
    if(i!==0)assert.doesNotMatch(text,/private-one/)
    if(i!==1)assert.doesNotMatch(text,/private-two/)
  }
  assert.deepEqual(f.restart(),result)
  f.run({op:'save',id:result.id,title:'Reviewed'})
  const restored=f.run({op:'restore',id:result.id})
  assert.deepEqual(restored.sources,research.sources)
  assert.equal(restored.strategy,'research')
  assert.equal(f.calls.length,4)
})
test('W11 rejects malformed excerpts, schedules and extra members before reserving',t=>{
  const f=setup(t,()=>assert.fail('unexpected dispatch'))
  for(const sources of [undefined,[],['one'],Array(7).fill('x'),['one',null],['one','  '],
    ['one','a'.repeat(513)],['one','password=private'],['a\nb','c']])
    assert.throws(()=>f.run({...research,sources}))
  for(const config of [research,task]){
    assert.throws(()=>f.run({...config,ids:bots.map(b=>b.id)}))
    assert.throws(()=>f.run({...config,schedule:'daily'}))
    assert.throws(()=>f.run(config,bots.map(b=>({...b,disconnected:true}))))
  }
  assert.throws(()=>f.run({...task,sources:research.sources}))
  assert.deepEqual(f.run({op:'history'}),[])
})
test('W11 research leaves no unsupported answer after invented final citations',async t=>{
  const f=setup(t,n=>n===3?'[5] invented\n[1] only part':'[1] سعر المنتج: ١٢')
  const done=f.final()
  f.run({...research,sources:['سعر المنتج: ١٢','سعر المنتج: ١٥'],ids:['first'],assignments:{}})
  const result=await done
  assert.equal(result.answer,'')
  assert.deepEqual(result.research,{references:[],gaps:[1,2],contradictions:[[1,2]],rejected:2})
  assert.doesNotMatch(JSON.stringify(f.restart()),/invented|only part/)
})
test('W11 autopilot four contributors wait for the plan and complete before the lead check',async t=>{
  const gate=Promise.withResolvers()
  const f=setup(t,n=>n===1?gate.promise:'result-'+n)
  const done=f.final()
  f.run({...task,mode:'parallel',ids:['first','second','four','five']})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.calls.length,1)
  gate.resolve('approved outline')
  const result=await done
  assert.equal(result.status,'done')
  assert.equal(result.answer,'result-7')
  assert.equal(f.calls.length,7)
  for(const c of f.calls.slice(1,5))assert.match(c.messages[1].content,/approved outline/)
  for(let n=2;n<=5;n++)assert.match(f.calls[5].messages[1].content,new RegExp('result-'+n))
})
test('W11 autopilot plans first, drafts independently, checks and revises without activating work',async t=>{
  const f=setup(t,n=>['Outline','Draft A','Draft B','Check output','Final draft'][n-1])
  const done=f.final()
  f.run(task)
  const result=await done
  assert.equal(result.status,'done')
  assert.equal(result.answer,'Final draft')
  assert.deepEqual(result.steps.map(s=>s.phase),['draft','draft','plan','check','revision'])
  assert.deepEqual(f.calls.map(c=>c.model),['model-lead','model-first','model-second','model-lead','model-lead'])
  const messages=f.calls.map(c=>c.messages[1].content)
  for(const index of [0,3,4])assert.doesNotMatch(messages[index],/private-|persona-/)
  assert.match(messages[1],/private-one/)
  assert.match(messages[2],/private-two/)
  for(const index of [1,2]){
    assert.match(messages[index],/Outline/)
    assert.doesNotMatch(messages[index],/Draft A|Draft B|persona-lead/)
  }
  assert.match(messages[3],/Draft A/)
  assert.match(messages[4],/Check output/)
  assert.deepEqual(f.restart(),result)
  f.run({op:'save',id:result.id,title:'Draft'})
  assert.deepEqual(f.run({op:'restore',id:result.id}).ids,task.ids)
  assert.equal(f.calls.length,5)
})
test('W11 correcting a draft in flight discards downstream checks and never forwards private changes',async t=>{
  let release
  const ready=Promise.withResolvers()
  const f=setup(t,n=>{
    if(n===4)return new Promise(resolve=>{release=resolve;ready.resolve()})
    return 'answer-'+n
  })
  const done=f.final()
  const {id,revision}=f.run(task)
  await ready.promise
  f.run({op:'correct',id,revision,index:0,focus:'private-update',shareWithLead:false})
  assert.ok(f.calls[3].signal.aborted)
  release('stale-check')
  const result=await done
  assert.equal(result.answer,'answer-7')
  assert.equal(result.steps[2].text,'answer-1')
  assert.equal(result.steps[1].text,'answer-3')
  assert.match(f.calls[4].messages[1].content,/private-update/)
  for(const call of f.calls.slice(5))assert.doesNotMatch(call.messages[1].content,/private-update|answer-2|answer-5|stale-check/)
  assert.throws(()=>f.run({op:'save',id,title:'private'}))
})
for(const config of [task,research])test('W11 '+config.strategy+' stops late output and refuses an exhausted lead',async t=>{
  const pending=Promise.withResolvers()
  const f=setup(t,()=>pending.promise)
  const {id,revision}=f.run(config)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(f.run({op:'stop',id,revision}).status,'cancelled')
  pending.resolve('stale')
  await new Promise(resolve=>setImmediate(resolve))
  const stopped=f.restart()
  assert.equal(stopped.answer,'')
  assert.ok(f.calls[0].signal.aborted)
  const done=f.final()
  f.run({op:'resume',id,revision},bots.map(b=>b.id==='lead'?{...b,maxTokensPerSession:1}:b))
  const failed=await done
  assert.equal(failed.error,'BUDGET')
  assert.equal(failed.answer,'')
})
