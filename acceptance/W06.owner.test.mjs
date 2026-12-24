import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {reportAction} from '../packages/report/durable.ts'
import {Reader} from '../apps/owner/reader.ts'

const input='fixtures/report-01.json'
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ze-report-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5}))
  return {root,id:'invoice',language:'en',date:'2028-02-29',input}
}
for (const language of ['ar','en']) test('W06 save, reopen, retry and independently verify '+language,t=>{
  const request={...setup(t),language}
  const result=reportAction('save',request)
  assert.equal(result.state,'verified')
  assert.equal(result.report.total,9500)
  assert.deepEqual(reportAction('open',request),result)
  assert.deepEqual(reportAction('save',request),result)
  assert.throws(()=>reportAction('open',{...request,date:'2028-03-01'}))
  assert.throws(()=>reportAction('save',{...request,language:language==='ar'?'en':'ar'}))
  const reader=new Reader(join(request.root,'data','owner.sqlite'))
  try {
    assert.equal(reader.effectState('effect-invoice'),'settled')
    assert.equal(reader.receipts('effect-invoice').length,1)
    assert.ok(reader.verifyJournal().ok)
  }finally{reader.close()}
  const file=join(request.root,'reports','report-invoice.json')
  writeFileSync(file,readFileSync(file,'utf8').replace('9500','9501'))
  assert.throws(()=>reportAction('open',request))
  assert.throws(()=>reportAction('save',request))
})
test('W06 staged preview cancellation persists across restart',t=>{
  const req=setup(t)
  assert.equal(reportAction('prepare',req).state,'prepared')
  assert.equal(reportAction('cancel',req).state,'cancelled')
  assert.throws(()=>reportAction('save',req))
  assert.equal(existsSync(join(req.root,'reports','report-invoice.json')),false)
})
test('W06 CLI opens a saved artifact in a fresh process',t=>{
  const req=setup(t)
  for (const action of ['save','open']) {
    const child=spawnSync(process.execPath,['packages/report/durable.ts',action,req.root,req.id,'en',req.date,input],{encoding:'utf8'})
    assert.equal(child.status,0,child.stderr)
    assert.match(child.stdout,/SAR 95\.00/)
  }
})

test('W06 crash after file flush, before acknowledgement, recovers once without retrying',t=>{
  const req=setup(t)
  const child=spawnSync(process.execPath,['--input-type=module','--eval',`
    import fs from 'node:fs'
    import {syncBuiltinESMExports} from 'node:module'
    import {reportAction} from './packages/report/durable.ts'
    const write=fs.writeFileSync
    fs.writeFileSync=(file,...args)=>{
      write(file,...args)
      if(String(file).endsWith('report-invoice.json')) process.exit(86)
    }
    syncBuiltinESMExports()
    reportAction('save',JSON.parse(process.argv[1]))
  `,JSON.stringify(req)],{encoding:'utf8'})
  assert.equal(child.status,86,child.stderr)
  assert.throws(()=>reportAction('open',req))
  const recovered=reportAction('recover',req)
  assert.equal(recovered.receipt.receiptRef,'report-invoice-recovered')
  assert.equal(recovered.receipt.attempt,1)
  assert.deepEqual(reportAction('open',req),recovered)
})
test('W06 save never adopts a pre-existing file, even with matching bytes',t=>{
  const req=setup(t)
  const preview=reportAction('prepare',req).report
  writeFileSync(join(req.root,'reports','report-invoice.json'),JSON.stringify(preview)+'\n')
  assert.throws(()=>reportAction('save',req),/OCCUPIED/)
  assert.throws(()=>reportAction('recover',req))
})

test('Expired reservation cancels the original and needs a fresh report ID',t=>{
  const req=setup(t)
  reportAction('prepare',req)
  writeFileSync(join(req.root,'reports','report-invoice.json'),'unrelated')
  assert.throws(()=>reportAction('save',req),/OCCUPIED/)
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+61000)
  assert.throws(()=>reportAction('save',req),/RESTART/)
  assert.throws(()=>reportAction('save',req),/CANCELLED/)
  assert.equal(reportAction('save',{...req,id:'fresh'}).state,'verified')
})
