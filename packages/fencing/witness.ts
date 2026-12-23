// Synthetic separate authority. The caller must never restore this database
// with an owner snapshot. See README.md for the unqualified trust boundary.
import {createHmac,createPublicKey,randomUUID,verify} from 'node:crypto'
import type {Anchor} from './anchor.ts'
import {DatabaseSync} from 'node:sqlite'

type Checkpoint=Readonly<{
  workspace:string, incarnation:string, owner:string, epoch:number, sequence:number,
  digest:string, floor:number, pendingEffect?:string, phase:'active'|'pending'|'frozen'|'released', target:string|null
}>
type Command={op:'freeze',target:string}|{op:'release'|'accept'}|
  {op:'consume',receipt:number,effect?:string}|{op:'checkpoint'|'settle',digest:string}

export function statement(state:Checkpoint,command:Command) {
  return JSON.stringify(['ZeBot.continuity.v1',state,command])
}
function key(encoded:string) {
  if(typeof encoded!=='string'||encoded.length>128) throw Error('invalid owner key')
  const result=createPublicKey({key:Buffer.from(encoded,'base64'),format:'der',type:'spki'})
  if(result.asymmetricKeyType!=='ed25519'||result.export({format:'der',type:'spki'}).toString('base64')!==encoded)
    throw Error('invalid owner key')
  return result
}
function digest(value:string) {
  if(typeof value!=='string'||!/^[0-9a-f]{64}$/.test(value)) throw Error('invalid checkpoint digest')
  return value
}
function raised(n:number){
  if(!Number.isSafeInteger(n+1)) throw Error('counter exhausted')
  return n+1
}
function transition(current:Checkpoint,command:Command):Checkpoint {
  const next={...current,sequence:raised(current.sequence)}
  switch(command.op) {
    case 'consume':
      if(command.effect!==undefined&&(typeof command.effect!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(command.effect)))
        throw Error('invalid effect')
      if(current.phase==='active' && command.receipt===raised(current.floor))
        return {...next,phase:'pending',floor:command.receipt,...(command.effect?{pendingEffect:command.effect}:{})}
      break
    case 'settle':
      if(current.phase==='pending' && command.digest!==current.digest){
        const {pendingEffect,...settled}=next
        return {...settled,phase:'active',digest:digest(command.digest)}
      }
      break
    case 'checkpoint':
      if((current.phase==='active'||current.phase==='frozen') && command.digest!==current.digest)
        return {...next,digest:digest(command.digest)}
      break
    case 'freeze':
      key(command.target)
      if(current.phase==='active' && current.owner!==command.target)
        return {...next,phase:'frozen',target:command.target}
      break
    case 'release':
      if(current.phase==='frozen') return {...next,phase:'released'}
      break
    case 'accept':
      if(current.phase==='released' && current.target)
        return {...next,phase:'active',owner:current.target,target:null,epoch:raised(current.epoch)}
      break
  }
  throw Error('fenced transition')
}

export class Continuity {
  #db:DatabaseSync
  #secret:Buffer
  #anchor:Anchor|undefined
  get anchored(){return !!this.#anchor}
  constructor(path:string,secret:Uint8Array,anchor?:Anchor) {
    this.#anchor=anchor
    if(secret.byteLength!==32) throw Error('witness key required')
    this.#secret=Buffer.from(secret)
    this.#db=new DatabaseSync(path,{allowExtension:false})
    try{
      this.#db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;
        CREATE TABLE IF NOT EXISTS continuity(workspace TEXT PRIMARY KEY, record TEXT NOT NULL, mac TEXT NOT NULL) STRICT`)
    }catch(err){this.close();throw err}
  }
  close(){
    this.#secret.fill(0)
    if(this.#db.isOpen)this.#db.close()
  }
  #mac(record:string) {
    const mac=createHmac('sha256',this.#secret)
    if(this.#anchor)mac.update('ZeBot.anchored.v1\0')
    return mac.update(record).digest('hex')
  }
  // Out-of-band provisioning only. Never call as fallback for a missing record.
  create(workspace:string,owner:string,initial:string):Checkpoint {
    if(typeof workspace!=='string'||!workspace.trim()||workspace.length>256||workspace.includes('\0')) throw Error('invalid workspace')
    key(owner)
    const state:Checkpoint=Object.freeze({workspace,incarnation:randomUUID(),owner,epoch:1,sequence:1,
      digest:digest(initial),floor:0,phase:'active',target:null})
    const record=JSON.stringify(state)
    const mac=this.#mac(record)
    this.#db.exec('BEGIN IMMEDIATE')
    try{
      this.#db.prepare('INSERT INTO continuity VALUES (?,?,?)').run(workspace,record,mac)
      if(this.#anchor&&this.#anchor.replace('witness:'+workspace,null,mac)!==true)throw Error('anchor already provisioned')
      this.#db.exec('COMMIT')
    }catch(error){
      if(this.#db.isTransaction)this.#db.exec('ROLLBACK')
      throw error
    }
    return state
  }
  read(workspace:string):Checkpoint {
    const row=this.#db.prepare('SELECT record,mac FROM continuity WHERE workspace=?').get(workspace)
    if(!row||typeof row.record!=='string'||row.mac!==this.#mac(row.record)) throw Error('missing or invalid witness')
    if(this.#anchor&&this.#anchor.current('witness:'+workspace)!==row.mac)throw Error('anchor mismatch')
    const state=JSON.parse(row.record) as Checkpoint
    if(state.workspace!==workspace) throw Error('witness scope')
    return Object.freeze(state)
  }
  advance(expected:Checkpoint,command:Command,signature:Uint8Array):Checkpoint {
    const bytes=statement(expected,command)
    const [,snapshot,action]=JSON.parse(bytes) as [string,Checkpoint,Command]
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      const state=this.read(snapshot.workspace)
      if(JSON.stringify(state)!==JSON.stringify(snapshot)) throw Error('stale checkpoint')
      const signer=action.op==='accept'?state.target:state.owner
      if(!signer||signature.byteLength!==64||!verify(null,Buffer.from(bytes),key(signer),signature)) throw Error('invalid transfer proof')
      const next=transition(state,action)
      const record=JSON.stringify(next)
      if(this.#db.prepare('UPDATE continuity SET record=?, mac=? WHERE workspace=?')
        .run(record,this.#mac(record),state.workspace).changes!==1) throw Error('missing witness')
      // Publish the exact state at the independent boundary first. A lost
      // acknowledgement or a failed local commit prevents further dispatch.
      if(this.#anchor&&this.#anchor.replace('witness:'+state.workspace,this.#mac(JSON.stringify(state)),this.#mac(record))!==true)
        throw Error('stale anchor')
      this.#db.exec('COMMIT')
      return Object.freeze(next)
    }catch(error){
      if(this.#db.isTransaction)this.#db.exec('ROLLBACK')
      throw error
    }
  }
}
