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
  assert.ok(item && ['W01','W02','W03','W04','W05','W06','W07','W08','W09','W10','W11','W12','W13','W14','W15','W16','W17','W18','W19','W20','W22','W23','W24','W25','W26','W30','W31','W32','W33','W34','W35','W36','W37','W38','W39','W40','W41','W42','W43','W45','W46'].includes(order),'unsupported parity scope')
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
    if(files&&['PP','R022','R031','R034','R023','R191','R015','R074','R028','R020','R035','R036','R025','R024','R005','R029','R011','R032','R040','R193','R001','R072','R003','R026','R192','R016','R019','R009','R033','R007','R038','R006','R010','R002','R041','R014','R198','R012','R013'].includes(pin.key)){
      assert.equal(blob(readOrdinary(resolve(files),pin.path)),pin.blob,src.unit)
      compared.push(src.unit)
      continue
    }
    if (local) {
      const bytes=execFileSync('git',['-C',resolve(local),'show',pin.commit+':'+pin.path],{maxBuffer:8_000_000})
      assert.equal(blob(bytes),pin.blob,src.unit)
      compared.push(src.unit)
    } else if(process.env.ZEBOT_REQUIRE_SOURCE==='1' && (order!=='W01'||['ZB','AD'].includes(pin.key)))throw Error('missing donor '+pin.key)
  }
  if(order==='W25')assert.equal(blob(readOrdinary(process.cwd(),'labs/wallet/zebot-zecard-lab.mjs')),rights.units.C06.blob,'frozen lab drift')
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
