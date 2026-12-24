import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {models,generate} from '../packages/teams/local.mjs'
import {openTeam} from '../packages/teams/desktop.mjs'
import {controller} from '../apps/shell/controller.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const model='local:latest'
const messages=[{role:'system',content:'Use Arabic.'},{role:'user',content:'Hello',extra:'discard'}]
const input={provider:'ollama',model,messages,onToken:()=>{}}

async function fixture(t,mode={}){
  const seen=[]
  const server=http.createServer(async(req,res)=>{
    let raw=''
    for await(const chunk of req) raw+=chunk
    const body=raw?JSON.parse(raw):undefined
    seen.push({path:req.url,headers:req.headers,body})
    if(mode.redirect) return res.writeHead(307,{location:'/unexpected'}).end()
    if(mode.stall) return
    if(req.url==='/api/show'&&mode.delayRelease&&seen.filter(r=>r.path===req.url).length===2){
      mode.delayRelease.resolve()
      return
    }
    const json=value=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(value))
    if(req.url==='/api/tags') return json({models:[...(mode.entries??[{name:model,model}]),{name:'gpt:cloud'},
      {name:'oskey:demo'},{name:'http://invalid'},{name:'gpt:20b-cloud'},{name:'alias',remote_host:'remote'},{name:'other',remote_model:'hidden'}]})
    if(req.url==='/api/show') return json({model_info:{},remote_host:mode.remote?'remote':''})
    if(req.url==='/v1/models') return json({data:mode.entries??[{id:model}]})
    if(req.url==='/unexpected') return res.writeHead(403).end()
    const lm=req.url==='/v1/chat/completions'
    mode.dispatched?.()
    res.writeHead(200,{'content-type':lm?'text/event-stream':'application/x-ndjson'})
    const line=(content,done=false)=>lm?
      'data: '+JSON.stringify({model,choices:[{delta:{content},finish_reason:done?'stop':null}]})+'\r\n\r\n':
      JSON.stringify({model,message:{role:'assistant',content},done})+'\n'
    const bytes=Buffer.from((lm?': heartbeat\r\n\r\n':'')+line('مرحبا'))
    const split=bytes.indexOf(Buffer.from('م'))+1
    res.write(bytes.subarray(0,split))
    setImmediate(()=>{
      res.write(bytes.subarray(split))
      if(mode.hold) return
      if(mode.truncate) return res.end()
      if(mode.invalid) return res.end('not-json\n')
      const usage='data: '+JSON.stringify({model,choices:[],usage:{total_tokens:42}})+'\n\n'
      res.end(line('!')+line('',true)+(lm?usage+'data: [DONE]\n\n':''))
    })
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const ports=[]
  const request=http.request
  t.mock.method(http,'request',(options,callback)=>{
    assert.equal(options.hostname,'127.0.0.1')
    assert.equal(options.agent,false)
    ports.push(options.port)
    return request({...options,port:server.address().port},callback)
  })
  return {seen,ports}
}

for(const [provider,port] of [['ollama',11434],['ollama-local',11435],['lmstudio',1234]]){
  test('W11 '+provider+' discovers and streams Arabic over fixed loopback',async t=>{
    const {seen,ports}=await fixture(t)
    assert.deepEqual(await models(provider),[model])
    const tokens=[]
    const answer=await generate({...input,provider,onToken:s=>tokens.push(s)})
    assert.deepEqual(tokens,['مرحبا','!'])
    assert.equal(answer,'مرحبا!')
    assert.deepEqual([...new Set(ports)],[port])
    assert.deepEqual(seen.map(r=>r.path),provider==='lmstudio'?
      ['/v1/models','/v1/models','/v1/chat/completions','/v1/models']:['/api/tags','/api/tags','/api/show','/api/chat','/api/tags','/api/show'])
    for(const call of seen) assert.equal(call.headers.authorization,undefined)
    const sent=seen.filter(r=>r.body?.messages)
    assert.equal(sent.length,1)
    assert.deepEqual(sent[0].body.messages,[messages[0],{role:'user',content:'Hello'}])
    assert.equal(sent[0].body.stream,true)
  })
}
test('W11 blocks remote aliases, redirects, unknown routes and unsolicited models before prompt delivery',async t=>{
  const mode={remote:true}
  const {seen}=await fixture(t,mode)
  await assert.rejects(models('https://example.invalid'),{code:'INVALID_REQUEST'})
  await assert.rejects(generate({...input,model:'gpt:cloud'}),{code:'MODEL_UNAVAILABLE'})
  await assert.rejects(generate({...input,model:'oskey:demo'}),{code:'MODEL_UNAVAILABLE'})
  await assert.rejects(generate({...input,model:'absent'}),{code:'MODEL_UNAVAILABLE'})
  await assert.rejects(generate(input),{code:'MODEL_UNAVAILABLE'})
  mode.redirect=true
  await assert.rejects(generate(input),{code:'UNAVAILABLE'})
  assert.deepEqual(seen.map(r=>r.path),['/api/tags','/api/tags','/api/show','/api/tags'])
  assert.ok(seen.every(r=>!r.body?.messages))
})

// Adapt W11.desktop.test.mjs persisted jobs with the real desktop adapter
// and a local receiver. Only the test port is redirected.
for(const [provider,change] of [['ollama','removed'],['ollama-local','replaced'],['lmstudio','remote'],['ollama','show-only remote']]){
  test('W11 desktop withholds a completed stream after the model is '+change,async t=>{
    const pinned={name:model,id:model,digest:'a'.repeat(64)}
    const mode={entries:[pinned],dispatched(){
      if(change==='show-only remote'){mode.remote=true;return}
      mode.entries=change==='removed'?[]:change==='replaced'?
        [{...pinned,digest:'b'.repeat(64)}]:[{...pinned,remote_host:'remote'}]
    }}
    const {seen}=await fixture(t,mode)
    const root=mkdtempSync(join(tmpdir(),'ze-model-release-'))
    const final=Promise.withResolvers()
    let team=openTeam(root,state=>{if(!state.running)final.resolve(state)})
    t.after(()=>{team.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
    const bots=[{id:'one',name:'One',provider,model,instructions:'Answer briefly.'}]
    team.run({op:'start',ids:['one'],lead:'one',mode:'sequential',strategy:'quick',task:'Say hello'},bots)
    const result=await final.promise
    assert.equal(result.error,'MODEL_UNAVAILABLE')
    assert.equal(result.status,'failed')
    assert.equal(result.answer,'')
    assert.equal(result.steps[0].text,'')
    assert.ok(result.steps[0].budget>0)
    team.close()
    team=openTeam(root)
    assert.deepEqual(team.run({op:'status'}),result)
    assert.equal(team.run({op:'usage',id:'one'},bots).held,result.steps[0].budget)
    assert.equal(seen.filter(r=>r.body?.messages).length,1)
    assert.equal(seen.at(-1).path,provider==='lmstudio'?'/v1/models':change==='show-only remote'?'/api/show':'/api/tags')
  })
}

test('W11 direct Stop during final model validation cannot save an unchecked stream',{timeout:10000},async t=>{
  const delayRelease=Promise.withResolvers()
  const {seen}=await fixture(t,{delayRelease})
  const root=mkdtempSync(join(tmpdir(),'ze-model-stop-'))
  const events=[]
  let chat=controller(root,e=>events.push(e))
  t.after(()=>{chat.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  await chat.run({op:'configure',model,provider:'ollama'})
  await chat.run({op:'start',text:'Say hello'})
  await delayRelease.promise
  assert.equal(events.map(e=>e.delta).join(''),'مرحبا!')
  const stopped=await chat.run({op:'stop'})
  assert.equal(stopped.running,false)
  assert.equal(stopped.messages.length,1)
  assert.equal(stopped.messages[0].role,'user')
  assert.equal(stopped.messages[0].interrupted,true)
  chat.close()
  chat=controller(root,()=>{})
  assert.deepEqual((await chat.run({op:'state'})).messages,stopped.messages)
  assert.equal(seen.filter(r=>r.body?.messages).length,1)
})

test('W11 stop interrupts a live response and a cancelled prompt never starts',async t=>{
  const {seen}=await fixture(t,{hold:true})
  const controller=new AbortController()
  const tokens=[]
  const args={...input,signal:controller.signal,onToken:s=>{tokens.push(s);controller.abort()}}
  await assert.rejects(generate(args),{code:'ABORTED',name:'AbortError'})
  await assert.rejects(generate(args),{code:'ABORTED'})
  assert.deepEqual(tokens,['مرحبا'])
  assert.equal(seen.length,3)
})

test('W11 rejects unfinished or malformed responses and bounds stalled discovery',async t=>{
  const mode={truncate:true}
  await fixture(t,mode)
  await assert.rejects(generate(input),{code:'TRUNCATED'})
  mode.truncate=false
  mode.invalid=true
  await assert.rejects(generate({...input,provider:'lmstudio'}),{code:'INVALID_RESPONSE'})
  mode.stall=true
  const timeout=AbortSignal.timeout
  t.mock.method(AbortSignal,'timeout',()=>timeout(50))
  await assert.rejects(models('ollama'),{code:'TIMEOUT'})
  mode.stall=false
  mode.hold=true
  t.mock.method(AbortSignal,'timeout',ms=>timeout(ms===300000?100:ms))
  await assert.rejects(generate(input),{code:'TIMEOUT'})
})

test('W11 private authority checks cover discovery, metadata, dispatch and publication',async t=>{
  const {seen}=await fixture(t)
  for(const denied of [1,2,3,4,5,6]){
    seen.length=0
    let calls=0,holds=0
    await assert.rejects(generate({...input,authorize:async()=>++calls!==denied,
      beforeDispatch:()=>{holds++}}),{code:'DENIED'})
    assert.equal(seen.length,denied-1)
    assert.equal(holds,denied>=4?1:0)
  }
  seen.length=0
  await assert.rejects(models('ollama',async()=>{throw Error('private')}),{code:'DENIED'})
  assert.equal(seen.length,0)
  const abort=new AbortController()
  await assert.rejects(generate({...input,signal:abort.signal,authorize:async()=>{
    abort.abort()
    return true
  }}),{code:'ABORTED'})
  assert.equal(seen.length,0)
})
