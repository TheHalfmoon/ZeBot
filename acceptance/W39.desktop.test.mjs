// W30 private desktop channel with networking denied. No model or scheduler.
import test from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {openChat} from '../apps/shell/chat.mjs'

function profile(t){
  const root=mkdtempSync(join(tmpdir(),'ze-workflow-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}))
  return root
}
const request=id=>({op:'workflowPreview',id,steps:[1,2],submit:true,present:true})
test('W39 desktop uses disposable simulation, fixed field roles and no persisted grants',t=>{
  const root=profile(t)
  const chat=openChat(root)
  try{
    const state=chat.run()
    const files=readdirSync(root)
    const preview=patch=>chat.run({...request(state.current.id),...patch})
    const versions=new Set()
    for(const steps of [[1],[2],[1,2],[2,1]])for(const submit of [false,true]){
      const result=preview({steps,submit})
      assert.match(result.version,/^[a-f0-9]{64}$/)
      versions.add(result.version)
      assert.deepEqual(result,{version:result.version,state:submit?'submit-review':'preview',steps:submit?[...steps,3]:steps})
      assert.deepEqual(preview({steps,submit,present:false}),{version:result.version,state:'condition-false',steps:[]})
    }
    assert.equal(versions.size,8)
    for(const steps of [[],[3],[2,2],[1,1],[1,2,3],['1'],[true],[0],[-1],null,'1',Array(1)])
      assert.throws(()=>preview({steps}))
    for(const patch of [{submit:1},{present:'true'},{present:undefined},{id:'other'},{role:'submit'},
      {trigger:'weekly'},{grant:true},{target:'control-4'},{script:'never'}])assert.throws(()=>preview(patch))
    assert.deepEqual(chat.run(),state)
    assert.deepEqual(readdirSync(root),files)
  }finally{chat.close()}
  const db=new DatabaseSync(join(root,'conversations.sqlite'),{readOnly:true})
  try{
    assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('workflow_history','recipe_active','bundles')").all(),[])
  }finally{db.close()}
})

test('W39 desktop rejects wrong focus, archived, running, disconnected and paused contexts',t=>{
  const chat=openChat(profile(t))
  try{
    const route={provider:'ollama',model:'local:sample'}
    const initial=request(chat.run().current.id)
    const current=request(chat.run({op:'configure',...route}).current.id)
    if(current.id===initial.id)chat.run({op:'new'})
    assert.throws(()=>chat.run(initial))
    chat.run({op:'select',id:current.id})
    chat.run({op:'archive'})
    assert.throws(()=>chat.run(current))
    chat.run({op:'archive'})
    chat.run({op:'start',text:'test'})
    assert.throws(()=>chat.run(current))
    chat.run({op:'finish',text:'done'})
    chat.run({op:'disconnect'})
    assert.throws(()=>chat.run(current))
    const bot=chat.run({op:'bot',name:'Sample',...route}).current
    chat.run({op:'pauseBot',id:bot.botId,paused:true})
    assert.throws(()=>chat.run(request(bot.id)))
  }finally{chat.close()}
})

test('W39 private fork checks the current revision and authority, preserving revision on preview',async t=>{
  const root=profile(t)
  const worker=fork(new URL('../apps/shell/chat-worker.mjs',import.meta.url),[root],{
    windowsHide:true,execArgv:['--permission','--allow-fs-read='+process.cwd(),'--allow-fs-read='+root,'--allow-fs-write='+root]
  })
  let checks=0,serial=0
  async function send(command){
    const id=++serial
    worker.send({id,command})
    for(;;){
      const [frame]=await once(worker,'message',{signal:AbortSignal.timeout(10000)})
      if(frame.authorityCheck){
        checks++
        worker.send({authorityReply:frame.authorityCheck})
      }else{
        assert.equal(frame.id,id)
        return frame
      }
    }
  }
  try{
    const {current,revision}=(await send({op:'state'})).value
    const command={...request(current.id),revision}
    assert.equal((await send({...command,revision:'stale'})).error,'STALE')
    assert.equal((await send({...command,revision:undefined})).error,'STALE')
    const result=await send(command)
    assert.equal(result.value.state,'submit-review')
    assert.deepEqual(result.value.steps,[1,2,3])
    assert.equal(result.value.revision,revision)
    assert.equal(checks,2)
    assert.equal((await send({op:'state'})).value.revision,revision)
    const changed=(await send({op:'new',revision})).value
    assert.equal((await send(command)).error,'STALE')
    assert.ok((await send({...command,revision:changed.revision})).error)
  }finally{
    if(worker.connected){
      const exited=once(worker,'exit')
      worker.disconnect()
      await exited
    }
  }
})
