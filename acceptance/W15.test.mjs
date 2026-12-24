import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { materializeInventory, SignedCensus, statement, summarize } from '../packages/catalog/index.ts'

test('AW15 frozen identities, scopes, translations and family units', () => {
  const {rows, families, nativeProfiles, hosted} = materializeInventory()
  const all = [...rows.values()]
  assert.equal(rows.size,22446)
  assert.equal(all.flatMap(r=>r.translations).length,22468)
  assert.equal(all.filter(r=>r.reason==='missing static name').length,1076)
  assert.equal(all.filter(r=>r.kind==='instance-MCP').length,95)
  assert.equal(all.flatMap(r=>r.scopes).length,119)
  assert.equal(new Set(all.flatMap(r=>r.scopes)).size,23)
  assert.deepEqual(rows.get('I04632').scopes,['dataTable:read','dataTable:write'])
  assert.equal(hosted.length,2573)
  assert.equal(nativeProfiles.length,86)
  assert.equal(new Set(all.filter(r=>r.kind==='endpoint').map(r=>r.app)).size,36)
  assert.equal(families.R072.kinds.credential,453)
  assert.equal(families.R001.kinds['actions-lead'],10988)
  for (const family of Object.values(families)) {
    assert.equal(family.eligible,null)
    assert.equal(family.verified,0)
  }
})

const {privateKey,publicKey}=generateKeyPairSync('ed25519')
const context={snapshot:'one',binding:'acme/a',filter:'all',subjectClass:'member',serverVersion:'1'}
function pages(snapshot='one', count=11,revision=snapshot==='two'?2:1) {
  const list = Array.from({length:count},(_,n)=>({
    ...context,snapshot,revision,total:count,index:n,cursor:n?String(n):null,next:n===count-1?null:String(n+1),
    completeCredentials:true,source:'raw',rows:[{id:'id'+n,name:'op'+n,version:'v1'}]
  }))
  list.at(-1).signature=sign(null,statement(list),privateKey).toString('base64')
  return list
}
test('Q18, Q20 interrupted raw enumeration, loop, resume and signed terminal',()=>{
  const c=new SignedCensus(publicKey,context.binding)
  const prior=c.scan(pages())
  assert.equal(prior.complete,true)
  const next=pages('two')
  assert.equal(c.scan(next.slice(0,6)).missing,'6')
  assert.equal(c.resume([{...next[6],source:'fallback'}]).complete,false)
  assert.equal(c.resume([{...next[6],snapshot:'other'}]).complete,false)
  assert.deepEqual(c.current,prior)
  next[3].next='2'
  assert.equal(c.scan(next).missing,'3')
  const fixed=pages('two')
  assert.equal(c.resume(fixed.slice(3)).complete,true)
  for(const change of [{total:12},{signature:''},{binding:'acme/b'},{completeCredentials:false},{index:7},{serverVersion:'3'}]){
    const bad=pages('third',11,3)
    Object.assign(bad.at(-1),change)
    assert.equal(c.scan(bad).complete,false)
    assert.equal(c.current.snapshot,'two')
  }
})
test('Q19 region exclusions and vanished API retain source identities',()=>{
  const c=new SignedCensus(publicKey,context.binding)
  c.scan(pages())
  const list=pages('two',10)
  for (const i of [1,6]) list[i].rows[0].excluded='region'
  list.at(-1).signature=sign(null,statement(list),privateKey).toString('base64')
  const result=c.scan(list)
  assert.deepEqual(result.exclusions,[{id:'id1',reason:'region'},{id:'id6',reason:'region'},{id:'id10',reason:'vanished'}])
  assert.equal(result.eligibleRows,8)
  assert.equal(result.eligibleOperationVersions,null)
})
test('Q19 signed deletion survives replay and revoked bindings cannot restart',()=>{
  const c=new SignedCensus(publicKey,context.binding)
  const old=pages('one',1), next=pages('two',1)
  const reviewed=new Map([['id0','v1']])
  assert.equal(c.scan(old).complete,true)
  next[0].rows[0].excluded='deleted'
  next[0].signature=sign(null,statement(next),privateKey).toString('base64')
  assert.equal(c.scan(next).exclusions[0].reason,'deleted')
  for(const replay of [old,pages('other',1,1),pages('one',1,3)]){
    assert.equal(c.scan(replay).complete,false)
    assert.equal(c.current.snapshot,'two')
    assert.deepEqual(c.search('op0',context.binding,'one',reviewed),[])
  }
  c.revoke()
  assert.equal(c.scan(pages('fresh',1,3)).complete,false)
  assert.equal(c.resume(old).complete,false)
  assert.equal(c.current,undefined)
})
test('Q18 a complete but differently filtered export cannot replace history or manufacture vanished rows',()=>{
  const c=new SignedCensus(publicKey,context.binding)
  const prior=c.scan(pages('one',2))
  for(const change of [{filter:'subset'},{subjectClass:'guest'},{revision:0},{revision:undefined}]){
    const narrowed=pages('two',1)
    Object.assign(narrowed[0],change)
    narrowed[0].signature=sign(null,statement(narrowed),privateKey).toString('base64')
    assert.equal(c.scan(narrowed).complete,false)
    assert.deepEqual(c.current,prior)
  }
  const fresh=pages('two',2)
  assert.equal(c.scan(fresh.slice(0,1)).complete,false)
  assert.equal(c.resume(pages('two',2,3).slice(1)).complete,false)
  assert.deepEqual(c.resume(fresh.slice(1)).exclusions,[])
})
test('PF34 discard the entire selection when a policy lookup invalidates the snapshot',()=>{
  for(const invalidate of [c=>c.revoke(),c=>c.scan([]),c=>c.scan(pages('two',2))]){
    const c=new SignedCensus(publicKey,context.binding)
    const source=pages('one',2)
    for(const p of source)p.rows[0].capability='shared'
    source.at(-1).signature=sign(null,statement(source),privateKey).toString('base64')
    assert.ok(c.scan(source).complete)
    const policy=new Map([['id0','v1'],['id1','v1']])
    const select=()=>c.search('shared',context.binding,'one',policy)
    assert.equal(select().length,2)
    policy.get=id=>{
      if(id==='id1')invalidate(c)
      return Map.prototype.get.call(policy,id)
    }
    assert.deepEqual(select(),[])
  }
})
test('PF35–38 distinct operation versions with independent evidence levels',()=>{
  const action={service:'calendar',operation:'create',version:'1',binding:'a',levels:['fixture']}
  assert.deepEqual(summarize([{...action,id:'a'},{...action,id:'b'}]),{
    rows:2,services:1,operations:1,variants:1,mapped:0,implemented:0,fixture:1,sandbox:0,live:0,
    variantProofs:{mapped:0,implemented:0,fixture:1,sandbox:0,live:0}
  })
  const result=summarize([{...action,id:'a'},{...action,id:'b',binding:'b'},
    {...action,id:'c',binding:'c',levels:[]}])
  assert.equal(result.variants,3)
  assert.equal(result.operations,1)
  assert.equal(result.fixture,1)
  assert.equal(result.variantProofs.fixture,2)
})

