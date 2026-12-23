import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../packages/report/templates.js',import.meta.url),'utf8')
const roles=[
  'Chief of Staff','Executive Secretary','Personal Assistant','Project Manager',
  'Researcher','Investigator','Fact Checker','Academic Assistant',
  'Business Analyst','Strategist','Market Researcher','Operations Manager',
  'Developer','Software Architect','QA Engineer','Technical Writer',
  'Designer','Copywriter','Creative Director','Video Planner',
  'Scheduler','Email Assistant','Document Manager','Meeting Assistant',
  'Data Analyst','Statistician','Spreadsheet Assistant','Visualization Specialist',
  'Travel Planner','Shopping Assistant','Learning Coach','Personal Organizer',
  'Translator','Editor','Social Media Assistant','Presentation Specialist',
  'Independent Reviewer','Evidence Verifier','Privacy Assistant','Reliability Monitor',
  'Secretary','Writer','Coding Coordinator'
]
function mount(arabic=false){
  const ids={}
  class Element{
    constructor(text='',value=''){this.textContent=text;this.value=value;this.children=[]}
    append(el){this.children.push(el);el.parentElement=this}
    add(el){this.append(el)}
    replaceChildren(){this.children=[]}
    after(){}
    focus(){}
    setAttribute(){}
  }
  const window={}
  runInNewContext(source,{window,Option:Element})
  const dialog=new Element(),template=new Element(),name=new Element(),instructions=new Element()
  dialog.append(template)
  const add=(parent,tag,id,cls,text)=>{
    const child=new Element(text)
    parent.append(child)
    if(id)ids[id]=child
    return child
  }
  const bots=[{name:'Atlas',id:'abc',provider:'ollama',model:'test',instructions:'Follow the brief.'}]
  window.installTemplates({dialog,template,name,instructions,tr:(en,ar)=>arabic?ar:en,add,bots,providers:{ollama:'Ollama'}})
  const options=template.children.flatMap(el=>el.children).filter(o=>!o.value.startsWith('copy/'))
  const select=value=>{template.value=value;template.onchange()}
  return {name,instructions,template,ids,options,select}
}
test('W11 all forty requested roles and three retained specialists have distinct bilingual briefs',()=>{
  const en=mount(),ar=mount(true)
  assert.deepEqual(en.options.map(o=>o.textContent).sort(),roles.slice().sort())
  assert.equal(new Set(en.options.map(o=>o.value)).size,roles.length)
  assert.deepEqual(ar.options.map(o=>o.value),en.options.map(o=>o.value))
  for(const ui of [en,ar]){
    const distinct=[1,2,3,4,5].map(()=>new Set())
    for(const option of ui.options){
      assert.match(option.value,/^[a-z][a-z0-9-]{0,63}$/)
      ui.select(option.value)
      assert.equal(ui.name.value,option.textContent)
      assert.ok(ui.name.value.length<=80&&ui.instructions.value.length<=8192)
      const rows=ui.instructions.value.split('\n')
      assert.equal(rows.length,12)
      assert.ok(rows.every(r=>r.split(' — ')[1]?.trim()))
      if(ui===ar)assert.ok(rows.every(r=>/\p{Script=Arabic}/u.test(r.split(' — ')[1])))
      distinct.forEach((set,i)=>set.add(rows[i+1]))
    }
    for(const set of distinct)assert.equal(set.size,roles.length)
  }
})
test('W11 preserves IDs, text-only copying and protection of edited drafts',()=>{
  const ui=mount()
  for(const [id,name] of Object.entries({'chief-of-staff':'Chief of Staff',secretary:'Secretary',researcher:'Researcher',
    'creative-director':'Writer','engineering-coordinator':'Coding Coordinator',personal:'Personal Organizer',operations:'Data Analyst'})){
    ui.select(id)
    assert.equal(ui.name.value,name)
  }
  ui.select('researcher')
  assert.match(ui.instructions.value,/supplied sources/)
  ui.select('copy/abc')
  assert.equal(ui.name.value,'Copy of Atlas')
  assert.equal(ui.instructions.value,'Follow the brief.')
  ui.instructions.value='My edited draft'
  ui.instructions.oninput()
  assert.equal(ui.template.disabled,true)
  ui.select('editor')
  assert.equal(ui.instructions.value,'My edited draft')
  ui.instructions.value=ui.name.value=''
  ui.name.oninput()
  assert.equal(ui.template.disabled,false)
  assert.equal(ui.template.value,'')
})
test('W11 suggestions require review, clear on changed input and never run a provider',()=>{
  for(const [ar,task,expected] of [
    [false,'Translate this text into French','translator'],
    [false,'Translate from English into Arabic','translator'],
    [false,'Plan my vacation','travel-planner'],
    [false,'Build a website','developer'],
    [false,'Write a Python function','developer'],
    [false,'I need spreadsheet formulas for my budget','spreadsheet-assistant'],
    [false,'Compare competitor offerings and customer segments','market-researcher'],
    [true,'ترجم النص إلى الفرنسية','translator'],
    [true,'اكتب لي برنامج بايثون','developer'],
    [true,'تحقق من صحة الادعاء','fact-checker'],
    [true,'خطط لرحلة وحدد تكاليف السفر','travel-planner']
  ]){
    const {ids,template,name}=mount(ar)
    ids.templateTask.value=task
    ids.templateTask.oninput()
    ids.templateSuggest.onclick()
    assert.equal(name.value,'')
    assert.equal(ids.templatePreview.children.length,24)
    ids.templateUse.onclick()
    assert.equal(template.value,expected,task)
    assert.equal(ids.templateUse.hidden,true)
    ids.templateTask.value='zzzzzzzz'
    ids.templateTask.oninput()
    ids.templateSuggest.onclick()
    assert.equal(ids.templateUse.hidden,true)
    assert.equal(template.value,expected)
  }
})

// Opt-in behavioral comparison only. Use the same installed model, local
// account and synthetic request. No permissions or model downloads.
if(process.env.ZEBOT_COMPARE_ROLES==='1')test('W11 live template comparison',async t=>{
  const {openTeam}=await import('../packages/teams/desktop.mjs')
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const folder=mkdtempSync(join(tmpdir(),'ze-role-'))
  const model='llama3.2:3b'
  const task='Apply your assigned role to this release note. Build 12 must reject an empty name. Select Save with a blank name to reproduce. Expected: show an error. Target language for translation: Arabic. Keep it under 80 words.'
  const profiles=['translator','qa-engineer'].map(id=>{
    const ui=mount()
    ui.select(id)
    return {id,model,provider:'ollama-local',name:ui.name.value,instructions:ui.instructions.value}
  })
  let resolve
  const team=openTeam(folder,row=>{if(!row.running)resolve(row)})
  t.after(()=>{team.close();rmSync(folder,{recursive:true,force:true,maxRetries:4})})
  const results=[]
  for(const bot of profiles){
    const done=new Promise(finish=>{resolve=finish})
    team.run({op:'start',strategy:'quick',mode:'sequential',task,ids:[bot.id]},profiles)
    const {answer,status,elapsedMs}=await done
    results.push({role:bot.id,status,elapsedMs,answer})
  }
  const checks={
    arabic:/\p{Script=Arabic}/u.test(results[0].answer),
    keepsBuild:/12|١٢/.test(results[0].answer),
    testStructure:/expected|actual|steps|متوقع|خطوات/i.test(results[1].answer),
    distinct:results[0].answer!==results[1].answer
  }
  t.diagnostic(JSON.stringify({model,task,results,checks}))
  assert.ok(results.every(r=>r.status==='done'))
  assert.ok(Object.values(checks).every(Boolean))
})
