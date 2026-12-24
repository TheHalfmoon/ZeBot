import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {calibrate} from './observer.ts'
import {trial,type Host} from './controls.ts'
import {hermes} from './hermes.ts'
import {orcel} from './orcel.ts'
import gate from './decision.json' with {type:'json'}
import config from '../../fixtures/W02.json' with {type:'json'}

export function digest(){
  const hash=createHash('sha256')
  const files=readdirSync(import.meta.dirname).filter(f=>/\.(ts|json)$/.test(f)).sort()
  for(const path of [...files,'../../fixtures/report-01.json','../../fixtures/W02.json','../../pnpm-lock.yaml']){
    hash.update(path+'\0').update(readFileSync(join(import.meta.dirname,path)))
  }
  return hash.digest('hex')
}
type Observation={host:string,state:string}
export function compare(results:Observation[]){
  // This CLI has no physical-device or battery instrument. Missing evidence is
  // not a failed measurement and cannot be converted to a pass by caller input.
  return {...gate,results,eligible:[]}
}
async function run(host:string){
  if(host==='C')return hermes()
  if(host==='D')return orcel()
  assert.ok(host==='A'||host==='B')
  const rows=await trial(host as Host)
  assert.equal(rows.length,config.repeats*Object.keys(config.cases).length)
  return {host,state:'missing-P1',rows}
}
if(import.meta.main){
  const [verb,...args]=process.argv.slice(2)
  assert.ok(verb==='trial'||verb==='compare')
  const name=verb==='trial'?args[1]:undefined
  assert.deepEqual(args,[...(verb==='trial'?['--candidate',name]:[]),'--offline','--profile','report-01'])
  const harness=digest()
  const controls=calibrate()
  const results=[]
  for(const candidate of name?[name]:['C','D','A','B'])results.push(await run(candidate))
  assert.equal(digest(),harness,'harness changed during trial')
  console.log(JSON.stringify({harness,controls,platform:process.platform,node:process.versions.node,...compare(results)}))
}
