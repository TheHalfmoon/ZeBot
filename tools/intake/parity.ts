import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {check} from './index.ts'
import {blob,readOrdinary} from './notice-check.ts'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
const json=(file:string)=>JSON.parse(readFileSync(file,'utf8'))
export function parity(order:string){
  const rights=json('tools/intake/rights.json')
  const orders=json('docs/zebot/master-plan-v2/WORK-ORDERS.json')
  const item=orders.find((w:{id:string})=>w.id===order)
  assert.ok(item && ['W01','W02','W03','W04','W05','W06','W07','W08','W30'].includes(order),'unsupported parity scope')
  check(process.cwd())
  const compared:string[]=[]
  const inputs=[...item.inputs,...rights.adaptations.map((pin:{commit:string,path:string,key:string})=>({
    unit:pin.key,sourcePath:pin.path,sha:pin.commit,pin
  }))]
  for (const src of inputs) {
    const pin=src.pin??rights.units[src.unit]
    assert.equal(pin.path,src.sourcePath)
    assert.equal(pin.commit,src.sha)
    const files=process.env['ZEBOT_FILES_'+pin.key]
    const local=process.env['ZEBOT_SOURCE_'+pin.key]
    if(files&&['R023','R191','R015','R074','R028','R020','R036','R025'].includes(pin.key)){
      assert.equal(blob(readOrdinary(resolve(files),pin.path)),pin.blob,src.unit)
      compared.push(src.unit)
      continue
    }
    if (local) {
      const bytes=execFileSync('git',['-C',resolve(local),'show',pin.commit+':'+pin.path],{maxBuffer:8_000_000})
      assert.equal(blob(bytes),pin.blob,src.unit)
      compared.push(src.unit)
    } else if(process.env.ZEBOT_REQUIRE_SOURCE==='1' && (order==='W02'||order==='W03'||order==='W04'||order==='W05'||order==='W06'||order==='W07'||order==='W08'||order==='W30'||['ZB','AD'].includes(pin.key)))throw Error('missing donor '+pin.key)
  }
  if(order==='W07')assert.equal(blob(readOrdinary(process.cwd(),'packages/teach/draft.ts')),rights.units.C01.blob,'inherited TeachDraft drift')
  const p=json('package.json')
  assert.equal(p.packageManager,rights.toolPins.packageManager)
  assert.equal(p.engines.node,rights.toolPins.node)
  return {order,sourcePins:item.units,localBlobMatches:compared,unavailable:inputs.map(s=>s.unit).filter(k=>!compared.includes(k)),imports: rights.publicImports.length}
}
if(import.meta.main) {
  const [flag,order,mode]=process.argv.slice(2)
  assert.equal(flag,'--order')
  assert.equal(mode,'--offline')
  console.log(JSON.stringify(parity(order!)))
}
