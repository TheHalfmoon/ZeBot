// Adapt W30.actions' renderer VM and local-time fixture to the entire editor.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setImmediate} from 'node:timers/promises'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../packages/report/chat.js',import.meta.url),'utf8')
const menu=source.slice(source.indexOf('  function wallMinute('),source.indexOf('  function voiceMenu('))
async function editor(ar=false){
  const elements=new Map(),writes=[]
  const get=id=>elements.get(id)
  function add(parent,tag,id,cls,text){
    const el={textContent:text,isConnected:true,validity:{valid:true},focus(){},add(){},
      setAttribute(k,v){this[k]=v}}
    if(id)elements.set(id,el)
    return el
  }
  const task={title:'Review',version:7,dueAt:Date.parse('2026-03-07T13:15'),phase:'checking'}
  const dialog={addEventListener(){}}
  const context={Date,Intl,clearTimeout,dialog,busy:false,root:{lang:ar?'ar':'en'},$:get,add,
    state:{current:{id:'thread'},revision:2},flush(){},tr:(en,arabic)=>ar?arabic:en,
    modal(){dialog.open=true;add(null,'h1','chatDialogTitle');add(null,'button','followClose')},
    button(parent,id,onclick,cls,text){return Object.assign(add(parent,'button',id,cls,text),{onclick})},
    field(name,tag,id,value){return Object.assign(add(null,tag,id),{value})},Option:class{},
    api:{run:({filter})=>({items:filter==='current'?[task]:[]})},
    act:command=>{writes.push({...command});return false}}
  runInNewContext(menu+'\nfollowUpMenu()',context)
  await setImmediate()
  await get('followEdit').onclick()
  return {get,writes,time:get('followDue'),click:id=>get(id).onclick()}
}

for(const ar of [false,true])test('W09 follow-up shortcuts edit the displayed civil date and commit only on Save · '+(ar?'ar':'en'),async t=>{
  const old=process.env.TZ
  process.env.TZ='America/New_York'
  t.after(()=>{if(old===undefined)delete process.env.TZ;else process.env.TZ=old})
  const {get,writes,time,click}=await editor(ar)
  assert.match(get('followDay').textContent,ar?/يوم/:/day/i)
  assert.match(get('followWeek').textContent,ar?/أسبوع/:/week/i)
  const status=get('followDateStatus')
  assert.equal(status.role,'status')
  click('followDay')
  assert.equal(time.value,'2026-03-08T13:15')
  click('followWeek')
  assert.equal(time.value,'2026-03-15T13:15')
  for(const [from,button,to] of [
    ['2028-02-28T00:05','followDay','2028-02-29T00:05'],
    ['2026-12-28T23:59','followWeek','2027-01-04T23:59'],
    ['2026-10-29T08:30','followWeek','2026-11-05T08:30']
  ]){
    time.value=from
    click(button)
    assert.equal(time.value,to)
  }
  assert.deepEqual(writes,[])
  const saving=click('followSave')
  assert.ok(get('followDay').disabled&&get('followWeek').disabled)
  await saving
  assert.equal(get('followDay').disabled,false)
  assert.deepEqual(writes,[{op:'followUp',id:'thread',expected:7,title:'Review',
    dueAt:Date.parse('2026-11-05T08:30-05:00'),phase:'checking'}])
  for(const [from,button] of [['2026-03-07T02:15','followDay'],['2026-03-01T02:15','followWeek']]){
    time.value=from
    click(button)
    assert.equal(time.value,from)
    assert.match(status.textContent,ar?/غير موجود/:/does not exist/i)
    time.oninput()
    assert.equal(status.textContent,'')
  }
  for(const value of ['', '2026-03-08T02:15','9999-12-30T20:00']){
    time.value=value
    click('followWeek')
    assert.equal(time.value,value)
    assert.ok(status.textContent)
  }
  assert.equal(writes.length,1)
})
