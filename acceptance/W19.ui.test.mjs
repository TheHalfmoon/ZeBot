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
