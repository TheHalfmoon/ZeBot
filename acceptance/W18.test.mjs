import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {hash} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {buildBridge,routeIntent} from '../packages/build-bridge/index.ts'
import f from '../fixtures/W18.json' with {type:'json'}

// The external Build fixture owns the work directory. No checkout path
// crosses the bridge. Observe both real dirty trees independently on exit.
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ze-build-'))
  const state={allowed:true,now:1000,base:hash('sha256',f.before),calls:[],cancelled:[],reviewed:0}
  const projects=[f.project,f.other].map(id=>({id,name:'checkout'}))
  state.bot={...f.coordinator,notes:f.sentinel}
  const revisions=new Map(projects.map(({id})=>[id,new Map([f.before,f.after].map(text=>[hash('sha256',text),text]))]))
  const original=({project,base})=>{
    const text=revisions.get(project)?.get(base)
    if(!text)throw Error('Unknown revision')
    return text
  }
  for(const {id} of projects){
    const dir=join(root,id,'checkout')
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,f.file),f.dirty)
    writeFileSync(join(dir,'notes.txt'),f.sentinel)
  }
  const observe=()=>projects.map(({id})=>{
    const dir=join(root,id,'checkout')
    return readdirSync(dir).sort().map(name=>[name,readFileSync(join(dir,name),'utf8')])
  })
  const before=observe(),dbFile=join(root,'jobs.sqlite')
  let db
  const jobs=new Map()
  const adapter={
    listProjects:()=>projects,
    prepare:id=>({project:id,base:state.base}),
    submitTurn:turn=>{
      state.calls.push(turn)
      const dir=join(root,turn.child)
      mkdirSync(dir)
      writeFileSync(join(dir,f.file),original(turn),{flag:'wx'})
      jobs.set(turn.child,{...turn,cursor:1,phase:'running'})
      if(state.lost)throw Error('lost acknowledgment')
    },
    status:child=>jobs.get(child),
    watch:child=>jobs.get(child),
    cancel:child=>{
      if(!state.cancelled.includes(child))state.cancelled.push(child)
      return {child,cancelled:true}
    },
    getPatch:child=>({...jobs.get(child),after:readFileSync(join(root,child,f.file),'utf8'),...state.patch})
  }
  const open=(peer=adapter)=>{
    db?.close()
    db=new DatabaseSync(dbFile)
    return buildBridge(db,{now:()=>state.now,
      allowed:(scope,bot)=>state.allowed&&scope.thread===f.thread&&bot.profile===f.coordinator.profile,
      coordinator:()=>state.bot,
      composer:()=>({isEditing:false,pendingApprovals:[],hasNonPromptContent:false,...state.draft}),
      original,
      review:()=>{state.reviewed++;state.onReview?.();return state.review!==false}},peer)
  }
  const scope={project:f.project,base:state.base,thread:f.thread,request:'request1',expires:2000}
  const start=(bridge,patch={})=>bridge.start(f.instruction,{...scope,...patch})
  function complete(child,after=f.after){
    writeFileSync(join(root,child,f.file),after)
    Object.assign(jobs.get(child),{phase:'ready',cursor:2})
  }
  t.after(()=>{
    db?.close()
    try{assert.deepEqual(observe(),before)}finally{rmSync(root,{recursive:true,force:true})}
  })
  return {open,state,jobs,start,scope,adapter,complete,root}
}

test('PG01–06 PB06 no authority from explanation, template, unscoped instructions or ambiguous name',t=>{
  const {open,state,scope,start}=setup(t),bridge=open()
  assert.equal(bridge.start(f.explain,scope).state,'explain')
  for(const [text,kind] of [['/ze build: fix checkout','edit'],['زيبوت، أصلح اختبار الدفع','edit'],
    ['review checkout','review'],['plan checkout','plan'],['test checkout','test'],
    ['fix checkout and push','release'],['explain how to fix checkout','explain']])assert.equal(routeIntent(text),kind)
  assert.equal(start(bridge,{project:undefined}).state,'pick')
  assert.throws(()=>start(bridge,{project:'checkout'}))
  for(const draft of [{isEditing:true},{pendingApprovals:['pending']},{hasNonPromptContent:true}]){
    state.draft=draft
    assert.equal(start(bridge).state,'hold')
  }
  state.draft={}
  state.allowed=false
  assert.throws(()=>start(bridge))
  assert.deepEqual(state.calls,[])
})

