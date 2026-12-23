import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {SimulatedDevices} from '../packages/devices/simulator.ts'

test('Consent is scoped to operation and installation. Replacement has no grants.',t=>{
  const ui=new SimulatedDevices()
  t.after(()=>ui.close())
  const a=ui.register('Desk'), b=ui.register('Desk')
  assert.notEqual(a.id,b.id)
  assert.notEqual(a.fingerprint,b.fingerprint)
  assert.deepEqual(a.permissions,[])
  assert.throws(()=>ui.probe(a.id,'bell'),/denied/)
  ui.consent(a.id,'bell',true)
  assert.throws(()=>ui.probe(b.id,'bell'),/denied/)
  assert.throws(()=>ui.probe(a.id,'status'),/denied/)
  assert.equal(ui.probe(a.id,'bell').bells,1)
  ui.consent(a.id,'bell',false)
  assert.throws(()=>ui.probe(a.id,'bell'),/denied/)
  ui.consent(a.id,'status',true)
  assert.equal(ui.probe(a.id,'status').bells,1)
  assert.throws(()=>ui.consent(a.id,'shell',true))
  assert.throws(()=>ui.consent(a.id,'bell','yes'))
  assert.throws(()=>ui.register('Desk\x1b[2J'))
  ui.revoke(a.id)
  const replacement=ui.register('Desk')
  assert.notEqual(replacement.id,a.id)
  assert.throws(()=>ui.probe(a.id,'status'),/inactive/)
  assert.throws(()=>ui.probe(replacement.id,'status'),/denied/)
  assert.deepEqual(ui.list().map(x=>x.id),[b.id,replacement.id])
})

test('Bilingual terminal flow lists and revokes permissions without network or file grants',()=>{
  const run=spawnSync(process.execPath,['--permission','--allow-fs-read=packages/devices','packages/devices/cli.ts','en'],{
    input:'pair Desk\ntry 1 bell\nallow 1 bell\ntry 1 bell\nar\nعرض\nمنع 1 bell\nاختبر 1 bell\nإلغاء 1\nعرض\nexit\n',
    encoding:'utf8',timeout:20000})
  assert.equal(run.status,0,run.stderr)
  assert.match(run.stdout,/Permission denied/)
  assert.match(run.stdout,/Bells 1/)
  assert.match(run.stdout,/الأذونات.*bell/)
  assert.match(run.stdout,/الإذن مرفوض/)
  assert.match(run.stdout,/لا أجهزة/)
  assert.doesNotMatch(run.stdout,/PRIVATE KEY/)
})

test('Signed local preview rejects pending work after grant rotation or replacement',async t=>{
  const sim=await SimulatedDevices.withPreview()
  t.after(()=>sim.close())
  const {id}=sim.register('Desk')
  assert.throws(()=>sim.prepare(id,'preview'),/denied/)
  sim.consent(id,'preview',true)
  const stale=sim.prepare(id,'preview')
  sim.consent(id,'preview',false)
  sim.consent(id,'preview',true)
  assert.throws(stale,/denied/)
  const fresh=sim.prepare(id,'preview')
  const {preview}=fresh()
  assert.equal(preview.total,9500)
  assert.equal(preview.citations[0].source,'/rows/0')
  assert.throws(fresh,/spent/)
  const pending=sim.prepare(id,'preview')
  sim.revoke(id)
  const other=sim.register('Desk')
  assert.throws(pending,/inactive/)
  assert.throws(()=>sim.probe(other.id,'preview'),/denied/)
})

test('CLI local report requires explicit mode and scope under read-only permission',()=>{
  for(const mode of [[],['--preview']]){
    const result=spawnSync(process.execPath,['--permission','--allow-fs-read=packages/devices',
      '--allow-fs-read=packages/report','--allow-fs-read=fixtures/report-01.json',
      'packages/devices/cli.ts','en',...mode],{
      input:'pair Desk\ntry 1 preview\nallow 1 preview\ntry 1 preview\ndeny 1 preview\ntry 1 preview\nexit\n',
      encoding:'utf8',timeout:20000})
    assert.equal(result.status,0,result.stderr)
    assert.equal(result.stdout.match(/Preview only SAR 95\.00/g)?.length??0,mode.length,result.stdout)
    assert.equal(result.stdout.match(/Permission denied/g)?.length,3-mode.length)
  }
})

test('W19 single test removes temporary consent after success and refusal without changing sibling permissions',t=>{
  let allowed=false
  const ui=new SimulatedDevices(()=>allowed)
  t.after(()=>ui.close())
  const {id}=ui.register('Desk')
  ui.consent(id,'status',true)
  assert.throws(()=>ui.testOnce(id,'status'))
  assert.throws(()=>ui.testOnce(id,'bell'))
  assert.deepEqual(ui.list()[0].permissions,['status'])
  allowed=true
  ui.testOnce(id,'bell')
  assert.equal(ui.list()[0].bells,1)
  assert.deepEqual(ui.list()[0].permissions,['status'])
  assert.throws(()=>ui.probe(id,'bell'))
  assert.equal(ui.probe(id,'status').bells,1)
  assert.throws(()=>ui.testOnce(id,'preview'))
  ui.revoke(id)
  assert.throws(()=>ui.testOnce(id,'bell'))
})
