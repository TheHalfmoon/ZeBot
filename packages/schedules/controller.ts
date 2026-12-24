// W09 synthetic owner adapter. Reuse the W46 snapshot.ts authenticated
// controller pattern, W04 session checks and W05 private view authorization.
import {DatabaseSync} from 'node:sqlite'
import type {Owner} from '../../apps/owner/index.ts'
import type {ConnectionRegistry,SessionTable} from '../policy/session.ts'
import {openSchedules,warningPlan,type Rule} from './index.ts'

type Config=Parameters<typeof openSchedules>[0]&{owner:Owner}
type Proof=ReturnType<ReturnType<typeof openSchedules>['prepare']>
type Access={registry:ConnectionRegistry,sessions:SessionTable,principal:string,
  keyUnlocked:(key:string)=>boolean,warnings:ReturnType<typeof openWarnings>}
function deny():never{throw Error('Schedule controller unavailable')}

// Separate controller-owned spool, using the same SQLite durability settings
// as the owner. Coalesce generic checks at the same instant. No private IDs.
export function openWarnings(file:string,now:()=>number){
  const db=new DatabaseSync(file,{allowExtension:false})
  try{
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS checks(due INTEGER PRIMARY KEY) STRICT')
  }catch(error){db.close();throw error}
  return {
    schedule(checks:readonly number[]){
      if(checks.length>3||!checks.every(t=>Number.isSafeInteger(t)&&t>0))deny()
      db.exec('BEGIN IMMEDIATE')
      try{
        const insert=db.prepare('INSERT OR IGNORE INTO checks VALUES(?)')
        for(const at of checks)insert.run(at)
        db.exec('COMMIT')
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
    },
    // A synthetic independent observer can consume these even when the
    // schedule owner has shut down. This does not attest to OS delivery.
    take(){
      const time=now()
      if(!Number.isSafeInteger(time)||time<=0)deny()
      return db.prepare('DELETE FROM checks WHERE due<=? RETURNING due').all(time)
        .map(row=>({at:Number(row.due),message:'Check local schedule readiness'}))
        .sort((a,b)=>a.at-b.at)
    },
    close(){if(db.isOpen)db.close()}
  }
}

// Trusted bridge supplies the owner, registry and session records once.
// The host retains polling. A view cannot choose a principal or mint a peer.
export function openScheduleControllers(config:Config,access:Access){
  const {owner,workspace,epoch,authorize}=config
  const {registry,sessions,principal,keyUnlocked,warnings}=access
  let caller:(()=>boolean)|undefined
  const api=openSchedules({...config,authorize:()=>authorize()===true&&
    owner.privateViewAllowed(workspace,principal)&&(caller===undefined||caller())})
  function view(connection:unknown,handle:string){
    function authenticated(){
      const peer=registry.lookup(connection)
      if(peer?.principal!==principal)return false
      const session=sessions.find(principal).find(s=>s.handle===handle)
      if(!session||session.workspace!==workspace||session.subject!==principal)return false
      return sessions.resolve(session,peer,w=>w===workspace?String(epoch):undefined,keyUnlocked).ok
    }
    if(!authenticated()||!owner.privateViewAllowed(workspace,principal))deny()
    function run<T>(operation:()=>T){
      if(caller||!authenticated())deny()
      caller=authenticated
      try{return operation()}finally{caller=undefined}
    }
    // Keep proof ownership on the approving connection. Reconnecting views
    // can query status or prepare again, never borrow another view's proof.
    const acknowledgements=new Map<string,string>()
    return {
      prepare(rule:Rule){
        return run(()=>{
          const proof=api.prepare(rule)
          const plan=warningPlan(proof)
          warnings.schedule(plan.checks)
          acknowledgements.set(proof.rule.id,proof.signature)
          return proof
        })
      },
      commit(input:Proof,activation:string){
        const proof=structuredClone(input)
        if(!proof.signature||acknowledgements.get(proof.rule.id)!==proof.signature)deny()
        return run(()=>api.commit(proof,activation))
      },
      status:(id:string)=>run(()=>api.status(id)),
      list:()=>run(api.list),
      pause:(id:string)=>run(()=>api.pause(id))
    }
  }
  return {view,poll:api.poll,coverage:api.coverage,close:api.close}
}
