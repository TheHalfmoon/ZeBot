import {createHash} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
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
  function send(op,revision,args={},memoryFile=false){
    const id=++serial
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject})
      worker.send({id,memoryFile,command:{op,revision,...args}})
    })
  }
  async function kill(){
    const exited=once(worker,'exit')
    worker.kill()
    await exited
  }
  return {launch,send,frames,kill,root}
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

test('W19 reviewed counter targets only its original installation and exact active grant',async t=>{
  const {launch,send}=fixture(t)
  await launch()
  const revision=(await send('state')).value.revision
  const call=command=>send('devices',revision,{command})
  let state=(await call({op:'list'})).value
  const step=async(op,fields={})=>{
    const frame=await call({op,...fields,revision:state.revision})
    assert.ok(frame.value,frame.error)
    state=frame.value
  }
  await step('register',{name:'Tablet'})
  const {id,fingerprint}=state.items[0]
  const target={scope:'bell',id}
  await step('consent',{...target,allow:true})
  assert.ok((await call({op:'probe',...target,revision:state.revision})).error)
  await step('reviewCounter',target)
  assert.deepEqual(state.pending,{...target,fingerprint,bells:0})
  const old={op:'confirmCounter',...target,revision:state.revision}
  assert.ok((await call({...old,id:'2'})).error)
  assert.ok((await call({...old,scope:'status'})).error)
  await step('cancelCounter',target)
  assert.equal(state.items[0].bells,0)
  assert.equal((await call(old)).error,'STALE')
  await step('reviewCounter',target)
  await step('consent',{...target,allow:false})
  assert.equal(state.pending,undefined)
  await step('consent',{...target,allow:true})
  assert.ok((await call({...old,revision:state.revision})).error)
  await step('reviewCounter',target)
  const replay={...old,revision:state.revision}
  await step('confirmCounter',target)
  assert.equal(state.receipt.bells,1)
  assert.equal((await call(replay)).error,'STALE')
  await step('reviewCounter',target)
  assert.equal(state.pending.bells,1)
  const revoked={...old,revision:state.revision}
  await step('revoke',{id})
  await step('register',{name:'Tablet'})
  const replacement=state.items[0]
  assert.notEqual(replacement.fingerprint,fingerprint)
  assert.equal(replacement.bells,0)
  assert.deepEqual(replacement.permissions,[])
  assert.equal(state.pending,undefined)
  assert.equal((await call(revoked)).error,'STALE')
  assert.ok((await call({...revoked,id:replacement.id,revision:state.revision})).error)
  await step('list')
  assert.equal(state.items[0].bells,0)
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

test('W30 desktop resumes verified blocks at sequence 12 after worker loss and inserts one copy',async t=>{
  const {launch,send,kill,root}=fixture(t)
  await launch()
  const initial=(await send('state')).value
  const id=initial.current.id
  const entries=[{name:'private-sample.txt',text:'PRIVATE-EXAMPLE'}]
  const remaining=10240-Buffer.byteLength(JSON.stringify(entries))
  entries[0].text+='"'.repeat(Math.floor(remaining/2))+'x'.repeat(remaining%2)
  const data=Buffer.from(JSON.stringify(entries))
  const digest=createHash('sha256').update(data).digest('hex')
  let state=initial
  const issue=(action,fields={})=>send('review',state.revision,{id,seq:state.review.seq,
    language:state.review.pending?.language??'ar',handle:state.review.pending?.handle,action,...fields})
  const advance=async(action,fields)=>{
    const result=await issue(action,fields)
    assert.equal(result.error,undefined)
    state=result.value
  }
  await advance('begin',{total:data.length,digest,count:1})
  const chunk=offset=>advance('chunk',{offset,bytes:[...data.subarray(offset,offset+512)]})
  for(let i=0;i<5120;i+=512)await chunk(i)
  await advance('language',{language:'en'})
  assert.equal(state.review.seq,12)
  const before=state
  const insert={expected:'',entries,keep:[0]}
  assert.ok((await issue('insert',insert)).error)
  assert.ok((await issue('chunk',{offset:0,bytes:[0]})).error)
  await kill()
  for(const file of readdirSync(root).filter(name=>name.startsWith('conversations.sqlite'))){
    const contents=readFileSync(join(root,file))
    assert.ok(!contents.includes('private-sample')&&!contents.includes('PRIVATE-EXAMPLE'))
  }
  await launch()
  state=(await send('state')).value
  assert.equal(state.current.id,id)
  assert.deepEqual(state.review,before.review)
  assert.equal(state.review.pending.received,5120)
  assert.equal(state.review.pending.origin,'ar')
  assert.equal(state.review.pending.language,'en')
  assert.equal((await send('review',before.revision,{action:'discard'})).error,'STALE')
  for(let i=5120;i<data.length;i+=512)await chunk(i)
  assert.ok((await issue('insert',{...insert,entries:[{...entries[0],text:'different'}]})).error)
  assert.ok((await issue('insert',{...insert,keep:[0,0]})).error)
  assert.equal((await issue('insert',{...insert,expected:'changed'})).error,'STALE')
  const previous=state
  await advance('insert',insert)
  assert.equal(state.review.pending,null)
  assert.equal(state.draft.match(/PRIVATE-EXAMPLE/g).length,1)
  await kill()
  await launch()
  state=(await send('state')).value
  assert.equal(state.current.id,id)
  assert.equal(state.draft.match(/PRIVATE-EXAMPLE/g).length,1)
  assert.equal((await issue('insert',{...insert,seq:previous.review.seq})).error,'STALE')
  await advance('begin',{total:data.length,digest,count:1})
  await advance('discard')
  await advance('begin',{total:data.length,digest,count:2})
  await advance('remove',{index:1})
  await launch()
  state=(await send('state')).value
  assert.deepEqual(state.review.pending.keep,[0])
  assert.ok((await issue('remove',{index:1})).error)
  await advance('remove',{index:0})
  assert.equal(state.review.pending,null)
})

test('W12 memory file authority stays outside renderer commands and expires before owner access',{timeout:20000},async t=>{
  let challenges=0
  const {launch,send}=fixture(t,()=>{challenges++})
  await launch()
  const {revision}=(await send('state')).value
  const command={save:true,memoryFile:true}
  assert.equal((await send('privateMemoryFile',revision,command)).error,'DENIED')
  assert.equal(challenges,0)
  const result=await send('privateMemoryFile',revision,command,true)
  assert.equal(result.error,'DENIED')
  assert.equal(challenges,1)
  assert.equal(result.repairData,undefined)
  assert.equal(result.value,undefined)
})

test('W30 a correction survives loss of the controller without sending or overwriting either original draft',async t=>{
  const {launch,send,kill}=fixture(t)
  await launch()
  const initial=(await send('state')).value
  const selected=(await send('configure',initial.revision,{provider:'ollama',model:'synthetic-cloud'})).value
  const first=(await send('start',selected.revision,{text:'12 + 5'})).value
  const second=(await send('start',first.revision,{text:'17 + 25'})).value
  assert.equal(second.messages.length,4)
  const id=second.current.id
  const rev=(await send('draft',second.revision,{text:'Unrelated original draft'})).value.revision
  const change={id,index:2,expected:'17 + 25',text:'17 + 26'}
  await kill()
  await launch()
  assert.equal((await send('branchDraft',rev,change)).error,'STALE')
  const fresh=(await send('state')).value
  assert.equal(fresh.current.id,id)
  for(const invalid of [{index:3},{id:'wrong'},{expected:'superseded'},{index:0},{text:' '}]){
    assert.ok((await send('branchDraft',fresh.revision,{...change,...invalid})).error)
  }
  const edited=(await send('branchDraft',fresh.revision,change)).value
  assert.equal(edited.running,false)
  assert.equal(edited.threads.length,fresh.threads.length+1)
  assert.deepEqual(edited.messages,first.messages)
  assert.equal(edited.draft,change.text)
  await kill()
  await launch()
  assert.equal((await send('branchDraft',fresh.revision,change)).error,'STALE')
  const reopened=(await send('state')).value
  assert.equal(reopened.current.id,edited.current.id)
  assert.equal(reopened.draft,change.text)
  assert.deepEqual(reopened.messages,first.messages)
  const original=(await send('select',reopened.revision,{id})).value
  assert.equal(original.draft,'Unrelated original draft')
  assert.deepEqual(original.messages,second.messages)
})

test('W23 compare only complete reviewed bytes, preserve draft and retire removed sources',async t=>{
  const {launch,send}=fixture(t)
  await launch()
  let state=(await send('state')).value
  const id=state.current.id
  const entries=[{name:'a.txt',text:'SAR 10.20\nOnly first'},{name:'b.txt',text:'SAR 10.21'}]
  const data=Buffer.from(JSON.stringify(entries))
  const digest=createHash('sha256').update(data).digest('hex')
  const issue=(action,fields={})=>send('review',state.revision,{id,seq:state.review.seq,
    language:'en',handle:state.review.pending?.handle,action,...fields})
  async function advance(action,fields){
    const result=await issue(action,fields)
    assert.equal(result.error,undefined)
    state=result.value
  }
  const request={entries,keep:[0,1],line:1}
  await advance('begin',{total:data.length,digest,count:2})
  assert.ok((await issue('compare',request)).error)
  await advance('chunk',{offset:0,bytes:[...data]})
  assert.ok((await issue('compare',{...request,entries:entries.slice().reverse()})).error)
  await advance('compare',request)
  assert.equal(state.comparison.different,true)
  assert.equal(state.comparison.rows[1].quote,'SAR 10.21')
  const save=()=>send('compareExport',state.revision,{id,seq:state.review.seq,language:'en',
    handle:state.review.pending.handle,...request})
  const exported=await save()
  assert.equal(exported.error,undefined)
  const page=JSON.parse(exported.value.data)
  assert.equal(page.format,'ZeBot.comparison.v1')
  assert.deepEqual(page.evidence,state.comparison)
  assert.doesNotMatch(exported.value.data,/Only first|workspace|handle/)
  assert.equal(exported.value.revision,state.revision)
  assert.equal(state.draft,undefined)
  const research={...request,question:'sar'}
  await advance('research',research)
  assert.deepEqual(state.research.rows.map(x=>x.quote),['SAR 10.20','SAR 10.21'])
  assert.deepEqual(state.research.rows.map(x=>x.citation),page.evidence.rows.map(x=>x.citation))
  assert.equal(state.research.truncated,false)
  assert.equal(state.draft,undefined)
  await advance('research',{...research,question:'first'})
  assert.deepEqual(state.research.missing,['b.txt'])
  assert.equal(state.research.rows[0].line,2)
  assert.ok((await issue('research',{...research,entries:entries.slice().reverse()})).error)
  await advance('research',{...research,question:'absent'})
  assert.deepEqual(state.research.rows,[])
  assert.deepEqual(state.research.missing,['a.txt','b.txt'])
  await advance('compare',{...request,line:2})
  assert.equal(state.comparison.rows[1].quote,null)
  assert.equal(state.comparison.rows[1].citation,null)
  await advance('remove',{index:1})
  assert.ok((await issue('research',research)).error)
  assert.ok((await save()).error)
  assert.ok((await issue('compare',request)).error)
  await advance('compare',{...request,keep:[0]})
  assert.equal(state.comparison.rows.length,1)
  await advance('discard')
  assert.equal((await send('state')).value.draft,'')
})

test('W23 phrase results retain Arabic line evidence from each source under the cap',async t=>{
  const {launch,send}=fixture(t)
  await launch()
  let state=(await send('state')).value
  const id=state.current.id
  const entries=[{name:'many.txt',text:'السعر ١٠\n'.repeat(32)},{name:'other.txt',text:'عنوان\nالسعر ١١'},
    {name:'empty.txt',text:'لا يوجد'}]
  const data=Buffer.from(JSON.stringify(entries))
  const digest=createHash('sha256').update(data).digest('hex')
  async function advance(action,fields){
    const result=await send('review',state.revision,{id,seq:state.review.seq,
      language:'ar',handle:state.review.pending?.handle,action,...fields})
    assert.equal(result.error,undefined)
    state=result.value
  }
  await advance('begin',{total:data.length,digest,count:3})
  for(let offset=0;offset<data.length;offset+=512)
    await advance('chunk',{offset,bytes:[...data.subarray(offset,offset+512)]})
  await advance('research',{question:'السعر',entries,keep:[0,1,2]})
  const {rows,truncated,missing}=state.research
  assert.equal(truncated,true)
  assert.equal(rows.length,24)
  assert.equal(rows[1].line,2)
  assert.equal(rows[1].quote,'السعر ١١')
  assert.equal(new Set(rows.map(r=>r.citation)).size,24)
  assert.deepEqual(missing,['empty.txt'])
  assert.equal(state.draft,undefined)
})
