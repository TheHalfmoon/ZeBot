import test from 'node:test'
import assert from 'node:assert/strict'
import {calibrate,observe} from '../labs/owner-spike/observer.ts'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

function sink(t,rows){
  const root=mkdtempSync(join(tmpdir(),'ze-observer-'))
  t.after(()=>rmSync(root,{force:true,recursive:true}))
  rows.forEach((total,i)=>writeFileSync(join(root,i+'.json'),JSON.stringify({
    effect:'evt1',currency:'SAR',total,net:[6500,3000]
  })))
  return root
}
const check=(path,state,extra={})=>observe(path,{state,decisions:1,writers:1,...extra},'verified')
test('AW02 observer rejects two independently visible writes',t=>{
  assert.throws(()=>check(sink(t,[9500,9500]),'verified'),/duplicate/)
})
test('AW02 observer rejects fabricated success and changed amounts',t=>{
  assert.throws(()=>check(sink(t,[]),'verified'),/artifact count/)
  assert.throws(()=>check(sink(t,[9501]),'verified'),/wrong total/)
})
test('AW02 observer rejects second writer or second approval',t=>{
  assert.throws(()=>check(sink(t,[9500]),'verified',{writers:2}),/writer/)
  assert.throws(()=>check(sink(t,[9500]),'verified',{decisions:2}),/decision/)
})
test('Q10 safe refusal and lost permit yield zero writes, never success',t=>{
  observe(sink(t,[]),{state:'held',writers:1,decisions:1},'held')
  assert.throws(()=>observe(sink(t,[9500]),{state:'held',writers:1,decisions:1},'held'),/artifact count/)
  assert.throws(()=>check(sink(t,[9500]),'held'),/state/)
})
test('Q10 observer accepts independent matching report and calibrates negative controls',t=>{
  check(sink(t,[9500]),'verified')
  assert.equal(calibrate().verified,true)
})

for(const candidate of ['A','B']){
  test('AW02 Q25 Q26 '+candidate+' crashes, authority and exactly one observable result',async()=>{
    // Keep the original 30s process deadline and every crash cut. Avoid stacking
    // three cold-start cohorts on the same machine during workspace acceptance.
    const {runCase}=await import('../labs/owner-spike/controls.ts')
    const {default:config}=await import('../fixtures/W02.json',{with:{type:'json'}})
    const rows=[]
    for(const cut of Object.keys(config.cases)){
      try {rows.push(await runCase(candidate,cut))}
      catch(cause){throw Error('Crash trial failed for '+candidate+' at '+cut,{cause})}
    }
    assert.equal(rows.length,18)
    for(const row of rows){
      assert.equal(row.writers,1)
      assert.equal(row.replays,100)
      assert.equal(row.receipts,row.state==='verified'||row.state==='rejected'||row.cut==='lost-result'?1:0)
      assert.equal(row.decisions,row.state==='empty'?0:1)
    }
    const byCut=Object.fromEntries(rows.map(row=>[row.cut,row]))
    assert.equal(byCut['after-consume'].state,'held')
    assert.equal(byCut['after-consume'].attempts,0)
    assert.equal(byCut['after-write'].attempts,1)
    assert.equal(byCut['after-write'].state,'verified')
    assert.equal(byCut['no-lookup'].state,'held')
    assert.equal(byCut['revoked'].attempts,0)
    assert.equal(byCut['changed-input'].attempts,0)
    for(const cut of ['null-input','malformed-input','missing-input']){
      assert.equal(byCut[cut].spent,0)
      assert.equal(byCut[cut].attempts,0)
      assert.equal(byCut[cut].state,'conflict')
    }
    assert.equal(byCut['lost-result'].attempts,1)
    assert.equal(byCut['lost-result'].state,'held')
    assert.equal(byCut['expired'].attempts,0)
    assert.equal(byCut['cancelled'].attempts,0)
    assert.equal(byCut['forged-total'].state,'rejected')
    assert.equal(byCut['after-outbox'].bridgeLost,true)
    assert.equal(byCut['after-outbox'].viewsClosed,true)
  })
}
test('Q15 no winner without two complete hardware profiles',async()=>{
  const {compare}=await import('../labs/owner-spike/index.ts')
  assert.equal(compare([]).selected,null)
  assert.equal(compare([{host:'B',state:'pass'}]).selected,null)
})
test('AW02 stale or cross-principal report cannot be relabelled on lookup',async()=>{
  const {applied,proposal}=await import('../labs/owner-spike/zain.ts')
  const original={project_id:'w1',subject_id:'7/evt1',kind:'effect.report',payload:{
    dispatch_id:'7/evt1',logical_operation_id:'evt1',grant_id:proposal('en').binding,
    principal:'p1',outcome:'APPLIED'
  }}
  assert.ok(applied(original))
  for(const change of [{dispatch_id:'6/evt1'},{principal:'p2'},{logical_operation_id:'evt2'},
    {grant_id:'other'},{outcome:'REQUESTED'}]){
    assert.equal(applied({...original,payload:{...original.payload,...change}}),false)
  }
  assert.equal(applied({...original,project_id:'w2'}),false)
})
test('Q15 missing private donor roots are unmeasured',async()=>{
  const {hermes}=await import('../labs/owner-spike/hermes.ts')
  const {orcel}=await import('../labs/owner-spike/orcel.ts')
  for(const screen of [hermes,orcel])assert.equal(screen('').state,'unmeasured')
})
test('AW02 a fast exit cannot discard an already queued final IPC result',async()=>{
  const {EventEmitter}=await import('node:events')
  const {mailbox}=await import('../labs/owner-spike/controls.ts')
  const events=new EventEmitter()
  const next=mailbox(events)
  events.emit('message','ready')
  events.emit('message','final')
  events.emit('close',0)
  assert.equal(await next(),'ready')
  assert.equal(await next(),'final')
  await assert.rejects(next(),/closed before reply/)
})
test('AW02 disabled routes, exhausted persisted budget and schedule normalization',async()=>{
  const {resolveEntryEnabled,canSpend}=await import('../labs/owner-spike/zain.ts')
  assert.equal(resolveEntryEnabled({enabled:true,config:{enabled:false}},{}),false)
  assert.equal(resolveEntryEnabled({config:{}},{enabled:false}),false)
  assert.equal(canSpend(1),false)
  assert.equal(canSpend(0),true)
  const {isSameSchedule}=await import('../labs/owner-spike/schedule.ts')
  assert.ok(isSameSchedule({type:'once',runAt:'2026-11-01T03:00:00-05:00'},{type:'once',runAt:'2026-11-01T08:00:00Z'}))
  assert.ok(isSameSchedule({type:'fixed_time',timeOfDay:'9:00',weekdays:[1,2,1]},{type:'fixed_time',timeOfDay:'09:00',weekdays:[2,1]}))
})
