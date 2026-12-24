// Adapt W11.templates.test.mjs renderer isolation and synthetic controls.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../packages/report/studio.js',import.meta.url),'utf8')
const settle=()=>new Promise(resolve=>setImmediate(resolve))
const prior={items:[{text:'Earlier note',id:'A',revision:1,scope:'bot',expires:Date.now()+86400000}],continuity:'separate'}
const empty={items:[],continuity:'separate'}
function mount(memory){
  const ids={}
  class Element extends EventTarget {
    constructor(text='',value=''){
      super()
      this.textContent=text
      this.value=value
      this.children=[]
      this.dataset={}
      this.validity={valid:true}
      this.isConnected=true
    }
    get childElementCount(){return this.children.length}
    append(el){this.children.push(el);if(typeof el==='object')el.parentElement=this}
    add(el){this.append(el)}
    replaceChildren(){this.children=[]}
    before(){}
    focus(){}
    setAttribute(){}
    querySelector(){return this}
    querySelectorAll(){return []}
  }
  const window=new Element(),document=new Element(),dialog=new Element()
  document.documentElement={lang:'en'}
  dialog.open=true
  runInNewContext(source,{window,document,Option:Element,setTimeout:()=>1,clearTimeout(){}})
  function add(parent,tag,id,cls,text){
    const el=new Element(text)
    if(id)ids[id]=el
    parent.append(el)
    return el
  }
  function button(parent,id,click,cls,text){
    const el=add(parent,'button',id,cls,text)
    el.click=click
    if(cls)ids[cls]=el
    return el
  }
  window.installStudio({dialog,chat:new Element(),sidebar:new Element(),modal(){},api:{memory},
    field:(label,tag,id)=>add(new Element(),tag,id),button,add,tr:en=>en,
    getState:()=>({current:{id:'chat',bot:{name:'Ze'}}})})
  ids.chatMemory.click()
  return {ids,visibility(state){
    document.visibilityState=state
    document.dispatchEvent(new Event('visibilitychange'))
  }}
}
test('W12 failed profile verification blocks writes and false empty results until refresh',async()=>{
  let reads=0
  const {ids}=mount(async()=>{if(++reads===1)throw Error('profile refused');return empty})
  await settle()
  assert.match(ids.memoryStatus.textContent,/deletion record/)
  ids.memoryText.value='Draft'
  ids.memoryText.oninput()
  ids.memorySearch.oninput()
  assert.equal(ids.memoryItems.childElementCount,0)
  assert.ok(ids.memorySave.disabled&&ids.memorySearch.disabled)
  await ids.memorySave.click()
  assert.equal(reads,1)
  assert.equal(ids.memoryRefresh.disabled,false)
  await ids.memoryRefresh.click()
  assert.equal(ids.memorySave.disabled,false)
  assert.match(ids.memoryItems.children[0].textContent,/No saved memories/)
})
test('W12 resumed panel rejects a delayed stale read after deletion and checks the owner again',async()=>{
  const delayed=Promise.withResolvers()
  let reads=0
  const {ids,visibility}=mount(()=>[prior,delayed.promise,empty][reads++])
  await settle()
  ids['memory-edit'].click()
  assert.equal(ids.memoryText.value,'Earlier note')
  const pending=ids.memoryRefresh.click()
  visibility('hidden')
  assert.equal(ids.memoryItems.childElementCount,0)
  assert.equal(ids.memoryText.parentElement.hidden,true)
  visibility('visible')
  delayed.resolve(prior)
  await pending
  await settle()
  assert.equal(reads,3)
  assert.equal(ids.memoryText.value,'')
  assert.match(ids.memoryItems.children[0].textContent,/No saved memories/)
  assert.equal(ids.memoryClearActions.childElementCount,0)
})
test('W12 resume refreshes a confirmed add exactly once and disables clear on a partial restore',async()=>{
  const delayed=Promise.withResolvers()
  const calls=[]
  const {ids,visibility}=mount(({op})=>{
    calls.push(op)
    return [empty,delayed.promise,{...prior,incomplete:true}][calls.length-1]
  })
  await settle()
  ids.memoryText.value='Earlier note'
  ids.memoryText.oninput()
  const pending=ids.memorySave.click()
  visibility('hidden')
  delayed.resolve(prior)
  await pending
  assert.deepEqual(calls,['list','add'])
  visibility('visible')
  await settle()
  assert.deepEqual(calls,['list','add','list'])
  assert.equal(ids.memoryText.value,'')
  assert.equal(ids.memoryContinuity.dataset.state,'incomplete')
  assert.equal(ids.memoryClearActions.childElementCount,0)
})
