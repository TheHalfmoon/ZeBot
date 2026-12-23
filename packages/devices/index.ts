// W19. Adapted from Addat C25 Registry. See docs/zebot/execution/SESSION.md.
// One workspace per owner registry. Only call after verifying enrollment proof.
// Local projection only. Rebuild from witnessed state before accepting bindings.
type Enrollment = Readonly<{owner:string,device:string,instance:string,nickname:string,epoch:number}>
export class Registry {
  #instances = new Set<string>()
  #rows = new Map<string, Enrollment>()
  #active = new Set<string>()
  preview(owner:string, device:string, instance:string, nickname:string):Enrollment {
    const prior = this.#rows.get(device)
    if (![owner,device,instance,nickname].every(v=>typeof v==='string' && v.trim()===v && v.length>0 && v.length<=256)
        || this.#instances.has(instance) || this.#active.has(device)
        || (prior && prior.owner!==owner)) throw Error('enrollment conflict')
    const epoch = (prior?.epoch ?? 0)+1
    if (!Number.isSafeInteger(epoch+1)) throw Error('epoch exhausted')
    return Object.freeze({owner,device,instance,nickname,epoch})
  }
  admit(owner:string, device:string, instance:string, nickname:string):Enrollment {
    const row=this.preview(owner,device,instance,nickname)
    this.#rows.set(device,row)
    this.#instances.add(instance)
    this.#active.add(device)
    return row
  }
  #resolve({owner,device,instance,epoch}:Enrollment) {
    const row = this.#rows.get(device)
    if (!row || !this.#active.has(device) || row.owner!==owner
        || row.instance!==instance || row.epoch!==epoch) throw Error('inactive enrollment')
    return row
  }
  revoke(binding:Enrollment) {
    const row = this.#resolve(binding)
    this.#active.delete(row.device)
    this.#rows.set(row.device,Object.freeze({...row,epoch:row.epoch+1}))
  }
  // Capture the authoritative row, never a mutable request or a display name.
  bind(binding:Enrollment) {
    const row = this.#resolve(binding)
    return ()=>this.#rows.get(row.device)===row && this.#active.has(row.device)
  }
}
export function factory(){return new Registry()}

import {DatabaseSync} from 'node:sqlite'
import {createPublicKey, randomUUID, verify} from 'node:crypto'

type Peer=Enrollment & Readonly<{workspaceId:string,key:string}>
type Command=Readonly<{requestId:string,clientSessionId:string,capability:string,operation:string,arguments:string}>
type Envelope=Command & Readonly<{version:1,workspaceId:string,target:string}>
function label(s:string) {
  if(typeof s!=='string'||!s.trim()||s.trim()!==s||s.length>256||/[\x00-\x1f\x7f]/.test(s)) throw Error('invalid identity')
  return s
}
function verifier(key:string) {
  const publicKey=createPublicKey({key:Buffer.from(label(key),'base64'),type:'spki',format:'der'})
  if(publicKey.asymmetricKeyType!=='ed25519'||publicKey.export({type:'spki',format:'der'}).toString('base64')!==key)
    throw Error('invalid device key')
  return publicKey
}

// Synthetic only. One trusted owner and workspace per dedicated database.
// Trusted owner pins the approved key out of band. Proof of possession cannot
// replace that approval. A restored file requires independent W46 validation.
export class DeviceOwner<Result=void> {
  #db:DatabaseSync
  #scope:string
  #owner:string
  #permit:(request:Envelope,target:Peer)=>boolean
  #send:(request:Envelope,target:Peer)=>Result
  #registry=new Registry()
  #active=new Map<string,Peer>()
  #closed=false

