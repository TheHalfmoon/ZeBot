import test from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

function fixture(t,challenge){
  const root=mkdtempSync(join(tmpdir(),'ze-channel-'))
  let worker,serial=0
  const pending=new Map()
  const frames=[]
  async function close(){
    if(!worker?.connected)return
    const exited=once(worker,'exit')
    worker.disconnect()
    await exited
  }
  t.after(async()=>{await close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  async function launch(){
    await close()
    worker=fork(new URL('../apps/shell/chat-worker.mjs',import.meta.url),[root],{
      windowsHide:true,execArgv:['--permission','--allow-fs-read='+process.cwd(),'--allow-fs-read='+root,'--allow-fs-write='+root]
    })
    worker.on('message',frame=>{
      if(frame.authorityCheck){
        if(challenge)challenge(worker,frame.authorityCheck)
        else worker.send({authorityReply:frame.authorityCheck})
        return
      }
      frames.push(frame)
      if(frame.event)return
      pending.get(frame.id)?.resolve(frame)
      pending.delete(frame.id)
    })
    worker.on('exit',code=>{
      for(const p of pending.values())p.reject(Error('Worker exit '+code))
      pending.clear()
    })
  }
  function send(op,revision,args={}){
    const id=++serial
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject})
      worker.send({id,command:{op,revision,...args}})
    })
  }
  return {launch,send,frames}
}

test('W30 stale focus, duplicate requests and silent worker restarts cannot mutate a thread',async t=>{
  const {launch,send}=fixture(t)
  await launch()
  const initial=(await send('state')).value
  assert.ok(initial.revision)
  assert.equal((await send('state')).value.revision,initial.revision)
  assert.equal((await send('new')).error,'STALE')
  const results=await Promise.all([send('new',initial.revision),send('delete',initial.revision)])
  const next=results[0].value
  assert.notEqual(next.revision,initial.revision)
  assert.equal(results[1].error,'STALE')
  assert.equal((await send('draft',initial.revision,{text:'wrong thread'})).error,'STALE')
  assert.equal((await send('state')).value.draft,'')
  await launch()
  assert.equal((await send('delete',next.revision)).error,'STALE')
  const restored=(await send('state')).value
  assert.notEqual(restored.revision,next.revision)
  assert.equal(restored.current.id,next.current.id)
  assert.equal(restored.threads.length,2)
  assert.equal((await send('draft',restored.revision,{text:'fresh'})).value.draft,'fresh')
  assert.notEqual((await send('models',undefined,{provider:'invalid'})).error,'STALE')
})

test('W30 immediate adapter refusal cannot publish a later stale running state',async t=>{
  const {launch,send,frames}=fixture(t)
  await launch()
  const initial=(await send('state')).value
  // Rejected by local.safeName before discovery. No network access is granted.
  const configured=(await send('configure',initial.revision,{provider:'ollama',model:'synthetic-cloud'})).value
  const start=await send('start',configured.revision,{text:'Controlled failure'})
  const current=(await send('state')).value
  const terminal=frames.find(frame=>frame.event?.state)
  assert.equal(terminal.event.error,'MODEL_UNAVAILABLE')
  assert.equal(terminal.event.state.running,false)
  assert.ok(terminal.event.state.revision)
  assert.notEqual(terminal.event.state.revision,configured.revision)
  assert.deepEqual(current,terminal.event.state)
  if(frames.indexOf(terminal)<frames.indexOf(start))assert.deepEqual(start.value,current)
  else assert.notEqual(start.value.revision,current.revision)
  assert.equal((await send('stop',configured.revision)).error,'STALE')
  assert.equal((await send('state')).value.messages.length,1)
})

test('W19 simulated device grants expire on worker restart even when the device ID is reused',async t=>{
  const {launch,send}=fixture(t)
  await launch()
  let revision=(await send('state')).value.revision
  const devices=command=>send('devices',revision,{command})
  const list=async()=> (await devices({op:'list'})).value
  const register=async()=> (await devices({op:'register',name:'Tablet',revision:(await list()).revision})).value
  const first=await register()
  const id=first.items[0].id
  const probe={op:'probe',scope:'preview',id,revision:first.revision}
  assert.ok((await devices(probe)).error)
  const once={...probe,op:'testOnce'}
  const tested=(await devices(once)).value
  assert.match(tested.receipt.display,/95[.]00/)
  assert.equal(tested.receipt.once,true)
  assert.deepEqual(tested.items[0].permissions,[])
  assert.equal((await devices(once)).error,'STALE')
  assert.ok((await devices({...probe,revision:tested.revision})).error)
  const allow={op:'consent',id,scope:'preview',allow:true,revision:tested.revision}
  const permitted=(await devices(allow)).value
  assert.equal((await devices(allow)).error,'STALE')
  const result=(await devices({...probe,revision:permitted.revision})).value
  assert.match(result.receipt.display,/95[.]00/)
  const revoke={op:'revoke',id,revision:result.revision}
  await launch()
  assert.equal((await devices({op:'list'})).error,'STALE')
  revision=(await send('state')).value.revision
  assert.equal((await list()).items.length,0)
  const next=await register()
  assert.equal(next.items[0].id,id)
  assert.notEqual(next.items[0].fingerprint,first.items[0].fingerprint)
  assert.equal((await devices(revoke)).error,'STALE')
  assert.ok((await devices({...probe,revision:next.revision})).error)
  assert.equal((await devices({...revoke,revision:next.revision})).value.items.length,0)
})

test('W30 renderer payloads cannot authorize local discovery or block unrelated state reads',{timeout:30000},async t=>{
  const received=Promise.withResolvers()
  const {launch,send}=fixture(t,(worker,nonce)=>{
    worker.send({authorityReply:'different'})
    received.resolve(nonce)
  })
  await launch()
  const initial=(await send('state')).value
  const pending=send('models',undefined,{provider:'ollama-local'})
  const nonce=await received.promise
  const state=await send('state',initial.revision,{authorityReply:nonce})
  assert.equal(state.value.revision,initial.revision)
  assert.equal((await pending).error,'DENIED')
})
