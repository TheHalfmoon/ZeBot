import test from 'node:test'
import assert from 'node:assert/strict'
import {reportBridge} from '../packages/report/bridge.cjs'

test('W06 session binds the current window, isolated document, sequence and idle lifetime',()=>{
  let time=0
  const page='file:///report.html'
  const sender={mainFrame:{url:page},isDestroyed:()=>false}
  const event={sender,senderFrame:sender.mainFrame}
  const bridge=reportBridge(sender,page,()=>time)
  assert.throws(()=>bridge.issue({...event,sender:{}}))
  const token=bridge.issue(event)
  const call={token,sequence:1,payload:['prepare','en','2028-02-29','1']}
  assert.throws(()=>bridge.issue(event))
  assert.throws(()=>bridge.authenticate(event,{...call,token:'stale'}))
  assert.throws(()=>bridge.authenticate({...event,senderFrame:{url:page}},call))
  const accepted=bridge.authenticate(event,call)
  assert.equal(accepted.action,'prepare')
  assert.throws(()=>bridge.authenticate(event,call))
  assert.throws(()=>bridge.authenticate(event,{...call,sequence:2,payload:['save','en','2028-02-29','1','principal']}))
  sender.mainFrame={url:page}
  assert.equal(accepted.valid(),false)
  bridge.revoke()
  const fresh={sender,senderFrame:sender.mainFrame}
  const second=bridge.issue(fresh)
  assert.throws(()=>bridge.authenticate(fresh,call))
  time=900000
  assert.throws(()=>bridge.authenticate(fresh,{...call,token:second}))
})

test('W06 checking a worker never extends a session or revives an invalid frame',()=>{
  const page='file:///report.html'
  for(const invalid of [900000,-1]){
    let time=0
    const sender={mainFrame:{url:page},isDestroyed:()=>false}
    const event={sender,senderFrame:sender.mainFrame}
    const bridge=reportBridge(sender,page,()=>time)
    const token=bridge.issue(event)
    const {valid}=bridge.authenticate(event,{token,sequence:1},true)
    time=899999
    assert.ok(valid())
    time=invalid
    assert.equal(valid(),false)
    time=0
    assert.equal(valid(),false)
    assert.throws(()=>bridge.authenticate(event,{token,sequence:2},true))
  }
})
