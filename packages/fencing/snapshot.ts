// W46 offline synthetic handoff. Adapt apps/owner/index.ts witnessSnapshot
// and reuse W05 Witness + Reader directly. Both input files must be quiescent.
import {hash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {Witness} from '../../apps/owner/store.ts'
import {Reader} from '../../apps/owner/reader.ts'
import type {Continuity} from './witness.ts'

type Image=Readonly<{database:string,witnessDirectory:string}>
type Checkpoint=ReturnType<Continuity['read']>
type Handoff=Extract<Parameters<Continuity['advance']>[1],{op:'freeze'|'release'|'accept'|'consume'}>

// Provision only from an independently validated original W05 profile.
// Node 26 serialize() includes the committed WAL pages. Never hash just the
// main database file. Exact physical copies are required for this fixture.
export function ownerSnapshot({database,witnessDirectory}:Image,workspace:string){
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
    return hash('sha256',JSON.stringify(['ZeBot.W05.image.v1',r,hash('sha256',bytes)]))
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
