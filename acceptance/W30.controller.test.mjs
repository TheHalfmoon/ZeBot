import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {controller} from '../apps/shell/controller.mjs'

test('W30 only the local adapter can publish an answer, stopped streams cannot cross threads',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-stream-'))
  const events=[],calls=[]
  const c=controller(root,e=>events.push(e),{generate:async request=>{
    calls.push(request)
    request.onToken('A')
    await new Promise(resolve=>setImmediate(resolve))
    request.onToken('B')
    return 'AB'
  }})
  t.after(()=>{c.close();rmSync(root,{recursive:true,force:true})})
  await assert.rejects(c.run({op:'finish',text:'injected'}))
  await c.run({op:'configure',model:'m',provider:'ollama-local'})
  const first=await c.run({op:'start',text:'One'})
  assert.equal(first.running,true)
  assert.equal(calls[0].model,'m')
  assert.equal(calls[0].messages.at(-1).content,'One')
  const stopped=await c.run({op:'stop'})
  assert.equal(stopped.running,false)
  await c.run({op:'new'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal((await c.run({op:'state'})).messages.length,0)
  assert.ok(!events.some(e=>e.delta==='B'))
  await c.run({op:'start',text:'Two'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(events.at(-1).state.messages.at(-1).content,'AB')
  assert.ok(!calls[1].messages.some(m=>m.content==='One'))
})

test('Cancelled prompts and malformed streams never enter later context',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-interrupt-'))
  const events=[],calls=[]
  const c=controller(root,e=>events.push(e),{generate:async request=>{
    calls.push(request)
    request.onToken(calls.length===1?'bad\0text':'ok')
    return 'ok'
  }})
  t.after(()=>{c.close();rmSync(root,{recursive:true,force:true})})
  await c.run({op:'configure',model:'m',provider:'ollama-local'})
  await c.run({op:'start',text:'do not replay'})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(events.at(-1).state.running,false)
  assert.equal(events.at(-1).state.messages[0].interrupted,true)
  await c.run({op:'start',text:'next'})
  assert.deepEqual(calls[1].messages.filter(m=>m.role!=='system'),[{role:'user',content:'next'}])
})

test('An unfinished prompt cannot enter a new request after owner restart',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-restore-'))
  const {openChat}=await import('../apps/shell/chat.mjs')
  const store=openChat(root)
  store.run({op:'configure',model:'m',provider:'ollama'})
  store.run({op:'start',text:'unfinished'})
  store.close()
  let sent
  const c=controller(root,()=>{},{generate:async args=>{sent=args.messages;return 'done'}})
  t.after(()=>{c.close();rmSync(root,{recursive:true,force:true})})
  await c.run({op:'start',text:'fresh'})
  assert.deepEqual(sent.slice(1),[{role:'user',content:'fresh'}])
})
