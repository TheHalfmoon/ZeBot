import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import sample from '../fixtures/W31.json' with {type:'json'}
import {providerStreams} from '../packages/providers/index.ts'

function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const routes=['a','b'].map((id,i)=>({provider:'openai-compatible',account:id,instanceId:id,
    model:'shared',version:'1',credential:'oskey:'+id,endpoint:'http://127.0.0.1:'+ (8111+i)+'/v1/chat/completions',
    context:40,enabled:true,microUnitsPerToken:i+1}))
  const streams=providerStreams(db,'office','session')
  const open=(id,r=0,overrides={})=>streams.open({request:id,bot:routes[r].account,
    route:routes[r],current:()=>routes[r],authorized:()=>true,limit:{maxTokensPerSession:100,maxCost:200},
    workspaceLimit:{maxTokensPerSession:120,maxCost:200},context:sample.context,...overrides})
  return {db,routes,open,streams}
}
function chunk(id,delta,finish_reason=null){
  return {id,model:'shared',choices:[{index:0,delta,finish_reason}]}
}
const start=id=>chunk(id,{tool_calls:[{index:0,type:'function',id:'call-'+id,function:{name:'review',arguments:'{"invoice":"'}}]})
const end=id=>chunk(id,{tool_calls:[{index:0,function:{arguments:'A","total":42}'}}]},'tool_calls')
const usage=id=>({id,model:'shared',choices:[],usage:{prompt_tokens:28,completion_tokens:8,total_tokens:36}})
function complete(handle,id){
  handle.push(end(id))
  handle.push(usage(id))
  return handle.finish()
}
test('AW31 equal labels remain pinned across interleaved calls and charged once',t=>{
  const {db,open,streams}=setup(t)
  const a=open('one'),b=open('two',1)
  assert.equal(a.push(start('A')),undefined)
  assert.equal(b.push(start('B')),undefined)
  assert.deepEqual(complete(b,'B'),sample.expected)
  assert.deepEqual(complete(a,'A'),sample.expected)
  assert.throws(()=>a.finish())
  assert.throws(()=>open('one'))
  assert.deepEqual(db.prepare("SELECT request,status,tokens,cost FROM team_holds ORDER BY request").all().map(Object.values),
    [['one','settled',36,36],['two','settled',36,72]])
  for(const [id,account,cost] of [['one','a',36],['two','b',72]]){
    assert.deepEqual(streams.trace(id),{instance:account,account,model:'shared',provider:'openai-compatible',
      version:'1',cost,tokens:36,status:'settled'})
    assert.equal(providerStreams(db,'office','outside').trace(id),null)
  }
  assert.deepEqual(streams.usage('one'),{status:'settled',tokens:36,cost:36,bot:'a'})
  assert.deepEqual(streams.usage('two'),{status:'settled',tokens:36,cost:72,bot:'b'})
})
test('AW31 route removal before release retains one hold and forbids fallback',t=>{
  const {open,streams,routes}=setup(t)
  const h=open('removed')
  h.push(start('x'));h.push(end('x'));h.push(usage('x'))
  routes[0].enabled=false
  assert.throws(()=>h.finish())
  assert.throws(()=>open('removed',1))
  assert.deepEqual(streams.usage('removed'),{status:'held',tokens:40,cost:40,bot:'a'})
  assert.throws(()=>open('fresh'))
  assert.equal(streams.usage('fresh'),null)
})
test('PC16–20 incomplete calls never parse, new turns retain explicit image and constraints',t=>{
  const {open,streams}=setup(t)
  const h=open('partial')
  h.push(start('p'))
  assert.throws(()=>h.finish())
  assert.throws(()=>h.push(end('p')))
  assert.equal(streams.usage('partial').status,'held')
  const second=open('fresh')
  second.push(start('s'))
  assert.deepEqual(complete(second,'s'),sample.expected)
  assert.throws(()=>open('long',0,{context:{...sample.context,imageTokens:31}}))
  assert.equal(streams.usage('long'),null)
})
for(const fault of ['id','model','limit','extra','constraint','schema','usage','cancel','denied']){
  test('W31 refuse '+fault+' without releasing a proposal',t=>{
    const {open,streams}=setup(t)
    let allowed=true
    const h=open('negative',0,{authorized:()=>allowed})
    h.push(start('x'))
    const frame=end('x'),fn=frame.choices[0].delta.tool_calls[0].function
    if(fault==='id')frame.id='other'
    if(fault==='model')frame.model='renamed'
    if(fault==='limit')fn.arguments='X'.repeat(66000)
    if(fault==='extra')frame.choices[0].delta.tool_calls.push({index:1})
    if(fault==='constraint')fn.arguments='B","total":42}'
    if(fault==='schema')fn.arguments='A","total":42,"other":true}'
    if(fault==='cancel')h.cancel()
    if(fault==='denied')allowed=false
    const tail=usage('x')
    if(fault==='usage')tail.usage.total_tokens=1
    assert.throws(()=>{h.push(frame);h.push(tail);h.finish()})
    assert.equal(streams.usage('negative').status,'held')
    assert.throws(()=>h.finish())
  })
}

