// W06 independent receipt and filesystem checks adapted for the W10 cuts.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {hash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,mkdirSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Reader} from '../apps/owner/reader.ts'
import {Teaching} from '../packages/teach/index.ts'

const bytes=readFileSync('fixtures/report-01.json'),vector=JSON.parse(bytes)
assert.deepEqual(bytes,readFileSync('docs/zebot/implementation-v1/trial-vectors.json'))
function setup(t){
  const base=mkdtempSync(join(tmpdir(),'w10-')),root=join(base,'profile')
  mkdirSync(root)
  t.after(()=>rmSync(base,{recursive:true,force:true,maxRetries:4}))
  const input=join(base,'selected.json'),sibling=join(base,'forbidden.json')
  writeFileSync(input,bytes);writeFileSync(sibling,vector.forbiddenSibling)
  const reports=join(root,'reports'),file=join(reports,'report-evt1.json')
  const run=(mode,exit=0,language='en')=>{
    if(mode==='normal'){
      const reader=spawnSync(process.execPath,['--permission','--allow-fs-read='+join(process.cwd(),'packages','report','*'),
        '--allow-fs-read='+input,'--input-type=module','-e',`
          import {readSelected} from './packages/report/index.ts'
          if(process.permission.has('net')||process.permission.has('fs.read',process.argv[2]))process.exit(1)
          console.log(JSON.stringify(readSelected(process.argv[1],{language:process.argv[3],date:'2028-02-29'})))
        `,input,sibling,language],{encoding:'utf8',windowsHide:true,timeout:10000})
      assert.equal(reader.status,0,reader.stderr)
      assert.equal(JSON.parse(reader.stdout).total,9500)
    }
    const r=spawnSync(process.execPath,['tests/vertical/index.ts',root,input,sibling,mode,language],
      {windowsHide:true,encoding:'utf8',timeout:30000})
    assert.equal(r.status,exit,r.stderr+' '+r.stdout)
    const trace=r.stdout.trim().split('\n').map(line=>JSON.parse(line))
    assert.deepEqual(trace[0],{guard:'local-io'})
    assert.equal(trace.at(-1).connections,0)
    assert.equal(trace.at(-1).mode,mode)
    t.diagnostic(JSON.stringify(trace.at(-1)))
    return trace.at(-1)
  }
  function decisions(){
    const db=new DatabaseSync(join(root,'inbox.sqlite'),{readOnly:true})
    try{return db.prepare('SELECT payload FROM decisions ORDER BY revision').all().map(r=>JSON.parse(r.payload))}
    finally{db.close()}
  }
  function observe(writes,receipts,state){
    assert.deepEqual(readdirSync(reports),writes?['report-evt1.json']:[])
    const reader=new Reader(join(root,'data','owner.sqlite'))
    try{
      assert.ok(reader.verifyJournal().ok)
      assert.equal(reader.receipts('effect-evt1').length,receipts)
      if(state)assert.equal(reader.effectState('effect-evt1'),state)
      if(receipts)assert.equal(reader.receipts('effect-evt1')[0].attempt,1)
      if(writes){
        const raw=readFileSync(file),report=JSON.parse(raw)
        const net=vector.rows.map(([,gross,discount])=>gross-discount)
        assert.equal(report.inputDigest,hash('sha256',bytes))
        assert.deepEqual(report.net,net)
        assert.equal(report.total,net.reduce((a,b)=>a+b,0))
        if(receipts)assert.equal(reader.receipts('effect-evt1')[0].digest,hash('sha256',raw))
      }
    }finally{reader.close()}
  }
  return {run,file,reports,observe,decisions,teaching:join(root,'teach.sqlite')}
}
for(const language of ['en','ar'])test('T01 L05 V01 V03 two controllers and one independently reopened report '+language,t=>{
  const f=setup(t)
  const result=f.run('normal',0,language)
  assert.equal(result.state,'verified')
  assert.equal(result.writes,1)
  assert.equal(JSON.parse(readFileSync(f.file)).language,language)
  assert.equal(f.decisions().filter(d=>d.state==='approved').length,1)
  assert.equal(f.decisions().filter(d=>d.state==='consumed').length,1)
  f.observe(1,1,'settled')
  writeFileSync(join(f.reports,'duplicate.json'),readFileSync(f.file))
  assert.throws(()=>f.observe(1,1,'settled'),assert.AssertionError)
})
for(const [cut,writes,receipts,recovery] of [
  ['before-decision',0,0,'pending'],['reserved',0,0,'resume'],['consumed',0,0,'hold'],
  ['written',1,0,'recover'],['receipt',1,1,'recover'],['verified',1,1,'recover']
])test('AW10 T12 V02 cut '+cut,t=>{
  const f=setup(t)
  assert.equal(f.run(cut,86).writes,writes)
  f.observe(writes,receipts)
  const after=f.run(recovery)
  assert.equal(after.writes,Number(cut==='reserved'))
  assert.equal(after.deliveries,100)
  assert.equal(f.decisions().filter(d=>d.state==='approved').length,Number(cut!=='before-decision'))
  if(cut==='before-decision'||cut==='consumed'){
    assert.equal(after.state,cut==='consumed'?'unknown':'pending')
    f.observe(0,0)
  }else{
    assert.equal(after.state,'verified')
    f.observe(1,1,'settled')
  }
})
for(const [mode,state] of [['drift','repair'],['revoked','refused'],['old','refused'],
  ['offline','deferred'],['expired','expired'],['stop','stopped']])
  test('T04 V04 V05 V06 V07 V08 PA11 refusal '+mode,t=>{
    const f=setup(t)
    const out=f.run(mode)
    assert.equal(out.state,state)
    assert.equal(out.writes,0)
    if(mode==='drift')assert.equal(out.reads,0)
    else f.observe(0,0)
  })
