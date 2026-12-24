// AUTH-1 private synthetic owner. W26 immutable artifacts, W11 graph and
// budget checks, W31 local route pinning. See README.md for source notices.
import {hash,randomUUID} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {openArtifacts,type Draft} from '../../apps/artifacts/index.ts'
import {teamRoles,type Role} from '../teams/roles.ts'
import {ModelRouteBudgetTracker} from '../teams/reserve.ts'
import type {providerRoutes} from '../providers/routes.ts'
import {sensitiveText} from '../memory/indexer.ts'

type Profile={id:string,role:Role,delegates:readonly string[]}
type Member='owner'|'operator'|'viewer'
type Options={db:DatabaseSync,workspace:string,account:string,room:string,owner:string,
  member:(subject:string)=>Member|undefined,now:()=>number,generation:()=>number}
const digest=(s:string)=>hash('sha256',s)
const valid=(s:string)=>typeof s==='string'&&/^[A-Za-z][\w-]{0,63}$/.test(s)
const serial=(n:number)=>Number.isSafeInteger(n)&&n>=0
function check(ok:unknown):asserts ok{if(!ok)throw Error('Sharing unavailable')}

// C02 closed, rooted graph. Never spread a profile into the portable copy.
function portable(input:readonly Profile[]){
  check(Array.isArray(input)&&input.length>0&&input.length<=17)
  const ids=input.map(p=>p.id)
  check(ids.every(valid)&&new Set(ids).size===ids.length)
  const roles=input.map(({role,delegates},i)=>{
    check(teamRoles.includes(role)&&Array.isArray(delegates)&&delegates.length<input.length&&
      new Set(delegates).size===delegates.length&&delegates.every(id=>ids.includes(id)))
    return {id:'role'+i,role,delegates:delegates.map(id=>'role'+ids.indexOf(id)),
      prompt:'',preferredCapabilities:[],skillRefs:[],requestedScopes:[],memoryMode:'off',
      limits:{tokens:0,cost:0},active:false}
  })
  const roots=roles.filter(p=>p.role==='main')
  check(roots.length===1)
  const seen=new Set<string>()
  function visit(id:string,path:string[]){
    check(path.length<3&&!path.includes(id))
    seen.add(id)
    for(const child of roles.find(p=>p.id===id)!.delegates)visit(child,[...path,id])
  }
  visit(roots[0]!.id,[])
  check(seen.size===roles.length)
  return {format:'ZeBot.roles.v1',active:false,roles}
}
function clean(value:string){
  check(typeof value==='string'&&value.trim()&&value.length<=256&&!sensitiveText(value)&&
    !/[\p{C}<>@/:\\]/u.test(value))
  return value
}

