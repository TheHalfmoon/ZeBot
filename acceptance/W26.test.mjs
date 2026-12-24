// W23 synthetic document fixture and W30 independent SQLite observer.
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openArtifacts,impact} from '../apps/artifacts/index.ts'

const first={id:'price',label:'Price',minor:1200,unit:'SAR',annotation:'Edited by author'}
const report={title:'تقرير',notes:'Read the chart',rows:[first]}
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'ze-artifact-')),file=join(dir,'revisions.sqlite')
  const env={generation:1,allowed:true,source:true}
  const options={workspace:'demo',account:'local',owner:'alice',generation:()=>env.generation,
    authorize:(who,action)=>env.allowed&&(who==='alice'||(action==='view'&&['bob','eve'].includes(who))),
    source:(who,id)=>env.source&&who!=='eve'&&id==='invoice'?{revision:1,pages:['2026-10-09 SAR 12.00\nPrivate line']}:null}
  let db=new DatabaseSync(file)
  const open=(extra={})=>openArtifacts({...options,db,...extra})
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true,maxRetries:4})})
  return {file,env,open,options,a:open(),restart(){db.close();db=new DatabaseSync(file);return open()}}
}
test('AW26 local links pin one viewer, account and revision across restart and rollback',t=>{
  const f=setup(t)
  const v=f.a.save('book',0,report)
  assert.equal(v.state,'saved')
  const bob=f.a.share('book',v.revision,'bob'),eve=f.a.share('book',v.revision,'eve')
  const newer=f.a.save('book',1,{...report,notes:'later confidential revision'})
  assert.equal(newer.revision,2)
  assert.deepEqual(f.a.reopen(bob,'bob'),f.a.read('book',1))
  assert.throws(()=>f.a.reopen(bob,'eve'))
  assert.throws(()=>f.a.reopen(bob+'?revision=2','bob'))
  assert.throws(()=>f.open({account:'other'}).reopen(bob,'bob'))
  assert.throws(()=>f.a.save('book',2,{...report,conversation:'private'}))
  assert.throws(()=>f.a.save('book',2,{...report,rows:[{...first,sourceAccount:'other'}]}))
  const observer=new DatabaseSync(f.file,{readOnly:true})
  try{
    assert.equal(observer.prepare('SELECT count(*) n FROM artifact_revisions').get().n,2)
    assert.ok(!JSON.stringify(observer.prepare('SELECT * FROM artifact_links').all()).includes(bob))
  }finally{observer.close()}
  f.a.revoke(bob)
  const next=f.restart()
  assert.throws(()=>next.reopen(bob,'bob'))
  assert.equal(next.reopen(eve,'eve').notes,report.notes)
  next.rollback()
  assert.throws(()=>next.reopen(eve,'eve'))
  assert.equal(next.read('book',2).notes,'later confidential revision')
})
test('X15 AV3-25 preserve both edits and require explicit author choice against current revision',t=>{
  const {a}=setup(t)
  a.save('chart',0,report)
  a.save('chart',1,{...report,rows:[{...first,minor:1300}]})
  const other={...report,rows:[{...first,annotation:'Separate edit'}]}
  const conflict=a.save('chart',1,other)
  assert.equal(conflict.state,'conflict')
  assert.equal(a.read('chart',conflict.revision).rows[0].annotation,'Separate edit')
  assert.throws(()=>a.share('chart',conflict.revision,'bob'))
  assert.throws(()=>a.resolve('chart',conflict.revision,1,'proposed'))
  assert.deepEqual(a.diff('chart',2,conflict.revision).changed,['price'])
  const chosen=a.resolve('chart',conflict.revision,2,'proposed')
  assert.equal(chosen.revision,4)
  assert.throws(()=>a.resolve('chart',conflict.revision,4,'current'))
  assert.equal(a.history('chart').length,4)
  assert.equal(a.read('chart',2).rows[0].minor,1300)
  assert.equal(a.read('chart',4).rows[0].annotation,'Separate edit')
})
test('PA12 X05 cited amounts recheck W23 source access, generation and correction before release',t=>{
  const f=setup(t)
  const citation={source:'invoice',page:1,line:1}
  const draft={...report,rows:[{...first,citation}]}
  assert.throws(()=>f.a.save('book',0,{...report,rows:[{...first,citation,minor:1201}]}))
  f.a.save('book',0,draft)
  assert.throws(()=>f.a.share('book',1,'eve'))
  const link=f.a.share('book',1,'bob')
  assert.doesNotMatch(JSON.stringify(f.a.reopen(link,'bob')),/Private line/)
  f.env.source=false
  assert.throws(()=>f.a.reopen(link,'bob'))
  f.env.source=true
  const late=f.open({source:(...args)=>{f.env.generation++;return f.options.source(...args)}})
  assert.throws(()=>late.reopen(link,'bob'))
  assert.throws(()=>f.a.reopen(link,'bob'))
  f.env.allowed=false
  assert.throws(()=>f.a.read('book',1))
})
test('AV3-24 AV3-28 scoped dependency walk flags cycles and skips completed and independent tasks',()=>{
  const rows=[{id:'start'},{id:'a',depends:['start','b']},{id:'b',depends:['a']},
    {id:'done',depends:['start'],completed:true},{id:'other'},{id:'fixed',depends:['done']}]
  assert.deepEqual(impact(rows,'start'),{affected:['a','b'],cycle:true})
  assert.throws(()=>impact([...rows,{id:'x',depends:['outside']}],'start'))
  assert.throws(()=>impact([...rows,{id:'x',workspace:'other'}],'start'))
})
test('AV3-07 AV3-08 editable chart and worksheet preserve notes, links and annotations on correction',t=>{
  const {a}=setup(t)
  const rows=[first,{...first,id:'fee',minor:10,label:'<script>unsafe</script>'},
    {...first,id:'total',minor:1210,sum:['price','fee'],annotation:'Manual caption'}]
  a.save('chart',0,{...report,rows})
  const {slides,workbook,editable}=a.export('chart',1,'ar')
  assert.match(workbook,/ss:Formula="=R2C3\+R3C3"/)
  assert.match(slides,/lang="ar" dir="rtl"/)
  assert.match(slides,/<caption /)
  assert.match(slides,/scope="row"/)
  assert.match(slides,/tabindex="0"/)
  assert.match(slides,/Read the chart/)
  assert.match(slides,/Manual caption/)
  assert.doesNotMatch(slides,/<script|animation|transition|https?:/i)
  const edited=JSON.parse(editable)
  edited.rows[0].minor=1900
  assert.throws(()=>a.save('chart',1,edited))
  edited.rows[2].minor=1910
  a.save('chart',1,edited)
  const next=a.export('chart',2)
  assert.match(next.workbook,/1910<\/Data>/)
  assert.match(next.slides,/Manual caption/)
  assert.match(next.slides,/value="1910"/)
  assert.match(a.export('chart',1).slides,/value="1210"/)
  edited.rows[2].formula='=untrusted()'
  assert.throws(()=>a.save('chart',2,edited))
})
test('AW26 changed consent or tampered manifest blocks release and transaction rollback keeps the head',t=>{
  const f=setup(t)
  f.a.save('book',0,report)
  const url=f.a.share('book',1,'bob')
  let calls=0
  const revoked=f.open({authorize:()=>++calls===1})
  assert.throws(()=>revoked.reopen(url,'bob'))
  calls=0
  assert.throws(()=>revoked.save('book',1,report))
  assert.equal(f.a.history('book').length,1)
  assert.throws(()=>f.a.save('book',1,{...report,notes:'password=private'}))
  const db=new DatabaseSync(f.file)
  try{db.exec("UPDATE artifact_revisions SET body='{}'")}finally{db.close()}
  assert.throws(()=>f.a.reopen(url,'bob'))
})

test('W26 P3 local save and independent version read',t=>{
  const f=setup(t),samples=[]
  for(let i=0;i<100;i++){
    const start=performance.now()
    const next=f.a.save('sheet',i,{...report,notes:String(i)})
    const actual=f.a.read('sheet',next.revision)
    samples.push(performance.now()-start)
    assert.equal(actual.notes,String(i))
    assert.equal(actual.digest,next.digest)
  }
  assert.equal(f.restart().read('sheet',100).notes,'99')
  samples.sort((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W26',cost:0,p50:samples[49],p95:samples[94],samples}))
})
