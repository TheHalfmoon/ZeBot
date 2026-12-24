// Consume normalized events from an authenticated bot adapter only.
// This module has no network, payment, messaging or broker capabilities.
// AUTH-1 C04 createWatch adapted through W17. See README.md.
import {DatabaseSync} from 'node:sqlite'
import {hash,verify,type KeyObject} from 'node:crypto'

export const channels=Object.freeze(['telegram','whatsapp','email','slack','teams','calendar',
  'notifications','messaging','feed','discord'] as const)
type Scope=Readonly<{profile:string,account:string,channel:typeof channels[number],bot:string,
  source:string,author:string,recipient:string,watch:string,generation:number,release:string}>
type Change={id:string,revision:number,kind:'update',text:string,quantity?:number}|
  {id:string,revision:number,kind:'cancel'}
type Event={scope:Scope,cursor:number,sent:number,from:number,to:number,change:Change|null}
type Options={file:string,key:KeyObject,scope:Scope,deadline:number,lastUseful:number,authorityGeneration:()=>number,
  now:()=>number,permit:(scope:Scope,access:'listen'|'private')=>boolean}
type Owner={binding:string,high:number,cursor:number,revoked:number,start:number|null,end:number|null}
const millis=(n:number)=>Number.isSafeInteger(n)&&n>=0
const id=(s:unknown)=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)
const keys=(value:object,list:string)=>Object.keys(value).sort().join(',')===list
const fresh=(time:number,now:number)=>millis(time)&&time<=now&&now-time<15000
function check(ok:unknown):asserts ok{if(!ok)throw Error('Notification unavailable')}
export const statement=(e:Event)=>Buffer.from(JSON.stringify(['ZeBot.notice.v1',e]))

