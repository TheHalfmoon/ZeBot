// Trusted private synthetic boundary. See README.md for donor pins and scope.
import {hash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'
import type {Owner} from '../owner/index.ts'

export type Proposal={id:string,agent:string,account:string,effect:string,destination:string,expires:number,inputs:string}
type State='pending'|'paused'|'approved'|'denied'|'consumed'|'held'|'cancelled'|'expired'
type Action='approve'|'deny'|'pause'|'resume'|'cancel'
export type Ticket=Readonly<Proposal & {revision:number,digest:string,state:State}>
type Options={file:string,workspace:string,owner:Owner,now:()=>number,
  authorize:(connection:unknown)=>{principal:string,private:boolean}|undefined}
function deny():never{throw Error('Decision unavailable')}
function id(value:string){return typeof value==='string' && /^[A-Za-z0-9_-]{1,96}$/.test(value)}
function normalize({id:key,agent,account,effect,destination,expires,inputs}:Proposal):Proposal{
  if(!id(key)||![agent,account,effect,destination].every(v=>typeof v==='string'&&v.trim()&&v.length<=1024&&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v))||
    !Number.isSafeInteger(expires)||typeof inputs!=='string'||!/^[0-9a-f]{64}$/.test(inputs))deny()
  return {id:key,agent,account,effect,destination,expires,inputs}
}
const digest=(v:unknown)=>hash('sha256',JSON.stringify(v))
const live=(state:State)=>['pending','paused','approved'].includes(state)
const change:Record<Action,State>={approve:'approved',deny:'denied',resume:'pending',pause:'paused',cancel:'cancelled'}

