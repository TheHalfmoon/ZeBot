// Owner-only synthetic store. Modified Nod applyOps citation logic, Copyright 2026 n8n GmbH.
// See NOD-LICENSE.txt and NOD-NOTICE.txt. Adapted W05 single writer transaction pattern.
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {foldQuote,unsafe} from './indexer.ts'
import {reconcile} from './erase.ts'

import {factCodec} from './seal.ts'
import type {Owner} from '../../apps/owner/index.ts'

type Actor = {workspace:string, subject:string}
type Settings = {
  audienceIndex?:boolean
  recoveryOwner?:Actor
  anchor?:{scope:string,store:import('../fencing/anchor.ts').Anchor}
  codec?:ReturnType<typeof factCodec>
  profile:'synthetic', file:string, ledger:string, now:()=>number,
  active:(actor:Actor)=>boolean,
  source:(actor:Actor,source:string,page:number)=>string|undefined
}
type Version = {id:string, rev:number}
const kinds = ['context','long','preference','project','bot','team','activity','knowledge'] as const
type Note = {
  text:string, source:string, page:number, expires:number,
  consent:true, kind:typeof kinds[number], readers?:string[]
}
type Fact = Note & Version & Actor & {readers:string[],offset:number}
const checksum = (value:string)=>createHash('sha256').update(value).digest('hex')
export const factsSchema='CREATE TABLE facts(id TEXT PRIMARY KEY, rev INTEGER, payload TEXT) STRICT'
const identifier = (s:string)=>typeof s==='string' && /^[\w-]{1,80}$/.test(s) && !unsafe(s)
const credentialLabel = /\b(?:bearer|basic|password|token|api[-_ ]?key|secret|authorization|cookie|credential)\b/i
function deny():never {throw Error('memory denied')}

