import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once,EventEmitter} from 'node:events'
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
  assert.equal(peak,mode==='parallel'?2:1)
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
  run(task)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.length,2)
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
  const {root}=setup(t,{})
  const bot={...profiles[0],maxTokensPerSession:3000}
  const reserve=()=>reserveLocal(root,bot,[])
  const now=Date.now()
  const clock=t.mock.method(Date,'now',()=>now)
  reserve()()
  assert.throws(reserve)
  clock.mock.mockImplementation(()=>now+86400000)
  reserve()
  clock.mock.mockImplementation(()=>now+2*86400000)
  assert.throws(reserve)
  clock.mock.mockImplementation(()=>now-86400000)
  assert.throws(reserve)
})
