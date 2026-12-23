import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const window={}
runInNewContext(readFileSync(new URL('../packages/report/planner.js',import.meta.url),'utf8'),{window})
const bots=['ze','researcher','secretary','data-analyst','evidence-verifier'].map((id,i)=>({id,model:'tiny',template:id,disconnected:i===4}))
test('Smart suggests scoped division of work in both languages without dispatch or unavailable models',()=>{
  for(const task of ['Research university costs and schedule deadlines','بحث جامعات ومواعيد وتكلفة']){
    const plan=window.proposeTeam(bots,task,'smart',task.startsWith('ب'))
    assert.equal(plan.strategy,'team')
    assert.deepEqual([...plan.ids],['researcher','data-analyst','secretary'])
    assert.equal(plan.lead,'ze')
    assert.equal(new Set(Object.values(plan.assignments)).size,3)
  }
  assert.equal(window.proposeTeam([bots[0],{id:'local',model:'tiny',name:'Translator'}],'Translate this text').lead,'local')
  assert.equal(window.proposeTeam(bots,'Hello').strategy,'quick')
  assert.equal(window.proposeTeam(bots,'Review contradictory evidence').strategy,'council')
  assert.equal(window.proposeTeam(bots,'Calculate total','quick').lead,'data-analyst')
  assert.equal(window.proposeTeam(bots,' '),null)
})

test('Only generated focus combinations preserve common-task verification',()=>{
  const suggest=window.proposeTeam
  for(const ar of [false,true])for(const mode of ['quick','team','council']){
    const proposal=suggest(bots,'Calculate the total using only evidence. Review the contradiction.',mode,ar)
    const steps=Object.values(proposal.assignments).map(assignment=>({assignment}))
    assert.ok(suggest.taskOnly(steps))
    assert.equal(suggest.taskOnly([...steps,{assignment:'Use 26 instead'}]),false)
    assert.equal(suggest.taskOnly([{...steps[0],corrected:true}]),false)
  }
})
