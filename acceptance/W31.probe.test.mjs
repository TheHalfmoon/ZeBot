// PC01–10, PN21. Adapt W11.desktop-provider loopback receivers. Wire
// expectations are independent of the probe's encoders and normalizers.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {probeLocal} from '../packages/providers/probe.ts'

const model='fixture-1',answer='{"verified":true}',prompt='Return only {"verified":true}.'
const messages=[{role:'user',content:prompt}]
const chat='/v1/chat/completions'
const cases=[
  ['openai','responses','/v1/responses'],['anthropic','messages','/v1/messages'],
  ['gemini','generateContent','/v1beta/models/fixture-1:generateContent'],
  ['deepseek','chat',chat],['xai','chat',chat],['openrouter','chat','/api/v1/chat/completions'],
  ['ollama','ollama','/api/chat'],['lmstudio','chat',chat],['openai-compatible','chat',chat],['llama.cpp','chat',chat]
]
async function fixture(t,[provider,dialect,path]){
  const requests=[],mode={}
  const web=createServer(async(req,res)=>{
    let raw=''
    for await(const bytes of req)raw+=bytes
    requests.push({method:req.method,path:req.url,headers:req.headers,raw})
    if(mode.redirect)return res.writeHead(307,{location:'/other'}).end()
    const text=mode.unexpected?'{"verified":true,"secret":"private"}':answer
    const reply={
      responses:{model,status:'completed',output:[{type:'message',role:'assistant',status:'completed',
        content:[{type:'output_text',text}]}],usage:{input_tokens:6,output_tokens:2,total_tokens:8}},
      messages:{model,type:'message',role:'assistant',stop_reason:'end_turn',content:[{type:'text',text}],
        usage:{input_tokens:6,output_tokens:2}},
      generateContent:{modelVersion:model,candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text}]}}],
        usageMetadata:{promptTokenCount:6,candidatesTokenCount:2,totalTokenCount:8}},
      ollama:{model,done:true,done_reason:'stop',message:{role:'assistant',content:text},prompt_eval_count:6,eval_count:2},
      chat:{model,choices:[{finish_reason:'stop',message:{role:'assistant',content:text}}],
        usage:{prompt_tokens:6,completion_tokens:2,total_tokens:8},...(provider==='openrouter'?{provider:'OpenAI'}:{})}
    }[dialect]
    mode.mutate?.(reply)
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(reply))
  })
  web.listen(0,'127.0.0.1')
  await once(web,'listening')
  t.after(()=>{web.close();web.closeAllConnections()})
  const profile={provider,model,endpoint:'http://127.0.0.1:'+web.address().port+path,
    bot:'private-bot',account:'private-account',dataClass:'synthetic'}
  return {requests,profile,mode}
}

for(const [i,row] of cases.entries())test('PC'+String(i+1).padStart(2,'0')+' scoped '+row[0]+' synthetic dialect',async t=>{
  const [provider,dialect,path]=row
  const {requests,profile,mode}=await fixture(t,row)
  const permit=p=>p.bot===profile.bot&&p.account===profile.account&&p.endpoint===profile.endpoint
  for(const changed of [{bot:'other'},{account:'other'},{dataClass:'personal'},{endpoint:'https://example.invalid/'},{history:messages}])
    await assert.rejects(probeLocal({...profile,...changed},permit))
  assert.equal(requests.length,0)
  const report=await probeLocal(profile,permit)
  assert.equal(report.model,model)
  assert.equal(report.provider,provider)
  assert.equal(report.dialect,dialect)
  assert.deepEqual(report.result,{verified:true})
  assert.deepEqual(report.usage,{input:6,output:2,total:8})
  assert.equal(report.responder,report.provider==='openrouter'?'OpenAI':report.provider)
  assert.equal(report.privacy,'synthetic-loopback')
  assert.deepEqual(report.supports,{text:true,tools:false,stream:false,media:false,hosted:false})
  assert.doesNotMatch(JSON.stringify(report),/private-|127\.0\.0\.1|synthetic-key/)
  assert.equal(requests.length,1)
  const [{method,path:actual,headers,raw}]=requests
  assert.equal(method,'POST')
  assert.equal(actual,path)
  assert.equal(headers.cookie,undefined)
  assert.equal(headers.authorization,['responses','chat'].includes(dialect)&&!['lmstudio','llama.cpp'].includes(provider)?'Bearer synthetic-key':undefined)
  assert.equal(headers['x-api-key'],provider==='anthropic'?'synthetic-key':undefined)
  assert.equal(headers['anthropic-version'],provider==='anthropic'?'2023-06-01':undefined)
  assert.equal(headers['x-goog-api-key'],provider==='gemini'?'synthetic-key':undefined)
  const expected={
    responses:{model,input:prompt,max_output_tokens:32,store:false},
    messages:{model,messages,max_tokens:32},
    generateContent:{contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:32}},
    ollama:{model,messages,stream:false,options:{num_predict:32}},
    chat:{model,messages,max_tokens:32,...(provider==='openrouter'?{provider:{only:['openai'],allow_fallbacks:false}}:{})}
  }[dialect]
  assert.deepEqual(JSON.parse(raw),expected)
  mode.mutate=reply=>{reply[dialect==='generateContent'?'modelVersion':'model']='changed'}
  await assert.rejects(probeLocal(profile,permit))
  mode.mutate=reply=>{delete reply.usage;delete reply.usageMetadata;delete reply.eval_count}
  await assert.rejects(probeLocal(profile,permit))
  mode.mutate=null
  mode.unexpected=true
  await assert.rejects(probeLocal(profile,permit))
  assert.equal(requests.length,4)
})

test('PN21 explicit endpoint switch preserves checked structure and never retries an uncertain probe',async t=>{
  const a=await fixture(t,cases[0]),b=await fixture(t,cases[1])
  let endpoint=a.profile.endpoint
  const permit=p=>p.endpoint===endpoint
  const first=await probeLocal(a.profile,permit)
  await assert.rejects(probeLocal(b.profile,permit))
  endpoint=b.profile.endpoint
  const second=await probeLocal(b.profile,permit)
  assert.deepEqual(first.result,second.result)
  assert.notEqual(first.dialect,second.dialect)
  b.mode.redirect=true
  await assert.rejects(probeLocal(b.profile,permit))
  assert.equal(a.requests.length,1)
  assert.equal(b.requests.length,2)
})

test('W31 router requires the named responder, coherent usage and active release permission',async t=>{
  const {mode,profile,requests}=await fixture(t,cases[5])
  for(const mutate of [r=>r.provider='Other',r=>r.usage.total_tokens++,r=>r.choices[0].message.tool_calls=[{}]]){
    mode.mutate=mutate
    await assert.rejects(probeLocal(profile,()=>true))
  }
  let allowed=true
  mode.mutate=()=>{allowed=false}
  await assert.rejects(probeLocal(profile,()=>allowed))
  assert.equal(requests.length,4)
})

test('W31 probe will not send credential aliases',async t=>{
  const {profile,requests}=await fixture(t,cases[0])
  await assert.rejects(probeLocal({...profile,model:'oskey:demo'},()=>true))
  assert.equal(requests.length,0)
})
