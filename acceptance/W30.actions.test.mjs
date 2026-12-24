// Adapt W11 picker VM tests to the W06 report command palette.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const source=readFileSync(new URL('../packages/report/chat.js',import.meta.url),'utf8')
const palette=source.slice(source.indexOf('  function actionList('),source.indexOf('  function appendDraft('))

function mount(ar){
  const elements=new Map()
  let focused,clicked
  function add(parent,tag,id,cls,text){
    const element={dataset:{},children:[],value:'',textContent:text,isConnected:true,
      querySelector(selector){return this.children.find(x=>selector==='[data-digit="'+x.dataset.digit+'"]')},
      setAttribute(){},focus(){focused=this},click(){clicked=id},
      get childElementCount(){return this.children.length},
      get firstElementChild(){return this.children[0]},
      replaceChildren(){this.children=[]}}
    parent?.children.push(element)
    if(id)elements.set(id,element)
    return element
  }
  const context={add,chat:{},narrow:{matches:false},busy:false,state:{review:{pending:true}},
    button(parent,id,onclick,cls,name){return Object.assign(add(parent,'button',id,cls,name),{click:onclick})},
    $:id=>elements.get(id),modal(){context.dialog.open=true},dialog:{children:[],close(){this.open=false}},
    tr:(en,arabic)=>ar?arabic:en,toggleSide(){}}
  for(const id of ['search','start','botNew','model','connections','reportsButton','more','themeButton','locale',
    'chatTeams','chatMemory','chatDocuments','chatDevices'])context[id]=add(null,'button',id)
  context.themeButton.title='Theme'
  runInNewContext(palette+'\nopenActions()',context)
  const input=context.$('chatActionQuery'),list=context.$('chatActionList')
  const enter=(key='Enter',extra={})=>input.onkeydown({key,target:input,preventDefault(){},stopPropagation(){},...extra})
  const filter=value=>{input.value=value;input.oninput()}
  return {context,input,list,filter,enter,clicked:()=>clicked,focus:()=>focused}
}

for(const ar of [false,true])test('W30 quick actions respect keyboard, IME, scope and disabled controls · '+(ar?'ar':'en'),()=>{
  const ui=mount(ar)
  assert.equal(ui.focus(),ui.input)
  ui.filter('xyz-no-action')
  assert.equal(ui.list.children.length,0)
  ui.enter()
  assert.equal(ui.clicked(),undefined)
  ui.filter('مُراجعة')
  assert.equal(ui.list.children.length,1)
  assert.equal(ui.list.firstElementChild.textContent,ar?'متابعة مراجعة المستندات':'Resume document review')
  ui.enter('ArrowDown')
  assert.equal(ui.focus(),ui.list.firstElementChild)
  ui.enter('Enter',{repeat:true})
  ui.enter('Enter',{isComposing:true})
  assert.equal(ui.clicked(),undefined)
  ui.context.chatDocuments.disabled=true
  ui.enter()
  assert.equal(ui.clicked(),undefined)
  ui.filter('review')
  assert.equal(ui.list.children.length,0)
  ui.filter('mcp')
  ui.enter()
  assert.equal(ui.clicked(),'connections')
  assert.equal(ui.context.dialog.open,false)
})

for(const ar of [false,true])test('W30 PN05 shortcut scope and modifiers '+(ar?'ar':'en'),()=>{
  const ui=mount(ar)
  const chord=extra=>ui.enter('7',{ctrlKey:true,code:'Digit7',...extra})
  for(const flags of [{isComposing:true},{altKey:true},{repeat:true},{shiftKey:true}])chord(flags)
  assert.equal(ui.clicked(),undefined)
  ui.filter('devices')
  chord()
  assert.equal(ui.clicked(),undefined)
  ui.filter('mcp')
  chord()
  assert.equal(ui.clicked(),'connections')
})

test('W30 local follow-ups reject missing wall minutes and retain a saved repeated hour',()=>{
  const helpers=source.slice(source.indexOf('  function wallMinute('),source.indexOf('  function followUpMenu('))
  const before=process.env.TZ
  try{
    process.env.TZ='America/New_York'
    const {deadline,wallMinute}=runInNewContext(helpers+';({deadline,wallMinute})',{Date})
    assert.ok(Number.isNaN(deadline('2026-03-08T02:15')))
    const saved=Date.parse('2026-11-01T01:15:17-05:00')
    assert.equal(wallMinute(saved),'2026-11-01T01:15')
    assert.equal(deadline('2026-11-01T01:15',saved),saved)
    assert.equal(deadline('2026-11-01T03:00',saved),Date.parse('2026-11-01T03:00-05:00'))
    assert.equal(wallMinute(8640000000000000),'')
  }finally{
    if(before===undefined)delete process.env.TZ
    else process.env.TZ=before
  }
})

test('W41 a delayed close from the previous dialog cannot retire a new voice list or consume its cancellation listener',async()=>{
  const listeners=new Set(),controls={},pending=Promise.withResolvers(),requests=[]
  const dialog={open:true,addEventListener(name,fn,opts){
    const wrap=()=>{if(opts?.once)listeners.delete(wrap);fn()}
    listeners.add(opts?.once?wrap:fn)
  },removeEventListener(name,fn){listeners.delete(fn)}}
  function control(id){
    return controls[id]={options:[],dataset:{},value:'',isConnected:true,setAttribute(){},add(o){this.options.push(o)}}
  }
  const ctx={state:{current:{id:'one'}},busy:false,dialog,root:{lang:'ar'},modal(){},tr:(en,ar)=>ar,
    add:(_,tag,id)=>control(id),field:(_,tag,id)=>control(id),button:(_,id,click)=>Object.assign(control(id),{click}),
    Option:class{constructor(_,value){this.value=value}},
    api:{run({mode}){requests.push(mode);return mode==='list'?pending.promise:Promise.resolve(null)}}}
  runInNewContext(source.slice(source.indexOf('  function voiceMenu(){'),source.indexOf('  function connectionMenu(){'))+';voiceMenu()',ctx)
  for(const fire of [...listeners])fire()
  pending.resolve({cultures:['en-US']})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(controls.voiceStatus.dataset.checked,'true')
  assert.equal(controls.voiceWords.disabled,false)
  controls.voiceRecord.click()
  dialog.open=false
  for(const fire of [...listeners])fire()
  assert.deepEqual(requests,['list','listen','cancel'])
  assert.equal(listeners.size,0)
})
