import test from 'node:test'
import assert from 'node:assert/strict'
import {desktopConnection} from '../packages/mcp/desktop.mjs'

const allow=['source','preview','calculate']
const connected={state:'connected',tools:['report_net'],allow}
const denied=state=>({state,tools:[]})
const invoke={op:'invoke',fixture:'report-01',language:'en'}
const stage={skip:!process.env.ZEBOT_MCP_STAGE}

test('W14 a single invoice grant survives cancellation and blocks other files until fresh consent',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  const fixture='report-02'
  const command={op:'connect',allow,scope:'single',fixture}
  const expected={...connected,scope:'single',authorizedFixture:fixture}
  const pending=run(command)
  command.fixture='report-03'
  assert.deepEqual(await pending,expected)
  for(const op of ['source','preview','invoke','evidence'])
    assert.deepEqual(await run({...invoke,op}),denied('unavailable'))
  assert.deepEqual(await run({op:'probe'}),expected)
  const reading=run({...invoke,op:'evidence',fixture})
  await run({op:'cancel'})
  assert.deepEqual(await reading,denied('cancelled'))
  assert.deepEqual(await run({op:'status'}),expected)
  assert.equal((await run({...invoke,fixture})).total,12005)
  assert.deepEqual(await run({op:'revoke'}),denied('revoked'))
  assert.deepEqual(await run(invoke),denied('revoked'))
  assert.deepEqual(await run({op:'connect',allow,scope:'all'}),connected)
  assert.equal((await run(invoke)).total,9500)
  for(const invalid of [{scope:'single',fixture:'../report-01'},{scope:'single'},{scope:'unknown'}])
    assert.deepEqual(await run({op:'connect',allow,...invalid}),denied('unavailable'))
  assert.deepEqual(await run({op:'status'}),denied('revoked'))
})

test('W13 desktop requires explicit consent and refuses caller endpoints',async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  assert.deepEqual(await run(invoke),denied('disconnected'))
  assert.deepEqual(await run({op:'connect',allow,endpoint:'http://127.0.0.1'}),denied('unavailable'))
  assert.deepEqual(await run({op:'connect'}),denied('unavailable'))
  for(const invalid of [null,'source',[],['preview'],['calculate'],['preview','calculate'],
    ['source','source'],['source','preview','preview'],['source','write'],['source',null],['source',,'preview']])
    assert.deepEqual(await run({op:'connect',allow:invalid}),denied('unavailable'))
  assert.deepEqual(await run({op:'status'}),denied('disconnected'))
  await close()
  assert.deepEqual(await run({op:'connect',allow}),denied('disconnected'))
})

test('W13 immutable source, preview and calculation consent is enforced independently and reset on replacement',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  const unavailable=denied('unavailable')
  for(const approved of [['source','calculate'],['source','preview'],['source']]){
    const expected={state:'connected',allow:approved,tools:approved.includes('calculate')?['report_net']:[]}
    const input=[...approved]
    const pending=run({op:'connect',allow:input})
    input.splice(0,input.length,...allow)
    const reply=await pending
    assert.deepEqual(reply,expected)
    reply.allow.splice(0,reply.allow.length,...allow)
    reply.tools.push('other')
    assert.deepEqual(await run({op:'status'}),expected)
    assert.deepEqual(await run({op:'probe'}),expected)
    assert.deepEqual(await run({...invoke,allow}),unavailable)
    const source=await run({...invoke,op:'source'})
    assert.equal(source.source.fixture,invoke.fixture)
    assert.deepEqual(source.allow,approved)
    assert.deepEqual(source.tools,expected.tools)
    const preview=await run({...invoke,op:'preview'})
    if(approved.includes('preview'))assert.match(preview.preview,/Gross/)
    else assert.deepEqual(preview,unavailable)
    for(const op of ['invoke','evidence']){
      const result=await run({...invoke,op})
      if(approved.includes('calculate'))assert.equal(result.total,9500)
      else assert.deepEqual(result,unavailable)
    }
    assert.deepEqual(await run({op:'status'}),expected)
  }
  assert.deepEqual(await run({op:'connect',allow:['preview']}),unavailable)
  assert.deepEqual(await run(invoke),denied('revoked'))
  assert.deepEqual(await run({op:'connect',allow}),connected)
  assert.deepEqual(await run({op:'revoke'}),denied('revoked'))
  for(const op of ['source','preview','invoke','evidence','status'])
    assert.deepEqual(await run({...invoke,op}),denied('revoked'))
})

test('W13 desktop lists one fixed read-only tool and releases only verified minor units',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  assert.deepEqual(await run({op:'connect',allow}),connected)
  assert.deepEqual(await run({op:'probe'}),connected)
  for(const bad of [{fixture:'../report-01'},{language:'fr'},{tool:'echo'}])
    assert.deepEqual(await run({...invoke,...bad}),denied('unavailable'))
  for(const [fixture,total] of [['report-01',9500],['report-02',12005],['report-03',4175]])
    assert.deepEqual(await run({...invoke,fixture,language:'ar'}),{...connected,fixture,total})
})

