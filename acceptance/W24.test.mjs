import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {evaluate,history} from '../labs/experiments/index.ts'

function options(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  return {db,authority:()=>true}
}
const all={id:'both',method:'all'}
test('PK01 PK02 PK03 PK06 PK07 PK08 PK11 PK12 PK13 PK14 X19 seeded comparison with independent holdout',async t=>{
  const owner=options(t)
  const result=await evaluate(owner,[all])
  assert.equal(result.winner,'both')
  assert.equal(result.promotion,'human-review-required')
  assert.equal(result.runs.length,8)
  assert.ok(result.runs.every(x=>x.cpu>=0&&x.elapsed>=0))
  assert.equal(result.energyUnits,result.runs.reduce((v,x)=>v+x.units,0))
  assert.deepEqual(history(owner,result.id),result)
  assert.equal(JSON.stringify(result).includes('HIDDEN'),false)
  assert.equal(result.runs[1].spans.length,3)
  assert.deepEqual(result.runs.filter(x=>x.seed==='holdout').map(x=>x.spans),[[],[]])
  const replay=await evaluate(owner,[all])
  assert.equal(replay.objective,result.objective)
  assert.deepEqual(replay.runs.map(x=>x.digest),result.runs.map(x=>x.digest))
  owner.authority=()=>false
  assert.throws(()=>history(owner,result.id))
})
test('T15 AW24 PK09 PK10 tamper and recall regression leave no winner and charge rejected work',async t=>{
  const owner=options(t)
  const r=await evaluate(owner,[{...all,metric:'changed'},{id:'latin',method:'english'},{id:'same',method:'first'}])
  assert.equal(r.winner,null)
  assert.deepEqual(r.rejected,['both','latin'])
  assert.ok(r.runs.some(x=>x.reason==='recall'))
  assert.ok(r.runs.some(x=>x.reason==='invalid-plan'&&x.units>0))
  assert.equal(JSON.stringify(r).includes('changed'),false)
  await assert.rejects(evaluate(owner,[all,all]))
  await assert.rejects(evaluate(owner,[{...all,id:'../path'}]))
})
test('AW24 hard CPU and elapsed cutoffs never accept late gains',async t=>{
  for(const fault of ['cpu','elapsed']){
    const owner=options(t)
    let n=0
    owner.clock=()=>({cpu:fault==='cpu'&&n===3?1e7:0,elapsed:fault==='elapsed'&&n===3?1e7:0,tick:n++})
    const r=await evaluate(owner,[all])
    assert.equal(r.winner,null)
    assert.ok(r.runs.some(x=>x.reason==='budget'))
  }
})

test('W24 P7 cost and elapsed distribution include rejected trials',async t=>{
  const owner=options(t),samples=[]
  let failures=0,units=0,cpu=0
  for(let i=0;i<100;i++){
    const start=performance.now()
    const report=await evaluate(owner,[{id:'drift',method:'all',metric:'tamper'},all])
    samples.push(performance.now()-start)
    assert.equal(report.winner,'both')
    failures+=report.rejected.length
    units+=report.energyUnits
    cpu+=report.runs.reduce((n,r)=>n+r.cpu,0)
  }
  assert.equal(failures,100)
  samples.sort((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W24',cost:0,units,cpuUs:cpu,failures,p50:samples[49],p95:samples[94],samples}))
})
