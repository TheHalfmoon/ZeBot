// Run manually in an isolated Node process. Real W02 children and original timeout.
// Delay delivery of the bridge reply until the owner's exit, then let runCase continue.
import cp from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {once} from 'node:events'
import assert from 'node:assert/strict'

const fork=cp.fork
let first, started, delayed=false, failure
cp.fork=(path,args,options)=>{
  const child=fork(path,args,options)
  if(!first){
    first=child
    first.on('error',error=>{failure=error})
    started=performance.now()
    console.log('watchdog',options.timeout,options.killSignal)
    first.on('exit',(code,signal)=>console.log('owner exit',code,signal,Math.round(performance.now()-started)))
  }
  if(args[0]==='bridge'){
    const emit=child.emit
    child.emit=function(event,...data){
      if(event==='message' && data[0]?.type==='forward'){
        assert.equal(first.connected,true)
        delayed=true
        once(first,'exit').then(()=>emit.call(child,event,...data))
        return true
      }
      return emit.call(child,event,...data)
    }
  }
  return child
}
syncBuiltinESMExports()
try {
  const {runCase}=await import('../../../labs/owner-spike/controls.ts')
  await assert.rejects(runCase('B','after-outbox'),error=>{
    error=failure??error
    console.log(error.code,error.stack.split('\n').find(s=>s.includes('controls.ts:')))
    return delayed && !first.connected && performance.now()-started>=29900 &&
      error.code==='ERR_IPC_CHANNEL_CLOSED' && error.stack.includes('controls.ts:86:')
  })
} finally {cp.fork=fork;syncBuiltinESMExports()}
