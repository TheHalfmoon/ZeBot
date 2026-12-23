// Owner-only synthetic store. Modified Nod applyOps citation logic, Copyright 2026 n8n GmbH.
// See NOD-LICENSE.txt and NOD-NOTICE.txt. Adapted W05 single writer transaction pattern.
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {foldQuote,unsafe} from './indexer.ts'
import {reconcile} from './erase.ts'

type Actor = {workspace:string, subject:string}
type Settings = {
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
const identifier = (s:string)=>typeof s==='string' && /^[\w-]{1,80}$/.test(s) && !unsafe(s)
const credentialLabel = /\b(?:bearer|basic|password|token|api[-_ ]?key|secret|authorization|cookie|credential)\b/i
function deny():never {throw Error('memory denied')}

export class Memory {
  #db:DatabaseSync
  #settings:Settings
  constructor(settings:Settings) {
    if (settings.profile!=='synthetic' || !settings.file || !settings.ledger ||
        [settings.file,settings.ledger].some(path=>path.startsWith(':')||path.startsWith('file:'))) deny()
    const fresh = !existsSync(settings.file)
    if(fresh !== !existsSync(settings.ledger)) throw Error('memory continuity missing')
    this.#settings=settings
    const db=this.#db=new DatabaseSync(settings.file)
    try {
      db.prepare('ATTACH DATABASE ? AS guard').run(settings.ledger)
      db.function('checksum',{deterministic:true},v=>checksum(String(v)))
      db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA guard.synchronous=FULL; PRAGMA secure_delete=ON')
      if(fresh) db.exec(
        'BEGIN IMMEDIATE; CREATE TABLE facts(id TEXT PRIMARY KEY, rev INTEGER, payload TEXT) STRICT; '+
        'CREATE TABLE guard.head(id TEXT PRIMARY KEY, rev INTEGER, digest TEXT, expires INTEGER) STRICT; '+
        'CREATE TABLE guard.clock(high INTEGER NOT NULL) STRICT; INSERT INTO guard.clock VALUES(0); COMMIT')
      this.#transaction(()=>{})
    } catch(error) {db.close(); throw error}
  }

  close(){if(this.#db.isOpen) this.#db.close()}

  #transaction<T>(work:(now:number)=>T):T {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      const now=reconcile(this.#db,this.#settings.now())
      // A rejected request must not undo observed expiry, even if the clock then rolls back.
      this.#db.exec('SAVEPOINT operation')
      let result:T
      try { result=work(now) }
      catch(error) {
        this.#db.exec('ROLLBACK TO operation; COMMIT')
        throw error
      }
      this.#db.exec('COMMIT')
      return result
    } catch(error) {if(this.#db.isTransaction) this.#db.exec('ROLLBACK'); throw error}
  }
  #member(actor:Actor){
    return identifier(actor.workspace) && identifier(actor.subject) && this.#settings.active(actor)===true
  }
  #current(actor:Actor, id:string):Fact {
    const row=this.#db.prepare('SELECT payload FROM facts WHERE id=?').get(id)
    if(!row || !this.#member(actor)) deny()
    const fact:Fact=JSON.parse(String(row.payload))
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
      const id=previous?.id??randomUUID()
      if(previous && this.#current(actor,id).rev!==previous.rev) deny()
      const rev=(previous?.rev??0)+1
      const fact:Fact={id,rev,workspace,subject,source,page,text,kind,expires,consent:true,
        readers:[...new Set([subject,...readers])],offset:cited.indexOf(text)}
      const payload=JSON.stringify(fact)
      if(previous) this.#db.prepare('UPDATE guard.head SET rev=?,digest=?,expires=? WHERE id=?').run(rev,checksum(payload),expires,id)
      else this.#db.prepare('INSERT INTO guard.head VALUES(?,?,?,?)').run(id,rev,checksum(payload),expires)
      this.#db.prepare('INSERT OR REPLACE INTO facts VALUES(?,?,?)').run(id,rev,payload)
      return id
    })
  }
  erase(actor:Actor,id:string,rev:number) {
    this.#transaction(()=>{
      if(this.#current(actor,id).rev!==rev) deny()
      this.#db.prepare('UPDATE guard.head SET digest=NULL WHERE id=?').run(id)
      this.#db.prepare('DELETE FROM facts WHERE id=?').run(id)
    })
  }
  viewers(actor:Actor,id:string) {
    return this.#transaction(()=>this.#current(actor,id).readers.filter(subject=>
      this.#member({workspace:actor.workspace,subject})))
  }
  export(actor:Actor) {
    return this.#transaction(()=>{
      if(!this.#member(actor)) return []
      return this.#db.prepare(
        "SELECT payload FROM facts WHERE json_extract(payload,'$.workspace')=? "+
        "AND EXISTS (SELECT 1 FROM json_each(payload,'$.readers') WHERE value=?) ORDER BY rowid"
      ).all(actor.workspace,actor.subject).map(row=>{
        const {readers,workspace,subject,...record}:Fact=JSON.parse(String(row.payload))
        return record
      })
    })
  }
  search(actor:Actor,query:string) {
    const key=foldQuote(query).trim()
    return this.export(actor).filter(f=>foldQuote(f.text).includes(key))
      .sort((a,b)=>foldQuote(a.text).indexOf(key)-foldQuote(b.text).indexOf(key))
  }
  summary(actor:Actor){return this.export(actor).map(f=>f.text).join('\n').slice(0,1024)}
  notify(actor:Actor,id:string){return this.export(actor).find(f=>f.id===id)?.text}
}