test('W13 desktop cancellation retains invocation consent and revoke fences old replies through reconnect',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  const connect=()=>run({op:'connect',allow})
  const setup=connect()
  assert.deepEqual(await run({op:'cancel'}),denied('cancelled'))
  assert.deepEqual(await setup,denied('cancelled'))
  const pending=connect()
  await run({op:'revoke'})
  assert.deepEqual(await pending,denied('revoked'))
  assert.deepEqual(await connect(),connected)
  const cancelled=run(invoke)
  assert.deepEqual(await run({op:'cancel'}),denied('cancelled'))
  assert.deepEqual(await cancelled,denied('cancelled'))
  assert.deepEqual(await run({op:'probe'}),connected)
  const old=run(invoke)
  const revoked=run({op:'revoke'})
  assert.deepEqual(await run(invoke),denied('revoked'))
  const fresh=connect()
  assert.deepEqual(await revoked,denied('revoked'))
  assert.deepEqual(await old,denied('revoked'))
  assert.deepEqual(await fresh,connected)
  assert.deepEqual(await run(invoke),{...connected,fixture:'report-01',total:9500})
  const probe=run({op:'probe'})
  await close()
  assert.deepEqual(await probe,denied('disconnected'))
})

test('W13 missing isolated stage reports unavailable without trying another transport',async t=>{
  const original=process.env.ZEBOT_MCP_STAGE
  const {run,close}=desktopConnection()
  t.after(close)
  try{
    delete process.env.ZEBOT_MCP_STAGE
    assert.deepEqual(await run({op:'connect',allow}),denied('unavailable'))
    assert.deepEqual(await run({op:'status'}),denied('unavailable'))
    assert.deepEqual(await run(invoke),denied('unavailable'))
  }finally{
    if(original!==undefined)process.env.ZEBOT_MCP_STAGE=original
  }
})

test('W13 desktop source review reads one fixed resource and rejects supplied URIs',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  const command={...invoke,op:'source',fixture:'report-02'}
  assert.deepEqual(await run(command),denied('disconnected'))
  assert.deepEqual(await run({op:'connect',allow}),connected)
  assert.deepEqual(await run({...command,uri:'file:///other'}),denied('unavailable'))
  const pending=run(command)
  assert.deepEqual(await run({op:'cancel'}),denied('cancelled'))
  assert.deepEqual(await pending,denied('cancelled'))
  const reply=await run(command)
  assert.deepEqual(reply.source,{fixture:'report-02',currency:'SAR',scale:2,rows:[['C',11010,1005],['D',2200,200],['E',500,500]]})
  const inFlight=run(command)
  await run({op:'revoke'})
  assert.deepEqual(await inFlight,denied('revoked'))
  assert.deepEqual(await run(command),denied('revoked'))
})

test('W13 desktop releases checked source rows and tool totals as one cancellable draft input',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  const command={...invoke,op:'evidence',fixture:'report-02'}
  assert.deepEqual(await run(command),denied('disconnected'))
  assert.deepEqual(await run({op:'connect',allow}),connected)
  for(const bad of [{fixture:'../report-02'},{uri:'file:///other'},{language:'fr'},{total:100}])
    assert.deepEqual(await run({...command,...bad}),denied('unavailable'))
  const cancelled=run(command)
  await run({op:'cancel'})
  assert.deepEqual(await cancelled,denied('cancelled'))
  const source={fixture:'report-02',currency:'SAR',scale:2,rows:[['C',11010,1005],['D',2200,200],['E',500,500]]}
  assert.deepEqual(await run(command),{...connected,fixture:'report-02',total:12005,source})
  const arabic=await run({...command,language:'ar',fixture:'report-03'})
  assert.equal(arabic.total,4175)
  assert.deepEqual(arabic.source.rows,[['و',5000,825]])
  const first=await run({...command,fixture:'report-01'})
  assert.equal(first.total,9500)
  assert.deepEqual(Object.keys(first.source).sort(),['currency','fixture','rows','scale'])
  const pending=run(command)
  await run({op:'revoke'})
  assert.deepEqual(await pending,denied('revoked'))
  assert.deepEqual(await run(command),denied('revoked'))
})

import {invoicePrompt,verifyPrompt} from '../packages/mcp/sources.mjs'

test('W13 checked prompt rejects additional messages and substituted rows',()=>{
  const input={fixture:'report-02',language:'en'}
  const response=invoicePrompt(input)
  response.messages.push(response.messages[0])
  assert.throws(()=>verifyPrompt(input,response))
  response.messages.pop()
  response.messages[0].content.text+='!'
  assert.throws(()=>verifyPrompt(input,response))
  assert.throws(()=>invoicePrompt({...input,path:'other'}))
})

