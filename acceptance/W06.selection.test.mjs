import test from 'node:test'
import assert from 'node:assert/strict'
import {hash} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {reportAction} from '../packages/report/durable.ts'
import {verifyReport} from '../packages/report/index.ts'

function setup(t) {
  const root=mkdtempSync(join(tmpdir(),'ze-selection-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5}))
  return {root,id:'invoice',language:'en',date:'2028-02-29',input:join(root,'chosen.json')}
}
const run=(script,args,flags=[])=>spawnSync(process.execPath,[...flags,'packages/report/'+script+'.ts',...args],
  {encoding:'utf8',timeout:30000,env:{...process.env,ZEBOT_REPORT_JSON:'1'}})
const disclose=input=>run('select',[input],['--permission','--allow-fs-read='+input,
  '--allow-fs-read='+resolve('packages','report','*')])

for(const [fixture,language,net,total,display] of [
  ['report-02','en',[10005,2000,0],12005,'SAR 120.05'],['report-03','ar',[4175],4175,'41.75 ر.س']
]) test('W06 controlled input, exact consent, durable verification '+fixture,t=>{
  const req={...setup(t),language}
  const bytes=readFileSync('fixtures/'+fixture+'.json')
  writeFileSync(req.input,bytes)
  writeFileSync(join(req.root,'sibling.json'),'DENIED')
  const selected=disclose(req.input)
  assert.equal(selected.status,0,selected.stderr)
  const inputDigest=hash('sha256',bytes)
  assert.deepEqual(JSON.parse(selected.stdout),{fixture,inputDigest})
  const args=[req.root,req.id,language,req.date,req.input,inputDigest]
  const preview=run('durable',['prepare',...args])
  assert.equal(preview.status,0,preview.stderr)
  const {report,state}=JSON.parse(preview.stdout)
  assert.equal(state,'prepared')
  assert.equal(report.display,display)
  assert.deepEqual(report.net,net)
  assert.equal(report.total,total)
  assert.equal(verifyReport(bytes,report,req),true)
  for(const altered of [{date:'2028-02-28'},{currency:'EUR'},{display:'0'},{author:'model'},
      {citations:[...report.citations,report.citations[0]]},{restrictions:[]}]){
    assert.equal(verifyReport(bytes,{...report,...altered},req),false)
  }
  const saved=reportAction('save',{...req,inputDigest})
  assert.equal(saved.state,'verified')
  assert.deepEqual(saved.report,report)
  const reopened=run('durable',['open',...args])
  assert.equal(reopened.status,0,reopened.stderr)
  assert.deepEqual(JSON.parse(reopened.stdout),JSON.parse(JSON.stringify(saved)))
})

test('W06 changing a chosen file even to another allowed input requires new consent',t=>{
  const req=setup(t)
  const old=readFileSync('fixtures/report-01.json')
  writeFileSync(req.input,readFileSync('fixtures/report-02.json'))
  assert.throws(()=>reportAction('save',{...req,inputDigest:hash('sha256',old)}),/CHANGED/)
  assert.equal(existsSync(join(req.root,'data')),false)
  writeFileSync(req.input,'{"private":"denied-content"}')
  const denied=disclose(req.input)
  assert.equal(denied.status,1)
  assert.equal(denied.stdout,'')
  assert.ok(!(denied.stderr.includes('denied-content')||denied.stderr.includes(req.input)))
})
