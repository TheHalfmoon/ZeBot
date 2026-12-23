// W07 owner only. C01 teaching reducer and C44 pinned review. See README.md.
import {hash} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {teachDraft} from './draft.ts'

type Event=Parameters<typeof teachDraft>[0][number]
type Binding={target:string,slot:number,revision:number,role:'textbox'|'combobox'|'button'|'file'|'submit'}
type Condition={kind:'manual'}|{kind:'present',target:string}
type Graph=ReturnType<typeof teachDraft> & {
  version:1,bindings:Binding[],condition:Condition,reviewSubmission:boolean
}
const roles={fill:'textbox',select:'combobox',click:'button',upload:'file',submit:'submit'}
function denied():never{throw Error('Fresh teaching review required')}
const handle=(id:string)=>typeof id==='string' && /^control-[1-9][0-9]{0,4}$/.test(id)
const tag=(text:string)=>hash('sha256',text)
function view(text:string){
  return {skillVersionId:tag(text),text,graph:JSON.parse(text) as Graph}
}

export class Teaching {
  #db:DatabaseSync
  #workspace:string
  #consent:()=>boolean
  #catalog:()=>readonly Binding[]
  #pending:string|undefined
  #reviewGeneration=0
  constructor(db:DatabaseSync,workspace:string,consent:()=>boolean,catalog:()=>readonly Binding[]){
    if(!/^[\w-]{1,80}$/.test(workspace)) denied()
    this.#db=db
    this.#workspace=workspace
    this.#consent=consent
    this.#catalog=catalog
    db.exec(`CREATE TABLE IF NOT EXISTS recipes(
      workspace TEXT,version TEXT,body TEXT NOT NULL,PRIMARY KEY(workspace,version)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS recipe_active(workspace TEXT PRIMARY KEY,version TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS recipe_reviews(
      workspace TEXT,version TEXT,generation INTEGER NOT NULL,blocked INTEGER NOT NULL,
      PRIMARY KEY(workspace,version)
    ) STRICT`)
  }
  #allow(){
    if(this.#consent()!==true){this.#pending=undefined;denied()}
  }
  #resolve(){
    this.#allow()
    const catalog=this.#catalog()
    return (target:string)=>{
      const matches=catalog.filter(item=>item.target===target)
      if(!handle(target)||matches.length!==1)denied()
      const {slot,revision,role}=matches[0]!
      if(!Number.isSafeInteger(slot)||slot<0||!Number.isSafeInteger(revision)||revision<1||
        !Object.values(roles).includes(role))denied()
      return {target,slot,revision,role}
    }
  }
  #verify(graph:Graph){
    const resolve=this.#resolve()
    for(const item of graph.bindings){
      if(JSON.stringify(resolve(item.target))!==JSON.stringify(item)) denied()
    }
    this.#allow()
  }
  #review(version:string){
    const row=this.#db.prepare('SELECT generation,blocked FROM recipe_reviews WHERE workspace=? AND version=?')
      .get(this.#workspace,version)
    return {generation:Number(row?.generation??0),blocked:row?.blocked===1}
  }
  #recheck(text:string){
    const result=view(text)
    try{this.#verify(result.graph)}
    catch(error){
      this.#pending=undefined
      const db=this.#db,version=result.skillVersionId
      db.exec('BEGIN IMMEDIATE')
      try{
        // Invalidate even pending reviews held by another teaching session.
        db.prepare(`INSERT INTO recipe_reviews VALUES (?,?,1,1)
          ON CONFLICT(workspace,version) DO UPDATE SET generation=generation+1,blocked=1`)
          .run(this.#workspace,version)
        db.prepare('DELETE FROM recipe_active WHERE workspace=? AND version=?').run(this.#workspace,version)
        db.exec('COMMIT')
      }catch(failure){if(db.isTransaction)db.exec('ROLLBACK');throw failure}
      throw error
    }
    return result
  }
  capture(events:readonly Event[],trigger:Condition={kind:'manual'}){
    this.#pending=undefined
    const resolve=this.#resolve()
    const condition:Condition=trigger.kind==='present'?{kind:'present',target:trigger.target}:
      trigger.kind==='manual'?{kind:'manual'}:denied()
    const bindings=new Map<string,Binding>()
    if(condition.kind==='present') bindings.set(condition.target,resolve(condition.target))
    const safe:Event[]=[]
    if(!events.length||events.length>200)denied()
    let reviewSubmission=false
    for(const {at,kind,target} of events){
      this.#allow()
      const item=resolve(target)
      if(typeof kind!=='string'||!Object.hasOwn(roles,kind)||item.role!==roles[kind])denied()
      bindings.set(target,item)
      if(kind==='submit'){reviewSubmission=true;break}
      safe.push({at,kind,target})
    }
    const graph:Graph={version:1,condition,...teachDraft(safe),bindings:[...bindings.values()],reviewSubmission}
    this.#verify(graph)
    const text=JSON.stringify(graph)
    this.#reviewGeneration=this.#review(tag(text)).generation
    this.#pending=text
    return view(text)
  }
  canvas(text:string){
    const pending=this.#pending
    if(!pending)denied()
    const {graph,skillVersionId}=this.#recheck(pending)
    if(this.#review(skillVersionId).generation!==this.#reviewGeneration){this.#pending=undefined;denied()}
    if(text!==pending)denied()
    return graph
  }
  #activate(version:string){
    const result=this.#db.prepare(`INSERT OR REPLACE INTO recipe_active
      SELECT ?,? WHERE NOT EXISTS (
        SELECT 1 FROM recipe_reviews WHERE workspace=? AND version=? AND blocked=1
      )`).run(this.#workspace,version,this.#workspace,version)
    if(result.changes!==1)denied()
  }
  approve(skillVersionId:string){
    const text=this.#pending
    this.#pending=undefined
    if(!text||tag(text)!==skillVersionId)denied()
    this.#recheck(text)
    const db=this.#db
    db.exec('BEGIN IMMEDIATE')
    try{
      if(this.#review(skillVersionId).generation!==this.#reviewGeneration)denied()
      db.prepare('UPDATE recipe_reviews SET blocked=0 WHERE workspace=? AND version=?')
        .run(this.#workspace,skillVersionId)
      db.prepare('INSERT OR IGNORE INTO recipes VALUES (?,?,?)').run(this.#workspace,skillVersionId,text)
      this.#activate(skillVersionId)
      db.exec('COMMIT')
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  disable(){
    this.#pending=undefined
    this.#db.prepare('DELETE FROM recipe_active WHERE workspace=?').run(this.#workspace)
  }
  #read(version:string){
    this.#allow()
    if(this.#review(version).blocked)denied()
    const row=this.#db.prepare('SELECT body FROM recipes WHERE workspace=? AND version=?').get(this.#workspace,version)
    if(!row||typeof row.body!=='string'||tag(row.body)!==version)denied()
    return this.#recheck(row.body)
  }
  restore(skillVersionId:string){
    this.#read(skillVersionId)
    this.#activate(skillVersionId)
  }
  status(){
    this.#allow()
    return {state:'review-only',skillVersionId:this.#db.prepare(
      'SELECT version FROM recipe_active WHERE workspace=?').get(this.#workspace)?.version??null}
  }
  inspect(skillVersionId:string){
    if(typeof skillVersionId!=='string'||this.status().skillVersionId!==skillVersionId)denied()
    try{return this.#read(skillVersionId)}
    catch(error){this.disable();throw error}
  }
}