// Trusted owner supplies one immutable W34 binding and one private file per
// installation. An account label or notification payload is never authority.
export function notifications({file,key,scope:input,deadline,lastUseful,now,permit,authorityGeneration}:Options){
  const scope=Object.freeze(structuredClone(input))
  check(keys(scope,'account,author,bot,channel,generation,profile,recipient,release,source,watch')&&
    channels.includes(scope.channel)&&[scope.profile,scope.account,scope.bot,scope.source,scope.author,
      scope.recipient,scope.watch].every(id)&&typeof scope.release==='string'&&/^[a-f0-9]{64}$/.test(scope.release)&&
    millis(scope.generation)&&scope.generation>0&&millis(deadline)&&millis(lastUseful)&&lastUseful<deadline&&
    typeof authorityGeneration==='function'&&key.type==='public'&&key.asymmetricKeyType==='ed25519')
  const binding=hash('sha256',JSON.stringify([scope,deadline,lastUseful,key.export({type:'spki',format:'der'}).toString('base64')]))
  const db=new DatabaseSync(file,{allowExtension:false})
  const owner=()=>db.prepare('SELECT * FROM owner WHERE pk=1').get() as unknown as Owner
  try{
    db.exec(`PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS owner(pk INTEGER PRIMARY KEY,binding TEXT,high INTEGER,cursor INTEGER,revoked INTEGER,start INTEGER,end INTEGER);
      CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY,revision INTEGER,observed INTEGER,payload TEXT,queued INTEGER);
      CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY,revision INTEGER,binding TEXT,delivered INTEGER);
      CREATE TABLE IF NOT EXISTS gaps(start INTEGER,end INTEGER);`)
    db.prepare('INSERT OR IGNORE INTO owner VALUES(1,?,0,0,0,NULL,NULL)').run(binding)
    check(owner().binding===binding)
  }catch(error){db.close();throw error}
  function revoke(){
    db.exec('UPDATE owner SET revoked=1; UPDATE notices SET queued=0,payload=NULL; DELETE FROM inbox')
  }
  function transaction<R>(op:()=>R){
    db.exec('BEGIN IMMEDIATE')
    try{
      const result=op()
      db.exec('COMMIT')
      return result
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  // W17 final authorization and clock checks. Commit denial, revocation
  // and elapsed time even when a permission callback fails.
  function access<R>(privateView:boolean,run:(s:Owner,time:number)=>R){
    return transaction(()=>{
      const s=owner()
      check(s.binding===binding)
      if(s.revoked)return null
      const before=now()
      check(millis(before)&&before>=s.high)
      let allowed=false
      try{
        allowed=authorityGeneration()===scope.generation&&permit(scope,'listen')===true&&
          (!privateView||(permit(scope,'private')===true&&permit(scope,'listen')===true))
      }catch{/* Revoke this installation. */}
      const time=now()
      // One monotonic owner generation covers both permissions. Even a
      // revoke followed by a regrant invalidates the whole signed binding.
      try{allowed=allowed&&authorityGeneration()===scope.generation}
      catch{allowed=false}
      if(!allowed){revoke();return null}
      if(!millis(time)||time<before){
        db.prepare('UPDATE owner SET high=?').run(before)
        return null
      }
      db.prepare('UPDATE owner SET high=?').run(time)
      return run(s,time)
    })
  }
  function ingest(input:Event,signature:Uint8Array){
    const e=structuredClone(input)
    const bytes=statement(e)
    if(bytes.length>8192||!(signature instanceof Uint8Array)||signature.length!==64||
      !verify(null,bytes,key,signature)||!keys(e,'change,cursor,from,scope,sent,to')||
      JSON.stringify(e.scope)!==JSON.stringify(scope)||!millis(e.cursor)||!e.cursor||
      ![e.from,e.to,e.sent].every(millis)||e.from>e.to||e.to>e.sent)return null
    const c=e.change
    if(c!==null){
      if(!c||!id(c.id)||!millis(c.revision)||!c.revision)return null
      if(c.kind==='cancel'){if(!keys(c,'id,kind,revision'))return null}
      else if(c.kind!=='update'||typeof c.text!=='string'||!c.text.trim()||c.text.length>1024||
        !(keys(c,'id,kind,revision,text')||(keys(c,'id,kind,quantity,revision,text')&&millis(c.quantity!))))return null
    }
    return access(false,(s,time)=>{
      if(e.sent>time)return null
      if(e.cursor<=s.cursor||e.to<(s.end??0)){
        // Another item's newer observation may arrive before this tombstone.
        // Never advance coverage or replay old content, but retire a superseded
        // private payload even if the stream cursor has already moved on.
        if(c){
          const retired=db.prepare(`INSERT INTO notices(id,revision,observed,payload,queued) VALUES(?,?,?,NULL,0)
            ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,observed=excluded.observed,payload=NULL,queued=0
            WHERE notices.revision<excluded.revision`).run(c.id,c.revision,e.to)
          if(retired.changes)db.prepare('DELETE FROM inbox WHERE id=?').run(c.id)
        }
        return null
      }
      const timely=fresh(e.to,time)&&time<lastUseful
      db.prepare('UPDATE owner SET cursor=?').run(e.cursor)
      if(timely){
        // Signed intervals, never inferred from the time of delivery.
        const gap=s.end!==null&&e.from>s.end
        if(gap)db.prepare('INSERT INTO gaps VALUES(?,?)').run(s.end,e.from)
        db.prepare('UPDATE owner SET start=?,end=?').run(gap||s.start===null?e.from:s.start,e.to)
      }
      if(!c)return timely?'observed':null
      const prev=db.prepare('SELECT * FROM notices WHERE id=?').get(c.id)
      if(prev&&c.revision<=Number(prev.revision))return null
      const payload=timely&&c.kind==='update'?JSON.stringify({text:c.text,quantity:c.quantity}):null
      const queued=payload!==null&&(prev?.payload!==payload||prev.queued===1)
      db.prepare('INSERT OR REPLACE INTO notices VALUES(?,?,?,?,?)')
        .run(c.id,c.revision,e.to,payload,Number(queued))
      if(payload===null)db.prepare('DELETE FROM inbox WHERE id=?').run(c.id)
      return payload===null?'retired':queued?'queued':'unchanged'
    })
  }
  return Object.freeze({
    ingest,
    deliver(recipient:string,item:string,revision:number){
      if(recipient!==scope.recipient||!id(item)||!millis(revision))return null
      return access(true,(_,time)=>{
        const row=db.prepare('SELECT * FROM notices WHERE id=? AND revision=? AND queued=1').get(item,revision)
        if(!row)return null
        db.prepare('UPDATE notices SET queued=0 WHERE id=?').run(item)
        if(!fresh(Number(row.observed),time)||time>=lastUseful){
          db.prepare('UPDATE notices SET payload=NULL WHERE id=?').run(item)
          db.prepare('DELETE FROM inbox WHERE id=?').run(item)
          return null
        }
        const prior=db.prepare('SELECT 1 FROM inbox WHERE id=?').get(item)
        db.prepare('INSERT OR REPLACE INTO inbox VALUES(?,?,?,?)').run(item,revision,binding,time)
        return {mode:prior?'replace':'alert',lockScreen:'New update',privateView:JSON.parse(String(row.payload)),
          receipt:{binding,revision,delivered:time}}
      })
    },
    coverage(recipient:string){
      if(recipient!==scope.recipient)return null
      return access(true,(s,time)=>{
        const missed=db.prepare('SELECT start,end FROM gaps ORDER BY start').all()
          .map(row=>({from:Number(row.start),to:Number(row.end)}))
        const observed=s.start===null?null:{from:s.start,to:s.end}
        return {observed,missed,deadline,lastUseful,checkedAt:time,
          uncovered:s.end===null||!fresh(s.end,time)||time>=lastUseful,
          rescue:'Set a separate alarm',alarmScheduled:false}
      })
    },
    unsubscribe(){transaction(revoke)},
    cursor:()=>owner().cursor,
    close(){if(db.isOpen)db.close()}
  })
}