export class Memory {
  #db:DatabaseSync
  #settings:Settings
  #anchor?:Settings['anchor']
  // Volatile candidate IDs only. Never cache plaintext or authorization.
  #audiences?:{version:string, ids:Map<string,string[]>}
  constructor(settings:Settings) {
    if (settings.profile!=='synthetic' || !settings.file || !settings.ledger ||
        [settings.file,settings.ledger].some(path=>path.startsWith(':')||path.startsWith('file:'))) deny()
    const fresh = !existsSync(settings.file)
    if(fresh !== !existsSync(settings.ledger)) throw Error('memory continuity missing')
    this.#settings=settings
    if(settings.anchor){
      if(!identifier(settings.anchor.scope))deny()
      this.#anchor={scope:'memory:'+settings.anchor.scope,store:settings.anchor.store}
    }
    const db=this.#db=new DatabaseSync(settings.file)
    try {
      db.prepare('ATTACH DATABASE ? AS guard').run(settings.ledger)
      db.function('checksum',{deterministic:true},v=>checksum(String(v)))
      db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA guard.synchronous=FULL; PRAGMA secure_delete=ON')
      if(fresh) db.exec(
        'BEGIN IMMEDIATE; '+factsSchema+'; '+
        'CREATE TABLE guard.head(id TEXT PRIMARY KEY, rev INTEGER, digest TEXT, expires INTEGER) STRICT; '+
        'CREATE TABLE guard.clock(high INTEGER NOT NULL) STRICT; INSERT INTO guard.clock VALUES(0); COMMIT')
      const codec=settings.codec
      if(fresh && codec){
        db.exec('CREATE TABLE guard.seal(probe TEXT NOT NULL) STRICT')
        db.prepare('INSERT INTO guard.seal VALUES(?)').run(codec.seal('check',0,'v1'))
      }
      const sealed=db.prepare("SELECT 1 FROM guard.sqlite_schema WHERE name='seal'").get()
      if(Boolean(sealed)!==Boolean(codec)) throw Error('memory format mismatch')
      if(codec && codec.open('check',0,String(db.prepare('SELECT probe FROM guard.seal').get()?.probe))!=='v1') deny()
      if(fresh&&this.#anchor){
        db.exec('CREATE TABLE guard.installation(id TEXT NOT NULL) STRICT')
        db.prepare('INSERT INTO guard.installation VALUES(?)').run(randomUUID())
        if(this.#anchor.store.replace(this.#anchor.scope,null,this.#head())!==true)deny()
      }
      const installed=db.prepare("SELECT 1 FROM guard.sqlite_schema WHERE name='installation'").get()
      if(!!installed!==!!this.#anchor)deny()
      this.#transaction(()=>{})
    } catch(error) {db.close(); throw error}
  }

  close(){this.#audiences=undefined;if(this.#db.isOpen) this.#db.close();this.#settings.codec?.close()}

  // Bind the logical deletion ledger, including the high water clock, to
  // an independent W46 store. Never advance it using restored facts.
  #head(){
    const sha=createHash('sha256')
    sha.update(JSON.stringify(['ZeBot.memory.v1',this.#anchor?.scope,
      this.#db.prepare('SELECT id FROM guard.installation').all(),
      this.#db.prepare('SELECT high FROM guard.clock').all()]))
    for(const row of this.#db.prepare('SELECT id,rev,digest,expires FROM guard.head ORDER BY id').iterate())
      sha.update(JSON.stringify(row))
    return sha.digest('hex')
  }
  #transaction<T>(work:(now:number,version?:string)=>T,indexedRead=false):T {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      // SQLite data_version detects other connections. Invalidate on every
      // local mutation as those commits do not change our own data_version.
      const version=indexedRead?JSON.stringify([
        this.#db.prepare('PRAGMA main.data_version').get(),
        this.#db.prepare('PRAGMA guard.data_version').get()
      ]):undefined
      if(this.#audiences?.version!==version)this.#audiences=undefined
      const anchor=this.#anchor
      if(anchor&&this.#db.prepare("SELECT 1 FROM guard.sqlite_schema WHERE name='unconfirmed'").get())deny()
      const prior=anchor?this.#head():''
      if(anchor&&anchor.store.current(anchor.scope)!==prior)deny()
      const commit=()=>{
        if(anchor){
          const next=this.#head()
          try{
            if(next===prior?anchor.store.current(anchor.scope)!==prior:
              anchor.store.replace(anchor.scope,prior,next)!==true)deny()
          }catch{
            // Never roll back an observed expiry into a readable store.
            // Leave this local image fenced for independent reconciliation.
            this.#db.exec('ROLLBACK; CREATE TABLE guard.unconfirmed(id INTEGER) STRICT')
            deny()
          }
        }
        this.#db.exec('COMMIT')
      }
      const {now,expired}=reconcile(this.#db,this.#settings.now(),!!this.#audiences)
      if(expired)this.#audiences=undefined
      // A rejected request must not undo observed expiry, even if the clock then rolls back.
      this.#db.exec('SAVEPOINT operation')
      let result:T
      try { result=work(now,version) }
      catch(error) {
        this.#db.exec('ROLLBACK TO operation')
        commit()
        throw error
      }
      commit()
      return result
    } catch(error) {this.#audiences=undefined;if(this.#db.isTransaction) this.#db.exec('ROLLBACK'); throw error}
  }
  #member(actor:Actor){
    return identifier(actor.workspace) && identifier(actor.subject) && this.#settings.active(actor)===true
  }
  #decode(row:Record<string,unknown>):Fact{
    const value=String(row.payload)
    return JSON.parse(this.#settings.codec?.open(String(row.id),Number(row.rev),value)??value)
  }
  #current(actor:Actor, id:string):Fact {
    const row=this.#db.prepare('SELECT id,rev,payload FROM facts WHERE id=?').get(id)
    if(!row || !this.#member(actor)) deny()
    const fact=this.#decode(row)
    if(fact.workspace!==actor.workspace || fact.subject!==actor.subject) deny()
    return fact
  }
  save(actor:Actor,note:Note,previous?:Version) {
    return this.#transaction(now=>{
      const {workspace,subject}=actor
      const {source,page,text,kind,expires}=note
      if (!this.#member(actor) || note.consent!==true || !kinds.includes(kind) ||
          !identifier(source) || !Number.isSafeInteger(page) || page<1 ||
          typeof text!=='string' || !text.trim() || text.length>4096 ||
          !Number.isSafeInteger(expires) || expires<=now || unsafe(text) ||
          credentialLabel.test(text)) deny()
      const readers=note.readers??[]
      if(!Array.isArray(readers) || readers.length>64 ||
        !readers.every(subject=>this.#member({workspace,subject}))) deny()
      // Nod N03 with trusted page resolution. Only a verbatim, explicitly selected span may persist.
      const cited=this.#settings.source(actor,source,page)
      if (!cited || credentialLabel.test(cited) || unsafe(cited) ||
          !foldQuote(cited).includes(foldQuote(text)) || !cited.includes(text)) deny()
      if(!this.#member(actor)) deny()
      const id=previous?.id??randomUUID()
      if(previous && this.#current(actor,id).rev!==previous.rev) deny()
      const rev=(previous?.rev??0)+1
      const fact:Fact={id,rev,workspace,subject,source,page,text,kind,expires,consent:true,
        readers:[...new Set([subject,...readers])],offset:cited.indexOf(text)}
      const value=JSON.stringify(fact)
      const payload=this.#settings.codec?.seal(id,rev,value)??value
      if(previous) this.#db.prepare('UPDATE guard.head SET rev=?,digest=?,expires=? WHERE id=?').run(rev,checksum(payload),expires,id)
      else this.#db.prepare('INSERT INTO guard.head VALUES(?,?,?,?)').run(id,rev,checksum(payload),expires)
      this.#db.prepare('INSERT OR REPLACE INTO facts VALUES(?,?,?)').run(id,rev,payload)
      return id
    })
  }
  erase(actor:Actor,id:string,rev:number) {
    this.#erase(actor,[{id,rev}],false)
  }
  // Use the same W12 tombstone and operation savepoint for every revision.
  // A stale record or revoked member must roll back the entire selection.
  eraseMany(actor:Actor,versions:readonly Version[]) {
    this.#erase(actor,versions,true)
  }
  #erase(actor:Actor,versions:readonly Version[],bulk:boolean) {
    this.#transaction(()=>{
      if(!Array.isArray(versions)||!versions.length)deny()
      if(bulk&&this.#settings.recoveryOwner&&this.#incomplete())deny()
      const forget=this.#db.prepare('UPDATE guard.head SET digest=NULL WHERE id=?')
      const remove=this.#db.prepare('DELETE FROM facts WHERE id=?')
      for(const {id,rev} of versions){
        if(this.#current(actor,id).rev!==rev) deny()
        forget.run(id)
        remove.run(id)
      }
    })
  }
  viewers(actor:Actor,id:string) {
    return this.#transaction(()=>this.#current(actor,id).readers.filter(subject=>
      this.#member({workspace:actor.workspace,subject})))
  }
  // reconcile removes stale payloads but keeps a live head for a missing
  // correction. Only a single-owner store may project this health signal.
  #incomplete(){
    return !!this.#db.prepare(`SELECT 1 FROM guard.head h WHERE h.digest IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM facts f WHERE f.id=h.id AND f.rev=h.rev) LIMIT 1`).get()
  }
  #records(actor:Actor,version?:string){
    const result:Omit<Fact,'readers'|'workspace'|'subject'>[]=[]
    const scope=(workspace:string,reader:string)=>JSON.stringify([workspace,reader])
    const collect=({readers,workspace,subject,...record}:Fact)=>{
      if(workspace===actor.workspace&&readers.includes(actor.subject))result.push(record)
    }
    if(version&&this.#audiences){
      const find=this.#db.prepare(`SELECT f.id,f.rev,f.payload FROM facts f
        JOIN guard.head h ON h.id=f.id AND h.rev=f.rev
        WHERE f.id=? AND h.digest=checksum(f.payload)`)
      for(const id of this.#audiences.ids.get(scope(actor.workspace,actor.subject))??[]){
        const row=find.get(id)
        if(row)collect(this.#decode(row))
      }
    }else{
      const ids=new Map<string,string[]>()
      for(const row of this.#db.prepare('SELECT id,rev,payload FROM facts ORDER BY rowid').iterate()){
        const fact=this.#decode(row)
        if(version)for(const reader of fact.readers){
          const key=scope(fact.workspace,reader)
          const list=ids.get(key)??[]
          list.push(fact.id)
          ids.set(key,list)
        }
        collect(fact)
      }
      if(version)this.#audiences={version,ids}
    }
    return result
  }
  ownerView(actor:Actor){
    return this.#transaction(()=>{
      const owner=this.#settings.recoveryOwner
      if(!owner||owner.workspace!==actor.workspace||owner.subject!==actor.subject||!this.#member(actor))deny()
      return {records:this.#records(actor),incomplete:this.#incomplete()}
    })
  }
  #recoveryOwner(actor:Actor){
    const owner=this.#settings.recoveryOwner
    if(!owner||!this.#anchor||!this.#settings.codec||owner.workspace!==actor.workspace||
       owner.subject!==actor.subject||!this.#member(actor))deny()
    return owner
  }
  #recoveryRow(row:unknown){
    if(!row||typeof row!=='object'||Array.isArray(row)||Reflect.ownKeys(row).length!==3||
       !['id','rev','payload'].every(k=>Object.hasOwn(row,k)))deny()
    const {id,rev,payload}=row as Record<string,unknown>
    if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)||
       typeof rev!=='number'||!Number.isSafeInteger(rev)||rev<1||typeof payload!=='string'||!payload||
       payload.length>65536||Buffer.byteLength(payload)>65536)deny()
    return {id,rev,payload}
  }
  #verifyRecoveryRow(row:Version & {payload:string},owner:Actor,expires:unknown){
    const fact=this.#decode(row)
    if(fact.workspace!==owner.workspace||fact.subject!==owner.subject||fact.id!==row.id||
       fact.rev!==row.rev||fact.expires!==expires||fact.consent!==true)deny()
  }
  recoveryRows(actor:Actor){
    return this.#transaction(now=>{
      const owner=this.#recoveryOwner(actor)
      if(this.#incomplete())deny()
      const rows:(Version & {payload:string})[]=[]
      let bytes=0
      for(const {expires,...data} of this.#db.prepare(`SELECT f.id,f.rev,f.payload,h.expires
        FROM facts f JOIN guard.head h ON h.id=f.id ORDER BY f.rowid LIMIT 1025`).iterate()){
        const row=this.#recoveryRow(data)
        bytes+=Buffer.byteLength(row.payload)
        if(rows.length>=1024||bytes>8388608||typeof expires!=='number'||expires<=now)deny()
        this.#verifyRecoveryRow(row,owner,expires)
        rows.push(row)
      }
      if(!this.#member(owner))deny()
      return rows
    })
  }
  // Reuse reconcile's exact ledger predicate and the existing sealed reader.
  // A backup supplies candidate payloads only. Its state is never authoritative.
  repair(actor:Actor,rows:unknown):number {
    return this.#transaction(now=>{
      const owner=this.#recoveryOwner(actor)
      if(!Array.isArray(rows)||rows.length>1024)deny()
      const eligible=this.#db.prepare(`SELECT expires FROM guard.head
        WHERE id=? AND rev=? AND digest=? AND expires>?
        AND NOT EXISTS (SELECT 1 FROM facts WHERE id=guard.head.id)`)
      const insert=this.#db.prepare('INSERT INTO facts(id,rev,payload) VALUES(?,?,?)')
      let bytes=0,restored=0
      for(let i=0;i<rows.length;i++){
        const row=this.#recoveryRow(rows[i])
        const {id,rev,payload}=row
        bytes+=Buffer.byteLength(payload)
        if(bytes>8388608)deny()
        const head=eligible.get(id,rev,checksum(payload),now)
        if(!head)continue
        this.#verifyRecoveryRow(row,owner,head.expires)
        insert.run(id,rev,payload)
        restored++
      }
      if(!this.#member(owner))deny()
      return restored
    })
  }
  export(actor:Actor) {
    return this.#transaction((_,version)=>{
      if(!this.#member(actor)) return []
      return this.#records(actor,version)
    },this.#settings.audienceIndex!==false)
  }
  search(actor:Actor,query:string) {
    const key=foldQuote(query).trim()
    return this.export(actor).filter(f=>foldQuote(f.text).includes(key))
      .sort((a,b)=>foldQuote(a.text).indexOf(key)-foldQuote(b.text).indexOf(key))
  }
  summary(actor:Actor){return this.export(actor).map(f=>f.text).join('\n').slice(0,1024)}
  notify(actor:Actor,id:string){return this.export(actor).find(f=>f.id===id)?.text}
}

// Owner-only. The caller resolves the authenticated member and holds the data key.
export function openOwnerMemory(owner:Owner,config:Pick<Settings,'file'|'ledger'|'now'|'source'|'anchor'|'recoveryOwner'> & {
  key:Buffer,workspace:string,grantFor:(member:Actor)=>string
}){
  const {workspace,file,ledger,now,source,grantFor}=config
  if(!identifier(workspace)||!owner.continuity().dispatchAllowed) deny()
  const codec=factCodec(config.key,workspace)
  try{
    return new Memory({profile:'synthetic',file,ledger,now,source,codec,anchor:config.anchor,recoveryOwner:config.recoveryOwner,
      active:member=>member.workspace===workspace &&
        owner.memoryAllowed(workspace,member.subject,grantFor({...member}))})
  } catch(error){codec.close();throw error}
}