test('W13 local preview is bilingual, fixture-bound and stops on revoke',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  const preview={op:'preview',fixture:'report-02',language:'ar'}
  assert.deepEqual(await run(preview),denied('disconnected'))
  assert.deepEqual(await run({op:'connect',allow}),connected)
  assert.match((await run(preview)).preview,/الخصم/)
  assert.match((await run({...preview,language:'en'})).preview,/C . 11010 . 1005/)
  const pending=run(preview)
  await run({op:'revoke'})
  assert.deepEqual(await pending,denied('revoked'))
})

import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {sampleNet} from '../apps/shell/chat.mjs'

// Adapt W11.picker's isolated renderer extraction. Exercise the actual
// attachment formatter between SDK evidence and the owner verifier.
test('W13 English and Arabic checked rows reach W30 exact net verification',stage,async t=>{
  const {run,close}=desktopConnection()
  t.after(close)
  assert.deepEqual(await run({op:'connect',allow}),connected)
  const source=readFileSync(new URL('../packages/report/chat.js',import.meta.url),'utf8')
  const renderer=source.slice(source.indexOf('  function invoiceDraft('),source.indexOf('  function attachmentMenu('))
  for(const language of ['en','ar']){
    const tr=(en,ar)=>language==='en'?en:ar
    const draft=runInNewContext(renderer+';invoiceDraft',{tr})
    for(const [fixture,total] of [['report-01','95.00'],['report-02','120.05'],['report-03','41.75']]){
      const result=await run({op:'evidence',fixture,language})
      const rows=draft(result.source)
      const question=tr('What is the net total after discounts?','ما هو الصافي بعد الخصومات؟')
      const input=rows+'\n'+question
      assert.equal(sampleNet(input),total)
      assert.equal(sampleNet(input.replace(/\d+\.\d{2}/,'999.99')),undefined)
      assert.equal(sampleNet(rows+'\n'+input),undefined)
    }
  }
})

import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

// Adapt W30.channel's private fork and challenge. Use the real approved
// local report peer. Only the owner chooses the grant scope.
test('W13 connection consent stays with the focused chat, rejects stale commands and does not follow a bot switch',stage,async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-mcp-chat-'))
  const worker=fork(new URL('../apps/shell/chat-worker.mjs',import.meta.url),[root],{execArgv:[],windowsHide:true})
  t.after(async()=>{
    if(worker.connected){
      const exited=once(worker,'exit')
      worker.disconnect()
      await exited
    }
    rmSync(root,{recursive:true,force:true,maxRetries:5})
  })
  const pending=new Map()
  let serial=0,hold=0,release
  worker.on('message',message=>{
    if(message.authorityCheck){
      if(hold&&--hold===0)return release(message.authorityCheck)
      return worker.send({authorityReply:message.authorityCheck})
    }
    pending.get(message.id)?.(message)
    pending.delete(message.id)
  })
  worker.on('exit',()=>{for(const done of pending.values())done({error:'OFFLINE'})})
  function send(command){
    const id=++serial
    return new Promise(resolve=>{pending.set(id,resolve);worker.send({id,command})})
  }
  const call=(op,revision)=>send({op:'connection',revision,command:op==='connect'?{op,allow}:{op}})
  const first=(await send({op:'state'})).value
  assert.equal((await call('connect')).error,'STALE')
  assert.equal((await call('connect',first.revision)).value.state,'connected')
  const saved=(await send({op:'draft',text:'Review',revision:first.revision})).value
  assert.equal((await call('status',saved.revision)).value.state,'connected')
  const second=(await send({op:'new',revision:saved.revision})).value
  assert.equal((await call('connect',saved.revision)).error,'STALE')
  assert.equal((await call('status',second.revision)).value.state,'disconnected')
  assert.equal((await call('connect',second.revision)).value.state,'connected')
  for(const op of ['cancel','revoke']){
    const challenge=new Promise(resolve=>{release=resolve;hold=2})
    const result=send({op:'connection',revision:second.revision,
      command:{op:'evidence',fixture:'report-01',language:'en'}})
    const proof=await challenge
    const retired=await call(op,second.revision)
    worker.send({authorityReply:proof})
    const late=await result
    assert.equal(late.value,undefined)
    assert.equal(late.error,'STALE')
    if(op==='revoke')assert.equal(retired.value.state,'revoked')
  }
  assert.equal((await call('connect',second.revision)).value.state,'connected')
  const next=(await send({op:'bot',name:'Other',provider:'ollama',model:'small',revision:second.revision})).value
  assert.equal((await call('status',next.revision)).value.state,'disconnected')
})
