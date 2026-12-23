import test from 'node:test'
import assert from 'node:assert/strict'
import {reportIntent} from '../packages/report/intent.cjs'

const request = ['save','en','2028-02-29','3']
test('W06 renderer can address only a local report slot',()=>{
  assert.deepEqual(reportIntent(request),{action:'save',language:'en',date:'2028-02-29',id:'desk-en-20280229-3'})
  for(const bad of [null,{},[],[...request,'file'],['shell',...request.slice(1)],
    ['save','ar','2026-02-29','1'],['save','ar','2028-02-29','../a'],
    ['save','ar','2028-02-29','1\n'],['save','fr','2028-02-29','1']]){
    assert.throws(()=>reportIntent(bad))
  }
})
