import test from 'node:test'
import assert from 'node:assert/strict'
import {openResearch} from '../packages/research/index.ts'
import {compareClaims} from '../packages/research/comparison.ts'

const first={claim:'date',source:'minutes',page:1,line:1}
const second={claim:'venue',source:'minutes',page:1,line:2}
const question='When and where?'
const plan=targets=>({question,targets})
function fixture(){
  let generation=1
  const source={revision:1,pages:['12 May\nالمكتبة\nUnrelated']}
  const owner=openResearch({workspace:'w',profile:'research',generation:()=>generation,
    authorize:()=>true,source:id=>id==='minutes'?source:null})
  const cases=[{id:'base',plan:plan([first])},{id:'wrong',plan:plan([first,{...second,line:3}])},
    {id:'two',plan:plan([first,second])}]
  const reference=plan([first,second])
  return {owner,reference,cases,erase(){generation++;source.pages=[]}}
}
test('PK04 PK05 independently recompute the fixed score, retained quotes and human review decision',async()=>{
  const {owner,reference,cases,erase}=fixture()
  const result=await compareClaims(owner,reference,cases)
  assert.deepEqual(result.trials.map(row=>row.score),[1,1,2])
  assert.equal(result.winner.id,'two')
  assert.equal(result.promotion,'human-review-required')
  assert.equal(result.evidence[2].spans[1].quote,'المكتبة')
  for(const field of ['score','citation','decision']){
    const changed=structuredClone(result)
    if(field==='score')changed.trials[0].score=2
    if(field==='citation')changed.evidence[2].spans[1].quote='Elsewhere'
    if(field==='decision')changed.promotion='publish'
    await assert.rejects(compareClaims(owner,reference,cases,changed))
  }
  assert.deepEqual(await compareClaims(owner,reference,cases,JSON.parse(JSON.stringify(result))),result)
  erase()
  await assert.rejects(compareClaims(owner,reference,cases,result))
})
test('PK04 refuse duplicate identities, extra sources and a changed question before evaluating',async()=>{
  const {owner,reference,cases}=fixture()
  for(const bad of [cases[0],{id:'foreign',plan:plan([{...first,source:'elsewhere'}])},
    {id:'other',plan:{...reference,question:'Changed'}}])
    await assert.rejects(compareClaims(owner,reference,[...cases,bad]))
})

test('W23 local measurement · reconstruct exact claim scores and inspect winner',async t=>{
  const {owner,reference,cases}=fixture()
  const ms=[]
  for(let i=0;i<100;i++){

    const start=performance.now()
    const report=await compareClaims(owner,reference,cases)
    assert.equal(report.winner.id,'two')
    ms.push(+(performance.now()-start).toFixed(4))
  }
  const sorted=ms.toSorted((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W23',cost:0,p50:sorted[49],p95:sorted[94],ms}))
})

test('PK04 PK05 a competing quote cannot be dropped to earn credit for a disputed claim',async()=>{
  const docs=new Map([['a','SAR 1.00'],['b','SAR 2.00']])
  const owner=openResearch({workspace:'demo',profile:'reviewer',authorize:()=>true,generation:()=>1,
    source:id=>({revision:1,pages:[docs.get(id)]})})
  const targets=['a','b'].map(source=>({claim:'price',source,page:1,line:1}))
  const candidates=[{id:'partial',plan:plan(targets.slice(0,1))},{id:'full',plan:plan([...targets].reverse())}]
  const report=await compareClaims(owner,plan(targets),candidates)
  assert.equal(report.possible,1)
  assert.deepEqual(report.trials.map(t=>t.score),[0,1])
  assert.deepEqual(report.evidence[1].contradictions,['price'])
  assert.deepEqual(report.evidence[1].subtotals,[])
  assert.equal(report.evidence[1].verification,'needs_review')
  assert.equal(report.promotion,'human-review-required')
})
