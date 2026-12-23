import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {isMainThread,Worker,parentPort,workerData} from 'node:worker_threads'
import {openOwner} from '../apps/owner/index.ts'
import {ConnectionRegistry} from '../packages/policy/session.ts'
import {DecisionInbox} from '../apps/inbox/index.ts'

// Only the main thread owns W05. Both competing writers run the real inbox
// with separate SQLite connections. The synchronous RPC blocks inside decide's
// BEGIN IMMEDIATE until the other writer observes genuine SQLITE_BUSY.
if(!isMainThread){
  const {file,ticket}=workerData
  const registry=new ConnectionRegistry(()=>performance.now())
  const capability=registry.issue('alice','desktop')
  const owner={
    privateViewAllowed(workspace,principal){
      const response=new Int32Array(new SharedArrayBuffer(4))
      parentPort.postMessage({workspace,principal,response})
      assert.notEqual(Atomics.wait(response,0,0,30000),'timed-out')
      return Atomics.load(response,0)===1
    }
  }
  const inbox=new DecisionInbox({file,workspace:'office',owner,now:()=>1000,
    authorize:connection=>{
      const identity=registry.lookup(connection)
      if(identity?.channel==='desktop')return {principal:identity.principal,private:true}
    }})
  const view=inbox.view(capability)
  parentPort.on('message',action=>{
    if(action==='retry'){
      assert.throws(()=>view.decide(ticket,'approve'),/Decision unavailable/)
      inbox.close()
      parentPort.postMessage('stale')
      parentPort.close()
      return
    }
    try{
      const result=view.decide(ticket,'approve')
      assert.equal(result.state,'approved')
      inbox.close()
      parentPort.postMessage('approved')
      parentPort.close()
    }catch(error){
      assert.equal(error.errcode,5,error.stack)
      parentPort.postMessage('busy')
    }
  })
  parentPort.postMessage('ready')
}else test('AW08 simultaneous writers contend on disk and the losing revision cannot resume',{timeout:90000},async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-race-'))
  for(const name of ['witness','data'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
    workspace:'office',ownerKey:'owner-key',profile:'profile-synthetic',wallClock:()=>1000})
  const file=join(root,'private.sqlite')
  const inbox=new DecisionInbox({workspace:'office',file,owner,now:()=>1000,
    authorize:connection=>connection==='desktop'?{principal:'alice',private:true}:undefined})
  const workers=[]
  t.after(async()=>{
    await Promise.all(workers.map(worker=>worker.terminate()))
    inbox.close()
    owner.close()
    rmSync(root,{recursive:true,force:true})
  })
  const view=inbox.view('desktop')
  const ticket=view.propose({id:'race',agent:'Ze',effect:'Prepare',destination:'desk',account:'demo',
    expires:5000,inputs:'a'.repeat(64)})
  const ready=new Set()
  let held,loser
  function authorize({workspace,principal,response}){
    const allowed=owner.privateViewAllowed(workspace,principal)
    Atomics.store(response,0,allowed?1:-1)
    Atomics.notify(response,0)
  }
  await Promise.all([0,1].map(()=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{file,ticket}})
    workers.push(worker)
    worker.on('error',reject)
    worker.on('exit',code=>code===0?resolve():reject(Error('Worker exit '+code)))
    worker.on('message',message=>{
      try{
        if(message==='ready'){
          ready.add(worker)
          if(ready.size===2)for(const w of workers)w.postMessage('start')
        }else if(message==='busy'){
          loser=worker
          if(held)authorize(held)
        }else if(message==='approved'){
          assert.ok(loser && loser!==worker)
          loser.postMessage('retry')
        }else if(message==='stale'){
          assert.equal(worker,loser)
        }else if(!ready.has(worker)||worker===loser)authorize(message)
        else{
          held=message
          if(loser)authorize(message)
        }
      }catch(error){reject(error)}
    })
  })))
  assert.ok(held && loser)
  const log=view.history(ticket.id)
  assert.deepEqual(log.map(row=>row.state),['pending','approved'])
  assert.equal(view.consume(log[1]).state,'consumed')
  assert.throws(()=>view.consume(log[1]))
})
