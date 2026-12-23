// W46 offline synthetic handoff. Adapt apps/owner/index.ts witnessSnapshot
// and reuse W05 Witness + Reader directly. Both input files must be quiescent.
import {hash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {Witness} from '../../apps/owner/store.ts'
import {openOwner,type Owner,type OwnerOptions} from '../../apps/owner/index.ts'
import {Reader} from '../../apps/owner/reader.ts'
import type {Continuity} from './witness.ts'

type Image=Readonly<{database:string,witnessDirectory:string}>
type Checkpoint=ReturnType<Continuity['read']>
type Handoff=Extract<Parameters<Continuity['advance']>[1],{op:'freeze'|'release'|'accept'|'consume'}>

// Provision only from an independently validated original W05 profile.
// Node 26 serialize() includes the committed WAL pages. Never hash just the
// main database file. Exact physical copies are required for this fixture.
export function ownerSnapshot(image:Image,workspace:string){
  return inspectSnapshot(image,workspace).digest
}

function inspectSnapshot({database,witnessDirectory}:Image,workspace:string,effect?:string){
  const local=new Witness(witnessDirectory)
  const db=new DatabaseSync(database,{readOnly:true,allowExtension:false})
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    const row=db.prepare('SELECT * FROM workspace').get()
    const proof=local.read()
    if(!proof.ok || !row || row.id!==workspace || row.profile!=='profile-synthetic' ||
       row.storageMode!=='synthetic' || row.admission!==1) throw Error('invalid local snapshot')
    const r=proof.record
    if(r.phase!=='final' || r.workspace!==workspace || r.profile!==row.profile ||
       r.authoritySeq!==row.authoritySeq || r.dbSeq!==row.seq || r.highestEpoch!==row.epoch ||
       r.fence!==row.fence || r.highestTime!==row.highWaterTime || r.pendingHolds.length ||
       db.prepare("SELECT 1 FROM effect WHERE state IN ('sent','received','held')").get())
      throw Error('unreconciled snapshot')
    const reader=new Reader(database)
    try {
      const journal=reader.verifyJournal()
      if(!journal.ok || journal.events!==row.seq) throw Error('invalid journal')
    } finally {reader.close()}
    // Project declarations target Node 24. serialize() requires the pinned Node 26.
    const bytes=(db as DatabaseSync & {serialize():Uint8Array}).serialize()
    const digest=hash('sha256',JSON.stringify(['ZeBot.W05.image.v1',r,hash('sha256',bytes)]))
    if(effect&&!db.prepare("SELECT 1 FROM effect WHERE id=? AND state='reserved' AND kind='action'").get(effect))
      throw Error('ineligible reservation')
    return {digest,highestTime:r.highestTime}
  } finally {local.close();db.close()}
}

// Only the trusted coordinator may publish new digests after reconciliation.
// A recovering host can never promote its own restored digest through this API.
export function advanceSnapshot(authority:Continuity,image:Image,expected:Checkpoint,
  command:Handoff,signature:Uint8Array){
  const snapshot=structuredClone(expected), action=structuredClone(command)
  if(!['freeze','release','accept','consume'].includes(action.op)) throw Error('unsupported handoff')
  if(ownerSnapshot(image,snapshot.workspace)!==snapshot.digest) throw Error('snapshot mismatch')
  return authority.advance(snapshot,action,signature)
}

// Trusted coordinator, exclusively held synthetic profile and local executor.
// A successful claim deliberately remains pending until independent settlement.
// Never accept profile paths, credentials, or an executor from renderer input.
export function dispatchSnapshot(authority:Continuity,options:OwnerOptions,expected:Checkpoint,
  command:{op:'consume',receipt:number,effect:string},signature:Uint8Array,
  execute:Parameters<Owner['dispatch']>[1]){
  const config={...options}, snapshot=structuredClone(expected), action=structuredClone(command)
  if(!authority.anchored||config.workspace!==snapshot.workspace||config.profile!=='profile-synthetic'||
     config.personalData||action.op!=='consume'||typeof action.effect!=='string'||!action.effect||
     typeof execute!=='function')throw Error('invalid dispatch')
  const image=inspectSnapshot(config,config.workspace,action.effect)
  if(image.digest!==snapshot.digest)throw Error('snapshot mismatch')
  const clock=config.wallClock??Date.now
  let latest=image.highestTime, clockValid=true
  config.wallClock=()=>{
    const now=clock()
    if(!Number.isSafeInteger(now)||now<latest)clockValid=false
    latest=now
    return now
  }
  config.wallClock()
  if(!clockValid)throw Error('invalid dispatch clock')
  // Opening W05 performs recovery and may advance the clock in both files.
  // Finish binding the quiescent image before that first possible mutation.
  const pending=advanceSnapshot(authority,config,snapshot,action,signature)
  if(pending.phase!=='pending'||pending.floor!==action.receipt||pending.pendingEffect!==action.effect)throw Error('missing hold')
  const owner=openOwner(config)
  try{
    if(!owner.continuity().dispatchAllowed)throw Error('owner unavailable')
    let invoked=false
    const result=owner.dispatch(action.effect,effect=>{
      // A failure between the independent hold and W05's durable send is
      // uncertain. Losing the receipt must never release a successor.
      if(effect.id!==action.effect||JSON.stringify(authority.read(config.workspace))!==JSON.stringify(pending))
        throw Error('lost hold')
      const now=config.wallClock!()
      if(!clockValid||now>=effect.permitUntil)throw Error('permit expired')
      invoked=true
      return execute(effect)
    })
    return {pending,result,invoked}
  }finally{owner.close()}
}