test('PC21–24 a 70-unit unknown outcome blocks a second worker under shared cap 100',t=>{
  const {routes,open,db,streams}=setup(t)
  for(const route of routes)route.context=70
  const overrides={context:{...sample.context,textTokens:50},workspaceLimit:{maxTokensPerSession:100,maxCost:200}}
  const first=open('unknown',0,overrides)
  first.push(start('a'))
  first.cancel()
  const second=providerStreams(db,'office','session')
  assert.deepEqual(second.usage('unknown'),{bot:'a',status:'held',tokens:70,cost:70})
  assert.throws(()=>second.open({...overrides,bot:'b',request:'other',authorized:()=>true,route:routes[1],
    current:()=>routes[1],limit:{maxTokensPerSession:100,maxCost:200}}),/budget exhausted/)
  assert.equal(streams.usage('other'),null)
  assert.equal(providerStreams(db,'other','session').usage('unknown'),null)
  assert.equal(providerStreams(db,'office','different').usage('unknown'),null)
})

import {eventStream} from '../packages/providers/stream.ts'
test('W31 byte-stream normalizer waits for terminal marker, rejects trailing data and bad UTF-8',t=>{
  const {open}=setup(t)
  const wire=Buffer.from([start('x'),end('x'),usage('x')].map(row=>'data: '+JSON.stringify(row)+'\r\n\r\n').join(''))
  const done=Buffer.from('data: [DONE]\n\n')
  const split=eventStream(open('split'))
  for(const byte of Buffer.concat([wire,done]))split.write(Uint8Array.of(byte))
  assert.deepEqual(split.finish(),sample.expected)
  const partial=eventStream(open('lost',1))
  partial.write(wire)
  assert.throws(()=>partial.finish())
  const invalid=eventStream(open('extra'))
  assert.throws(()=>invalid.write(Buffer.concat([wire,done,done])))
})
test('W31 incomplete and malformed wire text cannot create a tool call',t=>{
  const {open}=setup(t)
  const bad=eventStream(open('bad'))
  assert.throws(()=>bad.write(Uint8Array.of(0xff)))
  assert.throws(()=>bad.finish())
  const h=open('duplicate')
  h.push(start('x'))
  const last=end('x')
  last.choices[0].delta.tool_calls[0].function.arguments='B","invoice":"A","total":42}'
  h.push(last)
  h.push(usage('x'))
  assert.throws(()=>h.finish())
})

for(const fault of ['joined','unfinished','fraction'])test('W31 release rejects '+fault+' SSE payload',t=>{
  const {open,streams}=setup(t)
  const chunks=[start('s'),end('s'),usage('s')]
  if(fault==='fraction')chunks[1].choices[0].delta.tool_calls[0].function.arguments='A","total":42.0000000000000001}'
  const payload=chunks.map(row=>'data: '+JSON.stringify(row)).concat('data: [DONE]').join(fault==='joined'?'\n':'\n\n')
  const wire=eventStream(open('broken'))
  assert.throws(()=>{wire.write(Buffer.from(payload+(fault==='unfinished'?'':'\n\n')));wire.finish()})
  assert.equal(streams.usage('broken').status,'held')
})

test('W31 trace refuses reference and URL aliases before a hold',t=>{
  const {open,routes,streams}=setup(t)
  for(const model of ['oskey:a','http://private','../name']){
    routes[0].model=model
    assert.throws(()=>open('aliases'))
    assert.equal(streams.trace('aliases'),null)
  }
})
