// Owner-only synthetic W32. Adapt desktop.mjs recoveryFile, keeping W12 as
// the only importer and W46 as the independent head. See README.md.
import type {Memory} from '../../packages/memory/index.ts'
import {factCodec} from '../../packages/memory/seal.ts'

type Actor={workspace:string,subject:string}
const format='ZeBot.memory-backup.v1',limit=4194304
function deny():never{throw Error('restore unavailable')}
function guarded<T>(operation:()=>T):T{
  try{return operation()}catch{deny()}
}
function envelope(actor:Actor,key:Buffer){
  return factCodec(key,JSON.stringify([format,actor.workspace,actor.subject]))
}
function seal(encoded:string,actor:Actor,key:Buffer){
  if(Buffer.byteLength(encoded)>limit)deny()
  const codec=envelope(actor,key)
  try{return codec.seal(format,1,encoded)}finally{codec.close()}
}
function unseal(data:string,actor:Actor,key:Buffer){
  if(typeof data!=='string'||!data.length||data.length>2*limit||
     Buffer.from(data,'base64').toString('base64')!==data)deny()
  const codec=envelope(actor,key)
  try{
    const encoded=codec.open(format,1,data)
    if(Buffer.byteLength(encoded)>limit)deny()
    const parsed=JSON.parse(encoded)
    if(parsed?.format!==format||Object.keys(parsed).length!==2||!Array.isArray(parsed.rows))deny()
    return {encoded,rows:parsed.rows}
  }finally{codec.close()}
}

// No grant, key, credential, deletion head or derived view in the archive.
export function snapshot(memory:Memory,actor:Actor,key:Buffer){
  return guarded(()=>{
    const rows=memory.recoveryRows(actor)
    return seal(JSON.stringify({format,rows}),actor,key)
  })
}
export function rotateBackup(data:string,actor:Actor,previous:Buffer,next:Buffer){
  return guarded(()=>{
    if(previous.equals(next))deny()
    return seal(unseal(data,actor,previous).encoded,actor,next)
  })
}

// Trusted owner supplies an existing witnessed store. Never mount the image
// or derive membership from it. A lost reply can safely retry W12 repair.
export function quarantine(data:string,identity:Actor){
  const actor={...identity}
  let active:Memory|undefined
  function read<T>(project:(memory:Memory,view:ReturnType<Memory['ownerView']>)=>T){
    return guarded(()=>{
      const memory=active??deny()
      return project(memory,memory.ownerView(actor))
    })
  }
  return {
    resume(memory:Memory,key:Buffer){
      active=undefined
      return guarded(()=>{
        const restored=memory.repair(actor,unseal(data,actor,key).rows)
        memory.ownerView(actor)
        active=memory
        return restored
      })
    },
    view:()=>read((_,{records,incomplete})=>incomplete?
      {history:'unknown',action:'request-source',records}:{history:'complete',records}),
    search:(query:string)=>read(memory=>memory.search(actor,query)),
    export:()=>read((_,view)=>view.records),
    summary:()=>read(memory=>memory.summary(actor)),
    notify:(id:string)=>read(memory=>memory.notify(actor,id)),
    rollback(){active=undefined}
  }
}
