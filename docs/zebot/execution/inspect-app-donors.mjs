// W02 read-only donor comparison. No project bootstrap, provider requests or secrets.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {blob} from '../../../tools/intake/notice-check.ts'
import {verifyRights} from '../../../tools/intake/index.ts'
const pins=verifyRights(readFileSync('tools/intake/rights.json','utf8')).units
async function pure(unit){
  const {path,commit,blob:hash}=pins[unit]
  const source=execFileSync('git',['-C',process.env.ZEBOT_SOURCE_ZB,'show',commit+':'+path])
  assert.equal(blob(source),hash)
  const js=stripTypeScriptTypes(source.toString())
  return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
}
const {createTeam}=await pure('C02')
const {routeZeBot}=await pure('C08')
const roles=['main','chief-of-staff','secretary','custom']
const profiles=roles.map((role,i)=>({role,id:role,delegates:i?[]:roles.slice(1),
  selection:{instanceId:['account-a','account-b','third','local'][i],model:['x','x','y','z'][i]}}))
const enabled=profiles.map(p=>p.selection)
const team=createTeam('w1',profiles,()=>enabled)
const plan=id=>team.plan([id])[0]
for(const p of profiles){
  assert.deepEqual(plan(p.id).selection,p.selection)
  assert.deepEqual(plan(p.id).memoryScope,['w1',p.id])
}
enabled.splice(1,1)
assert.throws(()=>plan('chief-of-staff'),/Pinned route unavailable/)
assert.equal(plan('main').selection.instanceId,'account-a')
assert.throws(()=>team.plan(['custom','secretary']),/Delegation denied/)
assert.equal(routeZeBot('زيبوت، أصلح الخطأ في الكود').kind,'build')
assert.equal(routeZeBot('Ze, fix the tests').kind,'build')
assert.equal(routeZeBot('Ze, send an email').kind,'hold')
assert.equal(routeZeBot('لخص هذه الفاتورة').kind,'native')
console.log('4 plan selections, 4 scope keys, 3 isolation assertions, 4 composer outcomes. Donor logic only.')