  constructor(path:string,workspaceId:string,owner:string,
    permit:(request:Envelope,target:Peer)=>boolean, send:(request:Envelope,target:Peer)=>Result) {
    this.#scope=label(workspaceId)
    this.#owner=label(owner)
    this.#permit=permit
    this.#send=send
    this.#db=new DatabaseSync(path,{allowExtension:false})
    try {
      this.#db.exec(`PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
        BEGIN EXCLUSIVE;
        CREATE TABLE IF NOT EXISTS enrollment(seq INTEGER PRIMARY KEY, event TEXT NOT NULL) STRICT;
        CREATE TABLE IF NOT EXISTS consumed(id TEXT PRIMARY KEY) STRICT;
        COMMIT;`)
      let seq=0
      for(const row of this.#db.prepare('SELECT seq,event FROM enrollment ORDER BY seq').iterate()){
        if(row.seq!==++seq) throw Error('missing enrollment')
        const {admit,peer}=JSON.parse(String(row.event))
        if(typeof admit!=='boolean') throw Error('invalid event')
        this.#apply(admit,Object.freeze(peer))
      }
    } catch(error){this.close();throw error}
  }
  close(){if(!this.#closed){this.#closed=true;this.#db.close()}}
  #open(){if(this.#closed) throw Error('owner closed')}
  #current(binding:Peer) {
    this.#open()
    const p=this.#active.get(binding.device)
    if(!p||p.owner!==binding.owner||p.workspaceId!==binding.workspaceId||
      p.instance!==binding.instance||p.key!==binding.key||p.epoch!==binding.epoch) throw Error('inactive enrollment')
    return p
  }
  #apply(admit:boolean,peer:Peer) {
    if(peer.workspaceId!==this.#scope||peer.owner!==this.#owner) throw Error('scope mismatch')
    if(admit) {
      verifier(peer.key)
      const row=this.#registry.admit(peer.owner,peer.device,peer.instance,peer.nickname)
      if(row.epoch!==peer.epoch) throw Error('epoch mismatch')
      this.#active.set(peer.device,peer)
    } else {
      this.#registry.revoke(this.#current(peer))
      this.#active.delete(peer.device)
    }
  }
  #commit(admit:boolean,peer:Peer){
    this.#db.prepare('INSERT INTO enrollment(event) VALUES (?)').run(JSON.stringify({admit,peer}))
    try{this.#apply(admit,peer)}catch(error){this.close();throw error}
  }
  #proof<T>(peer:Peer,command:Envelope|null,apply:()=>T){
    const bytes=JSON.stringify(['ZeBot.device.v1',randomUUID(),peer,command])
    const key=verifier(peer.key)
    const start=process.hrtime.bigint(),wall=Date.now()
    let spent=false
    return Object.freeze({bytes,finish:(signature:Uint8Array)=>{
      this.#open()
      if(spent) throw Error('proof spent')
      spent=true
      const elapsed=Date.now()-wall
      if(elapsed<0||elapsed>=30000||process.hrtime.bigint()-start>=30000000000n||
        signature.byteLength!==64||!verify(null,Buffer.from(bytes),key,signature)) throw Error('invalid peer proof')
      return apply()
    }})
  }
  pair({device,instance,nickname,key}:Pick<Peer,'device'|'instance'|'nickname'|'key'>){
    this.#open()
    const peer=Object.freeze({...this.#registry.preview(this.#owner,label(device),label(instance),label(nickname)),
      workspaceId:this.#scope,key:label(key)})
    return this.#proof(peer,null,()=>{
      if(this.#registry.preview(peer.owner,peer.device,peer.instance,peer.nickname).epoch!==peer.epoch)
        throw Error('enrollment conflict')
      this.#commit(true,peer)
      return peer
    })
  }
  revoke(binding:Peer){this.#commit(false,this.#current(binding))}
  inventory(){this.#open();return Object.freeze([...this.#active.values()])}
  select(group:readonly Peer[]){return Object.freeze(group.map(p=>this.#current(p)))}
  preflight(group:readonly Peer[]){
    return group.map(p=>{try{this.#current(p);return true}catch{return false}})
  }
  challenge(binding:Peer,input:Command){
    const peer=this.#current(binding)
    const request:Envelope=Object.freeze({version:1,workspaceId:this.#scope,target:peer.device,
      requestId:label(input.requestId),clientSessionId:label(input.clientSessionId),
      capability:label(input.capability),operation:label(input.operation),arguments:input.arguments})
    if(this.#db.prepare('SELECT id FROM consumed WHERE id=?').get(request.requestId)) throw Error('already consumed')
    if(typeof request.arguments!=='string'||request.arguments.length>65536) throw Error('invalid arguments')
    JSON.parse(request.arguments)
    const permit=()=>{
      this.#current(peer)
      if(this.#permit(request,peer)!==true) throw Error('dispatch denied')
      this.#current(peer)
    }
    permit()
    return this.#proof(peer,request,()=>{
      permit()
      // Reserve durably before the synchronous handoff. Ambiguous outcomes
      // stay consumed, including a crash before delivery. Never auto-retry.
      this.#db.prepare('INSERT INTO consumed VALUES (?)').run(request.requestId)
      permit()
      return this.#send(request,peer)
    })
  }
}
