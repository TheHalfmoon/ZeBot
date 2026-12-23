import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fork,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {copyFileSync,mkdtempSync,rmSync} from 'node:fs'

for(const restricted of [true,false])test(restricted?
  'W06 file selection with one read grant and no sibling or network':
  'W06 durable owner rejects changed bytes and inherited preview',async t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-consent-'))
  const input=join(root,'invoice.json')
  copyFileSync('fixtures/report-02.json',input)
  const child=fork(resolve('packages/report/worker.mjs'),[root],{execArgv:restricted?[
    '--permission','--allow-fs-read='+resolve('packages'),'--allow-fs-read='+resolve('apps'),
    '--allow-fs-read='+resolve('tools/intake'),'--allow-fs-read='+resolve('node_modules'),'--allow-fs-read='+resolve('package.json'),
    '--allow-fs-read='+input]:[],windowsHide:true})
  t.after(async()=>{
    if(child.connected){
      const done=once(child,'exit')
      child.disconnect()
      await done
    }
    rmSync(root,{recursive:true,force:true,maxRetries:4})
  })
  const send=async(action,input)=>{
    const response=new Promise((resolve,reject)=>{
      const fail=code=>reject(Error('Worker exit '+code))
      child.once('exit',fail)
      child.once('message',({result})=>{child.off('exit',fail);resolve(result)})
    })
    child.send({action,input,payload:[action,'en','2026-12-23','1']})
    return response
  }
  assert.equal(await send('prepare'),null)
  assert.deepEqual(await send('bind'),{fixture:'report-01'})
  if(restricted){
    assert.equal(await send('prepare'),null)
    assert.equal(await send('choose',resolve('fixtures/report-03.json')),null)
    assert.deepEqual(await send('choose',input),{fixture:'report-02'})
    return
  }
  assert.deepEqual(await send('choose',input),{fixture:'report-02'})
  assert.equal(await send('save'),null)
  assert.equal((await send('prepare')).report.total,12005)
  copyFileSync('fixtures/report-03.json',input)
  assert.equal(await send('save'),null)
  await send('choose',input)
  assert.equal((await send('prepare')).report.total,4175)
  await send('bind')
  await send('choose',input)
  assert.equal(await send('save'),null)
  await send('prepare')
  assert.equal((await send('save')).state,'verified')
  assert.equal((await send('open')).report.total,4175)
})
test('W06 CLI prints the selected invoice digest label',()=>{
  const cli=spawnSync(process.execPath,['packages/report/cli.ts','en','fixtures/report-02.json'],{encoding:'utf8'})
  assert.equal(cli.status,0,cli.stderr)
  assert.match(cli.stdout,/report-02 SHA-256/)
})
