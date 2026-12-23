import test from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync,mkdirSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'

// W06 worker harness with explicit profile reopen and private IPC binding.
function profile(t){
  const root=mkdtempSync(join(tmpdir(),'ze-history-'))
  let child
  const stop=async()=>{
    if(child?.connected){
      const exited=once(child,'exit')
      child.disconnect()
      await exited
    }
  }
  t.after(async()=>{await stop();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  async function start(){
    await stop()
    child=fork(resolve('packages/report/worker.mjs'),[root],{execArgv:[],windowsHide:true})
  }
  async function request(action,language='en',review,slot='1'){
    const payload=action==='history'?action:[action,language,'2026-12-23',slot,...(review?[review]:[])]
    const response=once(child,'message')
    child.send({action,payload,input:resolve('fixtures/report-02.json')})
    return (await response)[0].result
  }
  return {root,start,request}
}

test('W30 real report activity survives restart without exposing file paths or decision tokens',async t=>{
  const {start,request}=profile(t)
  await start()
  assert.equal(await request('history'),null)
  await request('bind')
  assert.deepEqual(await request('history'),{events:[]})
  const first=await request('prepare')
  const paused=await request('pause','en',first.decision.reviewKey)
  assert.equal(await request('approve','en',first.decision.reviewKey),null)
  const resumed=await request('resume','en',paused.decision.reviewKey)
  assert.equal((await request('approve','en',resumed.decision.reviewKey)).state,'verified')
  await request('choose')
  const second=await request('prepare','ar')
  assert.equal((await request('cancel','ar',second.decision.reviewKey)).state,'cancelled')
  await start()
  assert.equal(await request('history'),null)
  await request('bind')
  const en={date:'2026-12-23',slot:'1',language:'en',fixture:'report-01'}
  const ar={...en,fixture:'report-02',language:'ar'}
  assert.deepEqual(await request('history'),{events:[
    {...en,action:'prepare',total:9500},{...en,action:'pause'},{...en,action:'resume'},
    {...en,action:'approve',total:9500},{...ar,action:'prepare',total:12005},{...ar,action:'cancel'}
  ]})
})
test('A failed W30 projection cannot change or replay a verified W06 save',async t=>{
  const {root,start,request}=profile(t)
  mkdirSync(join(root,'report-thread.sqlite'))
  await start()
  await request('bind')
  const first=await request('prepare')
  const saved=await request('save','en',first.decision.reviewKey)
  assert.equal(saved.state,'verified')
  assert.equal(await request('history'),null)
  assert.equal(await request('save','en',first.decision.reviewKey),null)
  assert.deepEqual(await request('open'),saved)
  assert.equal(readdirSync(join(root,'reports')).length,1)
})
