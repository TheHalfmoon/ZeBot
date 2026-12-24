import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {setImmediate} from 'node:timers/promises'

// Adapt W11.templates' isolated renderer fixture. Discovery uses deferred
// lists to control arrival order without a network or a renderer bridge.
const source=readFileSync(new URL('../packages/report/chat.js',import.meta.url),'utf8')
const picker=source.slice(source.indexOf('  const providers='),source.indexOf('  const historyLabel='))
function mount(ar=false){
  const requests=[]
  const api={run({op,provider}){
    assert.equal(op,'models')
    return new Promise((resolve,reject)=>requests.push({provider,resolve,reject}))
  }}
  const localPicker=runInNewContext(picker+'\nlocalPicker',{api,tr:(en,arabic)=>ar?arabic:en,
    Option:class{constructor(label,value){this.value=value}}})
  const provider={value:'ollama'},info={},apply={},refresh={}
  const models={list:[],replaceChildren(){this.value='';this.list=[]},add(item){this.list.push(item)}}
  const valid=localPicker({provider,models,info,apply,refresh,bot:{model:'saved',provider:'ollama'}})
  const change=id=>{provider.value=id;return provider.onchange()}
  const pick=id=>{models.value=id;models.onchange()}
  return {requests,models,info,apply,refresh,valid,change,pick}
}

test('W11 discovery never silently replaces a missing saved model or a missing draft selection',async()=>{
  for(const arabic of [false,true]){
    const ui=mount(arabic)
    ui.requests[0].resolve(['another','available'])
    await setImmediate()
    assert.equal(ui.apply.disabled,true)
    assert.equal(ui.models.value,'')
    assert.match(ui.info.textContent,arabic?/غير متاح/:/unavailable/)
    ui.pick('available')
    assert.equal(ui.valid(),true)
    const refresh=ui.refresh.onclick()
    assert.equal(ui.valid(),false)
    ui.requests[1].resolve(['another','saved'])
    await refresh
    assert.equal(ui.apply.disabled,true)
    assert.equal(ui.models.value,'')
    assert.ok(ui.info.textContent.startsWith('available'))
    const retry=ui.refresh.onclick()
    ui.requests[2].resolve(['saved','available'])
    await retry
    assert.equal(ui.models.value,'available')
    assert.equal(ui.apply.disabled,false)
  }
})

test('W11 stale provider responses and same-name models on another server cannot overwrite a route',async()=>{
  const ui=mount()
  const change=ui.change('lmstudio')
  ui.requests[1].resolve(['saved','other'])
  await change
  assert.equal(ui.valid(),false)
  ui.pick('other')
  ui.requests[0].resolve(['saved'])
  await setImmediate()
  assert.equal(ui.valid(),true)
  assert.match(ui.info.textContent,/1234.*other/)
  const back=ui.change('ollama')
  ui.requests[2].resolve(['other','saved'])
  await back
  assert.equal(ui.models.value,'saved')
  assert.match(ui.info.textContent,/11434.*saved/)
  ui.pick('not-listed')
  assert.equal(ui.valid(),false)
  const failure=ui.refresh.onclick()
  ui.requests[3].reject(Error('private details'))
  await failure
  assert.equal(ui.apply.disabled,true)
  assert.equal(ui.models.value,'')
  assert.doesNotMatch(ui.info.textContent,/private details/)
})

test('W11 model discovery explains recoverable errors without changing the saved route',async()=>{
  for(const [code,en,arabic] of [
    ['TIMEOUT',/too long/,/المهلة/],
    ['INVALID_RESPONSE',/model list/,/قائمة النماذج/],
    ['DENIED',/permission/,/الإذن/],
    ['STALE',/reopen/,/أعد فتح/],
    ['UNAVAILABLE',/check the port/,/المنفذ/]
  ])for(const ar of [false,true]){
    const ui=mount(ar)
    ui.requests[0].reject(Error(code))
    await setImmediate()
    assert.match(ui.info.textContent,ar?arabic:en)
    assert.equal(ui.valid(),false)
    assert.equal(ui.apply.disabled,true)
    assert.equal(ui.refresh.disabled,false)
    const retry=ui.refresh.onclick()
    assert.equal(ui.requests[1].provider,'ollama')
    ui.requests[1].resolve(['first','saved'])
    await retry
    assert.equal(ui.models.value,'saved')
    assert.equal(ui.valid(),true)
  }
})
