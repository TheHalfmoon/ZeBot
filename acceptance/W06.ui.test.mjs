import test from 'node:test'
import assert from 'node:assert/strict'
import {reportIntent} from '../packages/report/intent.cjs'

const request = ['prepare','en','2028-02-29','3']
test('W06 renderer can address only a local report slot',()=>{
  assert.deepEqual(reportIntent(request),{action:'prepare',language:'en',date:'2028-02-29',id:'desk-en-20280229-3'})
  const key='f'.repeat(64)+':'+'a'.repeat(36)
  const save=['save','en','2028-02-29','3',key]
  assert.deepEqual(reportIntent(save),{action:'save',language:'en',date:'2028-02-29',id:'desk-en-20280229-3',review:key})
  assert.throws(()=>reportIntent(save.slice(0,4)))
  for(const bad of [null,{},[],[...request,'file'],['shell',...request.slice(1)],
    ['save','ar','2026-02-29','1'],['save','ar','2028-02-29','../a'],
    ['save','ar','2028-02-29','1\n'],['save','fr','2028-02-29','1']]){
    assert.throws(()=>reportIntent(bad))
    if(bad?.[0]==='save')assert.throws(()=>reportIntent([...bad,key]))
  }
})
