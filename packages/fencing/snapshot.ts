// W46 offline synthetic handoff. Adapt apps/owner/index.ts witnessSnapshot
// and reuse W05 Witness + Reader directly. Both input files must be quiescent.
import {hash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {lstatSync,realpathSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createReportSession} from '../report/durable.ts'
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

type Observation={businessKey:string,attempt:number,digest:string}
function inspectSnapshot({database,witnessDirectory}:Image,workspace:string,effect?:string,observed?:Observation){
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
    // Adapt W05 report completion's independent-reader and outbox checks.
    // A lost acknowledgment can leave no receipt even after verified lookup.
    if(observed){
      if(!effect||!Number.isSafeInteger(observed.attempt)||observed.attempt<1||
         typeof observed.businessKey!=='string'||typeof observed.digest!=='string'||
         !db.prepare(`SELECT 1 FROM effect e JOIN verification v ON v.effect=e.id
          WHERE e.id=? AND e.kind='action' AND e.state='settled'
          AND e.businessKey=? AND e.attempt=? AND e.actionHash=?
          AND v.reader='independent-reader' AND v.state='verified'
          AND v.expectedHash=e.actionHash AND v.observedHash=e.actionHash
          AND NOT EXISTS (SELECT 1 FROM outbox WHERE effect=e.id)`)
          .get(effect,observed.businessKey,observed.attempt,observed.digest))
        throw Error('unverified effect')
    }else if(effect&&!db.prepare("SELECT 1 FROM effect WHERE id=? AND state='reserved' AND kind='action'").get(effect))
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

type Claim={op:'consume',receipt:number,effect:string}
type Executor=Parameters<Owner['dispatch']>[1]

// Trusted coordinator, exclusively held synthetic profile and local executor.
// A successful claim deliberately remains pending until independent settlement.
// Never accept profile paths, credentials, or an executor from renderer input.
export function dispatchSnapshot(authority:Continuity,options:OwnerOptions,expected:Checkpoint,
  command:Claim,signature:Uint8Array,execute:Executor){
  return dispatchBound(authority,options,expected,command,signature,execute)
}

function dispatchBound(authority:Continuity,options:OwnerOptions,expected:Checkpoint,
  command:Claim,signature:Uint8Array,execute:Executor,live?:Owner){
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
  const owner=live??openOwner(config)
  try{
    if(!owner.continuity().dispatchAllowed)throw Error('owner unavailable')
    let invoked=false
    const result=owner.dispatch(action.effect,effect=>{
      // A failure between the independent hold and W05's durable send is
      // uncertain. Losing the receipt must never release a successor.
      if(effect.id!==action.effect||JSON.stringify(authority.read(config.workspace))!==JSON.stringify(pending))
        throw Error('lost hold')
      // An existing W06 owner uses its own clock. Include its durable send
      // observation even if time regressed during the last authority read.
      if(live){
        const witness=new Witness(config.witnessDirectory)
        try{
          const proof=witness.read()
          if(!proof.ok||proof.record.phase!=='final'||proof.record.workspace!==config.workspace)
            throw Error('lost owner witness')
          latest=Math.max(latest,proof.record.highestTime)
        }finally{witness.close()}
      }
      const now=config.wallClock!()
      if(!clockValid||now>=effect.permitUntil)throw Error('permit expired')
      invoked=true
      return execute(effect)
    })
    return {pending,result,invoked}
  }finally{if(!live)owner.close()}
}

// W06 adapter for a trusted, pre-provisioned synthetic profile only. Never
// take an arbitrary Owner plus paths: the W05 handle exposes no file identity.
// Create and retain the sole W06 session here, exposing neither raw dispatch
// nor the unguarded save path. No authority or signing keys are generated.
export function openReportFence(authority:Continuity,root:string,expected:Checkpoint){
  const initial=structuredClone(expected)
  const workspace='report-workspace'
  if(!authority.anchored||initial.workspace!==workspace||initial.phase!=='active'||
    JSON.stringify(authority.read(workspace))!==JSON.stringify(initial))throw Error('stale admission')
  if(resolve(root)!==root||realpathSync.native(root)!==root)throw Error('invalid report root')
  const options:OwnerOptions={database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
    workspace,ownerKey:'report-local',profile:'profile-synthetic'}
  for(const name of ['data','reports','witness']){
    if(!lstatSync(join(root,name)).isDirectory())throw Error('invalid report directory')
  }
  for(const file of [options.database,join(options.witnessDirectory,'authority-witness.sqlite'),
    join(options.witnessDirectory,'authority-witness.key')]){
    const stat=lstatSync(file)
    if(!stat.isFile()||stat.nlink!==1)throw Error('invalid report file')
  }
  const before=inspectSnapshot(options,workspace)
  if(before.digest!==initial.digest||Date.now()<before.highestTime)throw Error('snapshot mismatch')
  const session=createReportSession(root)
  try{
    if(!session.resume())throw Error('missing report profile')
    const owner=session.authority()
    if(!owner.continuity().dispatchAllowed||JSON.stringify(authority.read(workspace))!==JSON.stringify(initial))
      throw Error('stale admission')
    const opened=ownerSnapshot(options,workspace)
    const sequence=initial.sequence+Number(opened!==initial.digest)
    return {
      close:()=>session.close(),
      dispatch(checkpoint:Checkpoint,command:Claim,signature:Uint8Array,execute:Executor){
        // Recovery can update the clock in both files. Require the trusted
        // coordinator to reconcile and sign that exact successor separately.
        const current=structuredClone(checkpoint)
        if(session.authority()!==owner||current.digest!==opened||current.sequence!==sequence||
          current.incarnation!==initial.incarnation||current.floor!==initial.floor||
          current.owner!==initial.owner||current.epoch!==initial.epoch||current.phase!=='active')
          throw Error('unapproved report image')
        return dispatchBound(authority,options,current,command,signature,execute,owner)
      },
    }
  }catch(error){session.close();throw error}
}

// Only the coordinator may supply the independent observation and signed
// successor. Never synthesize a result from an attempted send or its receipt.
export function settleSnapshot(authority:Continuity,image:Image,expected:Checkpoint,
  observed:Observation,signature:Uint8Array){
  const state=structuredClone(expected)
  if(!authority.anchored||state.phase!=='pending'||!state.pendingEffect||!observed)
    throw Error('missing hold')
  const {digest}=inspectSnapshot(image,state.workspace,state.pendingEffect,structuredClone(observed))
  return authority.advance(state,{op:'settle',digest},signature)
}