export class DecisionInbox {
  #db:DatabaseSync
  #config:Options
  constructor(options:Options){
    if(!id(options.workspace)||!options.file||options.file.startsWith(':'))deny()
    this.#config={...options}
    this.#db=new DatabaseSync(options.file,{allowExtension:false})
    this.#db.exec(`PRAGMA busy_timeout=250;PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS decisions(
        scope TEXT,principal TEXT,id TEXT,revision INTEGER,payload TEXT,at INTEGER,
        PRIMARY KEY(scope,principal,id,revision)) STRICT;
      CREATE TABLE IF NOT EXISTS watermark(id INTEGER PRIMARY KEY,high INTEGER) STRICT;
      INSERT OR IGNORE INTO watermark VALUES(1,0)`)
  }
  close(){if(this.#db.isOpen)this.#db.close()}
  #append(principal:string,proposal:Proposal,revision:number,state:State,now:number):Ticket{
    const {workspace}=this.#config
    const data=normalize(proposal)
    const ticket=Object.freeze({...data,revision,state,digest:digest([workspace,principal,data,revision,state])})
    this.#db.prepare('INSERT INTO decisions VALUES(?,?,?,?,?,?)')
      .run(workspace,principal,data.id,revision,JSON.stringify(ticket),now)
    return ticket
  }
  #advance(){
    const time=this.#config.now()
    if(!Number.isSafeInteger(time)||time<0)deny()
    const now=Number(this.#db.prepare('UPDATE watermark SET high=max(high,?) WHERE id=1 RETURNING high').get(time)?.high)
    if(!Number.isSafeInteger(now))deny()
    return now
  }
  #atomic<T>(work:(now:number)=>T,authorize?:()=>void){
    const db=this.#db
    db.exec('BEGIN IMMEDIATE')
    try{
      authorize?.()
      const now=this.#advance()
      for(const row of this.#heads()){
        if(live(row.ticket.state)&&row.ticket.expires<=now)
          this.#append(row.principal,row.ticket,row.ticket.revision+1,'expired',now)
      }
      db.exec('SAVEPOINT action')
      let result:T
      try{result=work(now)}
      catch(error){db.exec('ROLLBACK TO action; COMMIT');throw error}
      db.exec('COMMIT')
      return result
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  #decode(row:Record<string,unknown>){
    const {workspace}=this.#config
    const ticket=JSON.parse(String(row.payload)) as Ticket
    const expected=digest([workspace,row.principal,normalize(ticket),row.revision,ticket.state])
    if(ticket.id!==row.id||ticket.revision!==row.revision||ticket.digest!==expected)deny()
    return Object.freeze(ticket)
  }
  #heads(){
    return this.#db.prepare(`SELECT principal,id,revision,payload FROM decisions d WHERE scope=? AND NOT EXISTS (
      SELECT 1 FROM decisions n WHERE n.scope=d.scope AND n.principal=d.principal AND n.id=d.id
      AND n.revision>d.revision) ORDER BY d.rowid`).all(this.#config.workspace).map(row=>({
        principal:String(row.principal),ticket:this.#decode(row)
      }))
  }
  invalidate(){
    this.#atomic(now=>{
      for(const {ticket,principal} of this.#heads())if(live(ticket.state))
        this.#append(principal,ticket,ticket.revision+1,'cancelled',now)
    })
  }
  view(connection:unknown){
    const {workspace,owner,authorize}=this.#config
    const actor=()=>{
      const a=authorize(connection)
      if(!a||a.private!==true||!id(a.principal)||!owner.privateViewAllowed(workspace,a.principal))deny()
      return a.principal
    }
    const principal=actor()
    const run=<T>(task:(now:number)=>T)=>this.#atomic(task,()=>{
      if(actor()!==principal)deny()
    })
    const current=(key:string)=>this.#heads().find(row=>row.principal===principal&&row.ticket.id===key)?.ticket
    const match=(ticket:Ticket)=>{
      const latest=current(ticket.id)
      if(!latest||!isDeepStrictEqual(latest,ticket))deny()
      return latest
    }
    const transition=(t:Ticket,state:State,now:number)=>this.#append(principal,t,t.revision+1,state,now)
    return Object.freeze({
      belongsTo:(authority:Owner,scope:string,subject:string)=>run(()=>owner===authority&&scope===workspace&&principal===subject),
      list:(agent?:string)=>run(()=>this.#heads().filter(row=>row.principal===principal&&live(row.ticket.state)&&
        (agent===undefined||row.ticket.agent===agent)).map(row=>row.ticket)),
      history:(key:string)=>run(()=>this.#db.prepare(
        'SELECT principal,id,revision,payload FROM decisions WHERE scope=? AND principal=? AND id=? ORDER BY revision')
        .all(workspace,principal,key).map(row=>this.#decode(row))),
      propose:(input:Proposal)=>run(now=>{
        const proposal=normalize(input),prior=current(proposal.id)
        if(prior){
          if(!isDeepStrictEqual(normalize(prior),proposal))deny()
          return prior
        }
        if(proposal.expires<=now)deny()
        return this.#append(principal,proposal,1,'pending',now)
      }),
      decide:(ticket:Ticket,action:Action)=>run(now=>{
        const t=match(ticket)
        if(!Object.hasOwn(change,action)||!live(t.state))deny()
        if(action==='resume'?t.state!=='paused':action==='pause'?t.state==='paused':
          action!=='cancel'&&t.state!=='pending')deny()
        return transition(t,change[action],now)
      }),
      correct:(ticket:Ticket,replacement:Proposal)=>run(now=>{
        const t=match(ticket),next=normalize(replacement)
        if(next.id!==t.id||next.expires<=now||(!live(t.state)&&t.state!=='consumed'))deny()
        return this.#append(principal,next,t.revision+1,t.state==='consumed'?'held':t.state==='paused'?'paused':'pending',now)
      }),
      consume:(ticket:Ticket)=>{
        const result=run(()=>{
          const t=match(ticket)
          if(t.state!=='approved')deny()
          // C15 receipt first. An interrupted handback cannot mint a second permit.
          const key='decision-'+digest([workspace,principal,t.id])
          const result=owner.submit({principal,originalId:key,commandId:key,channel:'private-inbox',
            content:t.digest,run:key,decisionId:t.id})
          if(!result.ok||result.duplicate)deny()
          const now=this.#advance()
          return transition(t,t.expires<=now?'expired':'consumed',now)
        })
        if(result.state!=='consumed')deny()
        return result
      }
    })
  }
}
