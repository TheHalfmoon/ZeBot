import test from 'node:test'
import assert from 'node:assert/strict'
import {quantityScore} from '../tools/portable/quantity-score.mjs'

test('W11 opening score and mention score distinguish a contradictory answer',()=>{
  for(const text of ['142 units','**142** units','**142 units**','142.00 units']){
    const score=quantityScore(text,'142')
    assert.ok(score.correct&&score.mentionsExpected)
  }
  for(const text of ['1,142 units','1.142 units','-142 units','1142 units','1,**142** units'])
    assert.equal(quantityScore(text,'142').mentionsExpected,false)
  assert.deepEqual(quantityScore('2 units. The lines sum to 117 units.','117'),
    {opening:'2',correct:false,mentionsExpected:true})
})