export function openShares({db,workspace,account,room,owner,member,now,generation}:Options){
  check([workspace,account,room,owner].every(valid)&&!db.isTransaction)
  const scope=digest(JSON.stringify([workspace,account,room,owner]))
  db.exec('CREATE TABLE IF NOT EXISTS room_state(scope TEXT PRIMARY KEY,highest INTEGER,epoch INTEGER) STRICT;'+
    'CREATE TABLE IF NOT EXISTS room_members(scope TEXT,subject TEXT,epoch INTEGER,PRIMARY KEY(scope,subject)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS room_links(scope TEXT,token TEXT PRIMARY KEY,subject TEXT,role TEXT,expires INTEGER,epoch INTEGER,room_epoch INTEGER) STRICT')
  db.exec('BEGIN IMMEDIATE')
  try{
    if(!db.prepare("SELECT 1 FROM pragma_table_info('room_state') WHERE name='pending'").get())
      db.exec('ALTER TABLE room_state ADD COLUMN pending TEXT')
    db.prepare('INSERT OR IGNORE INTO room_state(scope,highest,epoch) VALUES(?,0,0)').run(scope)
    db.exec('COMMIT')
  }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  let observed=0
  let claim:string|undefined
  function time(){
    const current=now()
    check(claim&&serial(current)&&current>=observed)
    observed=current
    check(db.prepare('SELECT 1 FROM room_state WHERE scope=? AND pending=? AND highest<=?')
      .get(scope,claim,current))
    return current
  }
  // Commit the claim before even the first clock sample. A killed owner
  // leaves a durable fence, including between W26 rollback and this finally.
  function guarded<A extends unknown[],T>(operation:(...args:A)=>T){
    return (...args:A)=>{
      check(!db.isTransaction&&!claim)
      const token=randomUUID()
      check(db.prepare('UPDATE room_state SET pending=? WHERE scope=? AND pending IS NULL')
        .run(token,scope).changes===1)
      claim=token
      try{return operation(...args)}
      finally{
        claim=undefined
        check(!db.isTransaction&&db.prepare('UPDATE room_state SET highest=max(highest,?),pending=NULL WHERE scope=? AND pending=?')
          .run(observed,scope,token).changes===1)
      }
    }
  }
  function ownerOnly(){check(member(owner)==='owner')}
  function stamp(subject:string){
    const state=db.prepare('SELECT epoch FROM room_state WHERE scope=?').get(scope)!
    const row=db.prepare('SELECT epoch FROM room_members WHERE scope=? AND subject=?').get(scope,subject)
    return {epoch:Number(row?.epoch??0),roomEpoch:Number(state.epoch)}
  }
  function audience(subject:string,expires:number){
    ownerOnly()
    check(valid(subject)&&subject!==owner&&serial(expires))
    const role=member(subject)
    check((role==='operator'||role==='viewer')&&time()<expires)
    return {subject,role,expires,...stamp(subject)}
  }
  type Audience=ReturnType<typeof audience>
  function live(a:Audience){
    const current=audience(a.subject,a.expires)
    check(current.role===a.role&&current.epoch===a.epoch&&current.roomEpoch===a.roomEpoch)
  }
  function store(a?:Audience,expected?:number){
    return openArtifacts({db,workspace:scope,account,owner,generation,
      authorize:(subject,action)=>{
        ownerOnly()
        if(a)live(a)
        if(expected!==undefined)check(generation()===expected)
        return action==='edit'?subject===owner:a?.subject===subject
      }})
  }
  const privateStore=store()
  type Ticket=Readonly<Audience&{room:string,id:string,revision:number,digest:string,generation:number}>
  let pending:Ticket|undefined
  function lookup(url:string,subject:string){
    check(typeof url==='string'&&url.length<128&&valid(subject))
    const before=generation()
    const row=db.prepare('SELECT * FROM room_links WHERE scope=? AND token=? AND subject=?').get(scope,digest(url),subject)
    check(row)
    const a=audience(subject,Number(row.expires))
    check(a.epoch===row.epoch&&a.roomEpoch===row.room_epoch&&a.role===row.role)
    const artifact=store(a,before).reopen(url,subject)
    live(a)
    check(generation()===before)
    return {artifact,a,before}
  }
  return Object.freeze({
    save:privateStore.save,read:privateStore.read,history:privateStore.history,resolve:privateStore.resolve,
    compare(id:string,base:number,current:number,proposal:number){
      const history=privateStore.history(id)
      check(history.find(h=>!h.conflict)?.revision===current&&
        history.some(h=>h.revision===proposal&&h.conflict&&h.base===base))
      return {base:privateStore.read(id,base),current:privateStore.read(id,current),proposed:privateStore.read(id,proposal)}
    },
    exportTeam(profiles:readonly Profile[]){
      ownerOnly()
      const body=portable(profiles)
      const text=JSON.stringify({...body,digest:digest(JSON.stringify(body))})
      ownerOnly()
      return text
    },
    importTeam(text:string){
      ownerOnly()
      check(typeof text==='string'&&Buffer.byteLength(text)<=32768)
      const body=portable(JSON.parse(text).roles)
      check(JSON.stringify({...body,digest:digest(JSON.stringify(body))})===text)
      ownerOnly()
      return body
    },
    // Selected text only. Imported instructions stay visible, inert and
    // separate from role configuration, schedules and actor permissions.
    archive(input:{facts:string[],question:string,instruction?:string,untrusted?:string|null,missing?:number}){
      ownerOnly()
      check(Array.isArray(input.facts)&&input.facts.length<=16&&serial(input.missing??0))
      const instruction=input.instruction??input.untrusted
      const draft={active:false,grants:[],facts:Array.from(input.facts,clean),question:clean(input.question),
        untrusted:instruction==null?null:clean(instruction),missing:input.missing??0}
      ownerOnly()
      return draft
    },
    // R01 audience preview requires one named room member and version.
    preview:guarded((id:string,revision:number,subject:string,expires:number)=>{
      pending=undefined
      const before=generation()
      const a=audience(subject,expires)
      const artifact=privateStore.read(id,revision)
      check(privateStore.history(id).some(h=>h.revision===revision&&!h.conflict))
      live(a)
      check(generation()===before)
      return pending=Object.freeze({...a,room,id,revision,digest:artifact.digest,generation:before})
    }),
    confirm:guarded((input:unknown)=>{
      const ticket=pending
      pending=undefined
      check(ticket&&input===ticket)
      live(ticket)
      check(generation()===ticket.generation&&privateStore.read(ticket.id,ticket.revision).digest===ticket.digest)
      const url=store(ticket,ticket.generation).share(ticket.id,ticket.revision,ticket.subject)
      try{
        live(ticket)
        check(generation()===ticket.generation)
        check(claim&&db.prepare('INSERT INTO room_links SELECT ?,?,?,?,?,?,? FROM room_state WHERE scope=? AND pending=?')
          .run(scope,digest(url),ticket.subject,ticket.role,ticket.expires,ticket.epoch,ticket.roomEpoch,scope,claim).changes===1)
        return url
      }catch(error){db.prepare('DELETE FROM artifact_links WHERE token=?').run(digest(url));throw error}
    }),
    reopen:guarded((url:string,subject:string)=>lookup(url,subject).artifact),
    edit:guarded((url:string,subject:string,cell:string,annotation:string)=>{
      const {artifact,a,before}=lookup(url,subject)
      check(a.role==='operator')
      const {id,revision,title,notes,rows}=artifact
      const row=rows.find(r=>r.id===cell)
      check(row)
      row.annotation=annotation
      return store(a,before).save(id,revision,{title,notes,rows} satisfies Draft)
    }),
    recover(){
      check(!claim&&!db.isTransaction)
      ownerOnly()
      pending=undefined
      db.exec('BEGIN IMMEDIATE')
      try{
        const current=now()
        ownerOnly()
        check(serial(current)&&current>=observed&&db.prepare(
          'UPDATE room_state SET highest=?,epoch=epoch+1,pending=NULL WHERE scope=? AND pending IS NOT NULL AND highest<=?'
        ).run(current,scope,current).changes===1)
        // Match the W26 scope even if a grant committed before its room
        // link was inserted. Only this room's links are retired.
        db.prepare('DELETE FROM artifact_links WHERE scope=?').run(digest(JSON.stringify([scope,account,owner])))
        db.prepare('DELETE FROM room_links WHERE scope=?').run(scope)
        db.exec('COMMIT')
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
    },
    revoke(subject:string){
      ownerOnly()
      check(valid(subject)&&subject!==owner)
      db.exec('BEGIN IMMEDIATE')
      try{
        db.prepare('INSERT INTO room_members VALUES(?,?,1) ON CONFLICT(scope,subject) DO UPDATE SET epoch=epoch+1')
          .run(scope,subject)
        db.prepare('DELETE FROM artifact_links WHERE token IN (SELECT token FROM room_links WHERE scope=? AND subject=?)')
          .run(scope,subject)
        db.prepare('DELETE FROM room_links WHERE scope=? AND subject=?').run(scope,subject)
        db.exec('COMMIT')
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
    },
    rollback(){
      ownerOnly()
      pending=undefined
      db.prepare('UPDATE room_state SET epoch=epoch+1 WHERE scope=?').run(scope)
      db.prepare('DELETE FROM room_links WHERE scope=?').run(scope)
      privateStore.rollback()
    }
  })
}

// T14/PB24 synthetic role check only. A separately configured W31 pin
// and owner limits are required. No imported role is ever activated.
type Pin=ReturnType<typeof providerRoutes>
type Local={db:DatabaseSync,workspace:string,parentCap:number,replyTo:{bot:string,request:string},
  route:(id:string)=>{provider:Pin,childCap:number}|undefined}
export function roleChecks({db,workspace,parentCap,route,replyTo}:Local){
  const {bot:recipient,request:approved}=replyTo
  check(valid(workspace)&&valid(recipient)&&valid(approved))
  const budget=new ModelRouteBudgetTracker(db,workspace)
  return async function checkRole(id:string,request:string,tokens:number){
    check(valid(id)&&valid(request)&&serial(tokens)&&tokens>1)
    const child=route(id)
    check(child)
    const pin=child.provider.prepare({input:tokens-1,output:1,capabilities:['text'],restricted:true})
    check(pin.workspace===workspace&&pin.bot===id&&pin.history==='none'&&pin.route.microUnitsPerToken===0)
    const settle=budget.reserve(request,[{id:'@roles',maxTokensPerSession:parentCap,maxCost:0},
      {id,maxTokensPerSession:child.childCap,maxCost:0}],tokens,0)
    await Promise.resolve()
    const fresh=route(id)
    check(fresh&&fresh.provider===child.provider&&fresh.childCap===child.childCap)
    const selected=id===recipient&&request===approved
    const result=pin.release({state:'review-only',...(selected?{reply:'[redacted]'}:{})})
    settle(tokens,0)
    return result
  }
}