test('PF34 signed catalog, scoped selection, drift and revocation', t=>{
  const list=pages('large',25)
  for(const page of list){
    page.total=250000
    page.rows=Array.from({length:10000},(_,i)=>({
      id:'id'+(page.index*10000+i),name:'Calendar item '+i,version:'1',capability:'list'
    }))
  }
  const terminal=list.at(-1)
  terminal.signature=sign(null,statement(list),privateKey).toString('base64')
  const c=new SignedCensus(publicKey,context.binding)
  assert.equal(c.scan(list).eligibleRows,250000)
  const reviewed=new Map(Array.from({length:30},(_,i)=>['id'+(249970+i),'1']))
  reviewed.set('id0','2')
  const search=()=>c.search('calendar list',context.binding,'large',reviewed)
  const timings=[]
  for(let i=0;i<101;i++){
    const start=performance.now()
    const found=search()
    timings.push(performance.now()-start)
    assert.equal(found.length,20)
    assert.equal(found[0].id,'id249970')
  }
  const cold=timings.shift(), warm=timings.toSorted((a,b)=>a-b)[94]
  t.diagnostic(JSON.stringify({rows:250000,coldQueryMs:cold,warmQueriesMs:timings,live:0}))
  t.diagnostic('First query '+cold.toFixed(1)+' ms, warm p95 '+warm.toFixed(1)+' ms')
  assert.ok(cold<=750 && warm<=150)
  assert.deepEqual(c.search('calendar','wrong','large',reviewed),[])
  const forged=pages('replacement',1,2)
  forged[0].signature=sign(null,statement(forged),generateKeyPairSync('ed25519').privateKey).toString('base64')
  assert.equal(c.scan(forged).complete,false)
  assert.deepEqual(search(),[])
  c.revoke()
  assert.equal(c.current,undefined)
})
