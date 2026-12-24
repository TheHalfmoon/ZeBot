import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dictation} from '../packages/voice/dictation.cjs'
const yes=()=>true
const listen={mode:'listen',culture:'en-US'}
test('W20 installed dictation cultures require no recording and cannot imply consent',async()=>{
  let calls=0
  const host=dictation(()=>false,yes,async mode=>{
    calls++
    assert.equal(mode,'list')
    return ['en-US','ar-SA','en-US']
  })
  assert.deepEqual(await host.run({mode:'list'},yes),{state:'ready',cultures:['en-US','ar-SA']})
  assert.equal((await host.run(listen,yes)).state,'cancelled')
  assert.equal((await host.run({...listen,culture:'bad'},yes)).state,'cancelled')
  assert.equal(calls,1)
})
test('W20 denied or cancelled capture never publishes a late result',async()=>{
  for(const reason of ['revoke','blur','cancel','active']){
    let allowed=true,focus=true
    const pending=Promise.withResolvers(),entered=Promise.withResolvers()
    const host=dictation(yes,()=>focus,async(mode,culture,signal)=>{
      entered.resolve(signal)
      return pending.promise
    })
    const result=host.run(listen,()=>allowed)
    const signal=await entered.promise
    assert.equal((await host.run(listen,yes)).state,'unavailable')
    if(reason==='cancel')host.cancel()
    if(reason==='revoke')allowed=false
    if(reason==='blur')focus=false
    pending.resolve({culture:'en-US',text:'Check this draft'})
    const value=await result
    assert.equal(signal.aborted,true)
    if(reason==='active')assert.deepEqual(value,{state:'review',text:'Check this draft'})
    else assert.equal(value.text,undefined)
  }
})
test('W20 rejects substituted languages, directional controls and excess length',async()=>{
  for(const data of [{culture:'ar-SA',text:'wrong'},{culture:'en-US',text:'a\u202eb'},{culture:'en-US',text:'a'.repeat(2049)}]){
    const host=dictation(yes,yes,()=>data)
    assert.deepEqual(await host.run(listen,yes),{state:'unavailable'})
  }
})

test('W20 immediate focus interruption invalidates results before periodic checks',async()=>{
  let blur
  const gate=Promise.withResolvers(),entered=Promise.withResolvers()
  const host=dictation(yes,yes,async(mode,culture,signal)=>{
    entered.resolve(signal)
    return gate.promise
  },listener=>{blur=listener;return ()=>{blur=null}})
  const call=host.run(listen,yes)
  const signal=await entered.promise
  blur()
  assert.equal(signal.aborted,true)
  gate.resolve({culture:'en-US',text:'late'})
  assert.deepEqual(await call,{state:'cancelled'})
  assert.equal(blur,null)
})
