import test from 'node:test'
import assert from 'node:assert/strict'
import {fork,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync,mkdirSync,readdirSync,renameSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'

import {createReportSession} from '../packages/report/durable.ts'
import {DecisionInbox} from '../apps/inbox/index.ts'
import {ConnectionRegistry} from '../packages/policy/session.ts'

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
  return {root,start,stop,request}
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

// Adapt W30's two-controller negative case to the actual desktop worker,
// W08 decision store and W06 CLI. Only the owner changes the review window.
test('W30 offline desktop refuses pre-correction approval and CLI reopening needs no projection',async t=>{
  const {root,start,stop,request}=profile(t)
  await start()
  await request('bind')
  const original=await request('prepare')
  await stop()
  const id='desk-en-20261223-1'
  const session=createReportSession(root)
  const registry=new ConnectionRegistry(()=>performance.now())
  const review=registry.issue('report-operator','report-inbox')
  let inbox
  const expires=original.decision.expires-60000
  try{
    assert.equal(session.resume(),true)
    inbox=new DecisionInbox({file:join(root,'decisions.sqlite'),workspace:'report-workspace',
      owner:session.authority(),now:Date.now,authorize:handle=>{
        const actor=registry.lookup(handle)
        if(actor?.channel==='report-inbox')return {principal:actor.principal,private:true}
      }})
    const view=inbox.view(review)
    const [ticket]=view.list('Ze')
    assert.equal(ticket.id,id)
    assert.equal(ticket.digest,original.decision.digest)
    const {revision,digest,state,...proposal}=ticket
    const corrected=view.correct(ticket,{...proposal,expires})
    assert.equal(corrected.revision,revision+1)
    assert.throws(()=>view.decide(ticket,'approve'))
  }finally{
    registry.close(review)
    inbox?.close()
    session.close()
  }
  await start()
  await request('bind')
  assert.equal(await request('approve','en',original.decision.reviewKey),null)
  const next=await request('prepare')
  assert.equal(next.decision.expires,expires)
  assert.equal(next.decision.revision,original.decision.revision+1)
  assert.notEqual(next.decision.digest,original.decision.digest)
  assert.equal(await request('save','en',original.decision.reviewKey),null)
  assert.deepEqual(readdirSync(join(root,'reports')),[])
  const verified=await request('approve','en',next.decision.reviewKey)
  assert.equal(verified.state,'verified')
  await stop()
  // Move only the closed disposable projection aside. Retain W05/W08 state.
  for(const name of readdirSync(root).filter(n=>/^report-thread\.sqlite(?:-(?:wal|shm|journal))?$/.test(n)))
    renameSync(join(root,name),join(root,'discarded-'+name))
  const opened=spawnSync(process.execPath,[resolve('packages/report/durable.ts'),'open',root,id,
    'en','2026-12-23',resolve('fixtures/report-01.json')],{encoding:'utf8',windowsHide:true,
      env:{...process.env,ZEBOT_REPORT_JSON:'1'}})
  assert.equal(opened.status,0)
  assert.deepEqual(JSON.parse(opened.stdout),verified)
  await start()
  await request('bind')
  assert.deepEqual(await request('history'),{events:[]})
  assert.equal(await request('approve','en',next.decision.reviewKey),null)
  assert.deepEqual(await request('open'),verified)
  assert.deepEqual(readdirSync(join(root,'reports')),['report-'+id+'.json'])
})