for(const mode of ['resume-revoked','resume-expired'])test('PA11 unsent claim remains stopped after '+mode,t=>{
  const f=setup(t)
  f.run('reserved',86)
  const result=f.run(mode)
  assert.equal(result.state,'refused')
  assert.equal(result.deliveries,100)
  f.observe(0,0)
})
for(const fault of ['drift','replacement','reapproval'])test('T04 PA11 reserved teaching '+fault+' blocks unsent recovery',t=>{
  const f=setup(t)
  f.run('reserved',86)
  const db=new DatabaseSync(f.teaching)
  try{
    const fields=['file','combobox','button','submit'].map((role,slot)=>({
      role,slot,target:'control-'+(slot+1),revision:1}))
    const teach=new Teaching(db,'report-workspace',()=>true,()=>fields)
    const version=teach.status().skillVersionId
    if(fault!=='replacement'){
      fields[1].slot=5
      assert.throws(()=>teach.inspect(version),/review/)
      fields[1].slot=1
    }
    if(fault!=='drift'){
      const actions=fault==='replacement'?['upload','select']:['upload','select','click']
      const lesson=teach.capture([...actions.map((kind,at)=>({kind,at,target:fields[at].target})),
        {kind:'submit',at:3,target:'control-4'}])
      teach.approve(lesson.skillVersionId)
      assert.equal(lesson.skillVersionId===version,fault==='reapproval')
    }
  }finally{db.close()}
  const result=f.run('resume')
  assert.equal(result.state,'repair')
  assert.equal(result.reads,0)
  assert.equal(result.writes,0)
  f.observe(0,0)
})
test('V09 missing independent lookup keeps the original target held without retry',t=>{
  const f=setup(t)
  f.run('written',86)
  const out=f.run('hold')
  assert.equal(out.state,'unknown')
  assert.equal(out.writes,0)
  f.observe(1,0)
})
test('V10 PN10 successful receipt cannot prove a forged 9501 total',t=>{
  const f=setup(t)
  f.run('receipt',86)
  f.observe(1,1)
  const report=JSON.parse(readFileSync(f.file))
  writeFileSync(f.file,JSON.stringify({...report,total:9501})+'\n')
  assert.throws(()=>f.observe(1,1),assert.AssertionError)
  assert.equal(f.run('forged').state,'failed')
})