test('AW18 T07 PG07–15 kill after isolated write, reopen by child ID twice and verify one patch',async t=>{
  const {open,start,state,jobs,root}=setup(t)
  state.lost=true
  const bridge=open(),pending=start(bridge,{notes:f.sentinel})
  assert.equal(pending.state,'pending')
  assert.equal(start(bridge).child,pending.child)
  const {child}=pending
  assert.equal(JSON.stringify(state.calls).includes(f.sentinel),false)
  const worker=spawn(process.execPath,['-e',`require('node:fs').writeFileSync('checkout.json',process.argv[1]);process.send('written');setInterval(()=>{},1000)`,f.after],
    {cwd:join(root,child),windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
  t.after(()=>{if(worker.exitCode===null&&!worker.killed)worker.kill()})
  const exit=once(worker,'exit')
  assert.equal((await once(worker,'message',{signal:AbortSignal.timeout(5000)}))[0],'written')
  worker.kill()
  await exit
  assert.equal(open().resume(child).state,'running')
  Object.assign(jobs.get(child),{phase:'ready',cursor:2})
  const result=open().resume(child)
  assert.equal(result.state,'verified')
  assert.equal(result.thread,f.thread)
  assert.equal(result.evidence.before.actual,110)
  assert.equal(result.evidence.after.actual,90)
  assert.equal(result.evidence.regression,true)
  assert.ok(result.evidence.diff.includes(f.after.trim()))
  assert.deepEqual(open().resume(child),result)
  assert.equal(state.reviewed,1)
  assert.equal(state.calls.length,1)
})

test('AW18 R07 stale base, expired scope, revoked access and stale worker cannot return a patch',t=>{
  const {open,start,state,complete,scope,jobs}=setup(t),bridge=open()
  const {child}=start(bridge)
  assert.equal(bridge.resume(child).state,'running')
  complete(child)
  for(const patch of [{project:f.other},{child:'old'},{branch:'main'},{base:'invalid'},{cursor:0},{thread:'other'},{file:'../notes.txt'}]){
    state.patch=patch
    assert.throws(()=>bridge.resume(child))
  }
  state.patch={}
  jobs.get(child).cursor=0
  assert.throws(()=>bridge.resume(child))
  jobs.get(child).cursor=2
  state.base=hash('sha256','new')
  assert.throws(()=>bridge.resume(child))
  assert.throws(()=>start(bridge,{request:'fresh'}))
  state.base=scope.base
  state.allowed=false
  assert.throws(()=>bridge.resume(child))
  state.allowed=true
  state.now=scope.expires
  assert.throws(()=>bridge.resume(child))
  assert.throws(()=>start(bridge,{request:'later'}))
  assert.equal(state.calls.length,1)
  assert.equal(state.reviewed,0)
})

test('PG09 PG15 PG16 PX07 outage preserves coding draft, cancellation survives reboot',t=>{
  const {open,start,state,adapter,scope}=setup(t)
  const draft=start(open(null))
  assert.equal(draft.state,'draft')
  assert.equal(draft.task,'fix checkout')
  assert.deepEqual(draft.scope,scope)
  assert.deepEqual(start(open({...adapter,status:undefined})),draft)
  assert.deepEqual(state.calls,[])
  const bridge=open(),first=start(bridge),second=start(bridge,{project:f.other})
  assert.notEqual(first.child,second.child)
  bridge.cancel(first.child)
  assert.equal(open().resume(first.child).state,'cancelled')
  assert.deepEqual(state.cancelled,[first.child])
  assert.equal(state.calls.length,2)
})

test('W18 rollback preserves work, missing status holds and an old approval cannot be rebound',t=>{
  const {open,start,state,adapter,complete}=setup(t),bridge=open()
  const {child}=start(bridge)
  bridge.stop()
  assert.throws(()=>bridge.resume(child))
  assert.throws(()=>start(bridge,{request:'stopped'}))
  complete(child)
  const outage=open({...adapter,status:()=>undefined})
  assert.deepEqual(outage.resume(child),{state:'pending',child,reason:'ORPHANED_RECEIPT'})
  assert.throws(()=>start(outage,{expires:3000}),/Changed approval/)
  assert.equal(start(outage).child,child)
  assert.equal(open().resume(child).state,'verified')
  assert.equal(state.calls.length,1)
  assert.deepEqual(state.cancelled,[])
})

test('W18 revocation during review prevents release, including replay',t=>{
  const {open,start,state,complete}=setup(t),bridge=open()
  const {child}=start(bridge)
  complete(child)
  state.onReview=()=>{state.allowed=false}
  assert.throws(()=>bridge.resume(child),/Unavailable/)
  assert.throws(()=>open().resume(child),/Unavailable/)
  assert.equal(state.reviewed,1)
})

test('PG10–13 uncorrected, nonreproducing or unreviewed results remain incomplete',t=>{
  const {open,start,complete,state,root}=setup(t),bridge=open()
  const {child}=start(bridge)
  complete(child,f.before)
  assert.equal(bridge.resume(child).state,'incomplete')
  const unreviewed=start(bridge,{request:'unreviewed'})
  complete(unreviewed.child)
  state.review=false
  assert.equal(bridge.resume(unreviewed.child).state,'incomplete')
  state.base=hash('sha256',f.after)
  const next=start(bridge,{request:'alreadyFixed',base:state.base})
  assert.equal(readFileSync(join(root,next.child,f.file),'utf8'),f.after)
  complete(next.child)
  state.review=true
  assert.equal(bridge.resume(next.child).state,'incomplete')
})

test('PB06 owner selects isolated Coding coordinator, template or caller cannot grant access',t=>{
  const {open,start,state}=setup(t),bridge=open()
  for(const change of [{role:'Research'},{profile:'denied'},{context:'shared'}]){
    state.bot={...f.coordinator,...change}
    assert.throws(()=>start(bridge,{coordinator:f.coordinator}))
  }
  state.bot={...f.coordinator,notes:f.sentinel}
  const {child}=start(bridge)
  assert.equal(state.calls.length,1)
  assert.deepEqual(state.calls[0].coordinator,f.coordinator)
  assert.ok(!JSON.stringify(state.calls).includes(f.sentinel))
  state.bot.profile='denied'
  assert.throws(()=>open().resume(child))
})

test('PG16 explicit negotiation transport outage returns draft, policy failures throw',t=>{
  const {open,start,state,adapter}=setup(t)
  const draft=start(open(null))
  for(const method of ['listProjects','prepare']){
    const down=()=>{throw Object.assign(Error('offline'),{code:'ECONNREFUSED'})}
    assert.deepEqual(start(open({...adapter,[method]:down})),draft)
    assert.throws(()=>start(open({...adapter,[method]:()=>{throw Error('denied')}})),/denied/)
    assert.throws(()=>start(open({...adapter,[method]:()=>{state.allowed=false;down()}})),/Unavailable/)
    state.allowed=true
  }
  assert.deepEqual(state.calls,[])
})

test('W18 ready cursor and content remain immutable after failed review and reopen',t=>{
  const {open,start,state,complete,jobs}=setup(t),bridge=open()
  const {child}=start(bridge)
  complete(child)
  state.review=false
  assert.equal(bridge.resume(child).state,'incomplete')
  state.review=true
  jobs.get(child).phase='running'
  assert.throws(()=>open().resume(child))
  complete(child,f.before)
  assert.throws(()=>open().resume(child))
  complete(child)
  assert.equal(open().resume(child).state,'verified')
  assert.equal(state.reviewed,2)
})

test('PG09 disconnected cancellation remains requested until child acknowledgement',t=>{
  const {open,start,state,adapter}=setup(t)
  const {child}=start(open())
  assert.equal(open(null).cancel(child).state,'cancelling')
  assert.equal(open({...adapter,cancel:()=>{throw Error('disconnected')}}).resume(child).state,'cancelling')
  assert.equal(open({...adapter,cancel:()=>({child:'other',cancelled:true})}).resume(child).state,'cancelling')
  assert.equal(open().resume(child).state,'cancelled')
  assert.equal(open().resume(child).state,'cancelled')
  assert.deepEqual(state.cancelled,[child])
})

test('W18 ready status survives interrupted watch, even before patch fetch',t=>{
  const {open,start,adapter,jobs,complete}=setup(t)
  const {child}=start(open())
  complete(child)
  assert.equal(open({...adapter,watch:()=>undefined}).resume(child).state,'pending')
  jobs.get(child).phase='running'
  assert.throws(()=>open().resume(child))
  complete(child)
  assert.equal(open().resume(child).state,'verified')
})

test('W18 interrupted watch preserves the latest running cursor across restart',t=>{
  const {open,start,adapter,jobs,complete}=setup(t)
  const {child}=start(open())
  jobs.get(child).cursor=7
  assert.equal(open({...adapter,watch:()=>undefined}).resume(child).state,'pending')
  complete(child)
  assert.throws(()=>open().resume(child))
  jobs.get(child).cursor=8
  assert.equal(open().resume(child).state,'verified')
})
