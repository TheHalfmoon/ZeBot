import test from 'node:test'
import assert from 'node:assert/strict'
import {LeaseWindow} from '../packages/fencing/index.ts'

test('Lease expiry includes uncertainty and requires fresh admission',()=>{
  const w = new LeaseWindow()
  assert.equal(w.allowed(100),false)
  for(const args of [[1,100,30101,100,0],[1,103,150,100,2],[1,100,102,100,2],[1,100,150,100,NaN]]) {
    assert.throws(()=>w.accept(...args))
  }
  w.accept(1,102,150,100,2)
  assert.throws(()=>w.accept(1,104,155,104,1))
  assert.equal(w.allowed(147),true)
  assert.equal(w.allowed(148),false)
  assert.throws(()=>w.accept(2,148,156,148,0))
  assert.equal(w.allowed(101),false)
})
test('Revoke and clock regression permanently fence admitted sessions',()=>{
  for(const close of [w=>w.revoke(),w=>w.allowed(99),w=>w.allowed(NaN)]){
    const w = new LeaseWindow()
    w.accept(1,100,120,100,0)
    w.accept(2,101,125,101,0)
    close(w)
    assert.equal(w.allowed(110),false)
    assert.throws(()=>w.accept(3,111,130,111,0))
  }
})
