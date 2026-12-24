// Expo 58.1.3 generated debug overlays, adapted using app.json's blockedPermissions.
// Only for disposable prebuilds. The separate native build and lock checks still apply.
import {join,resolve} from 'node:path'
import {renameSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {sha} from '../intake/check-lock.ts'
import {readOrdinary} from '../intake/notice-check.ts'
import {verifyManifest} from './prepare.ts'

const generated='fb1795032c764d975376e1612ab7022058eca2268a45efbe731a47a5d3ac0f60'
const offline='e88c60d4d81159fc3c16aecabb48e33add289e0289a6fc32451f1f76133c0140'
export function prepareDebug(stage:string,apply=false){
  const root=resolve(stage)
  const main='android/app/src/main/AndroidManifest.xml'
  readOrdinary(root,main)
  verifyManifest(join(root,main))
  const read=(path:string)=>readOrdinary(root,path).toString('utf8').replace(/\r\n/g,'\n')
  const variants=['debug','debugOptimized'].map(name=>{
    const path='android/app/src/'+name+'/AndroidManifest.xml'
    const xml=read(path)
    if(sha(xml)===offline)return {path,xml,changed:false}
    if(sha(xml)!==generated)throw Error('Unexpected generated overlay '+name)
    const output=xml.replace('SYSTEM_ALERT_WINDOW"/>','SYSTEM_ALERT_WINDOW" tools:node="remove"/>')
      .replace('usesCleartextTraffic="true"','usesCleartextTraffic="false"')
    if(sha(output)!==offline)throw Error('Unexpected offline overlay')
    return {path,xml:output,changed:true}
  })
  if(apply)for(const {path,xml,changed} of variants){
    if(!changed)continue
    const dest=join(root,path),tmp=dest+'.'+randomUUID()
    writeFileSync(tmp,xml,{flag:'wx'})
    renameSync(tmp,dest)
  }
  for(const {path} of variants)if(sha(read(path))!==offline)throw Error('Offline overlay required')
  return {changed:variants.filter(v=>v.changed).length,sha256:offline,mergedManifest:'unverified'}
}
if(import.meta.main){
  const [stage,mode,...extra]=process.argv.slice(2)
  if(!stage||!mode||extra.length||!['--apply','--check'].includes(mode))throw Error('Expected EXPO_STAGE --apply or --check')
  console.log(JSON.stringify(prepareDebug(stage,mode==='--apply')))
}
