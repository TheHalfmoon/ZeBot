// C04 DiscordWatch.ts, private AUTH-1 adaptation. See README.md.
// Consume normalized events from an authenticated bot adapter only.
// This module has no network, payment, messaging or broker capabilities.
import { DatabaseSync } from 'node:sqlite'
import { verify, hash, type KeyObject } from 'node:crypto'

type Scope = Readonly<{
  guild:string; channel:string; author:string; recipient:string; account:string; bot:string
}>
type Rule = Scope & {symbols:readonly string[]; leaseMs:number}
type Envelope = {body:string; signature:string}
type Quote = {
  feed:string; symbol:string; asOf:number; cents:number; venue:string; currency:string; session:string
}
type Owner = {
  path:string; publicKey:KeyObject; now:()=>number
  permit:(scope:Scope)=>boolean
  price:(feed:'primary'|'secondary',symbol:string)=>Quote|undefined
}

function snowflake(value:string) {
  return typeof value === "string" && /^[1-9][0-9]{16,19}$/.test(value)
}
function fresh(sentMs:number,now:number) {
  return Number.isSafeInteger(sentMs) && sentMs>=0 && sentMs<=now && now-sentMs<15000
}
function parse({body,signature}:Envelope,key:KeyObject) {
  if(typeof body!=='string'||Buffer.byteLength(body)>4096||typeof signature!=='string'||signature.length!==88)return
  const bytes=Buffer.from(signature,'base64')
  if(bytes.toString('base64')!==signature||!verify(null,Buffer.from(body),key,bytes))return
  try {
    const value=JSON.parse(body)
    const {domain,guild,channel,author,recipient,account,bot,id,kind,revision,human,original,forwarded,webhook,sentMs,text}=value
    const event={domain,guild,channel,author,recipient,account,bot,id,kind,revision,human,original,forwarded,webhook,sentMs,text}
    if(JSON.stringify(event)===body && domain==='ze.discord.v1' && snowflake(id) &&
      human===true && original===true && forwarded===false && webhook===false &&
      Number.isSafeInteger(revision) && revision>0 && typeof text==='string')return event
  }catch{return}
}

export function createWatch(rule:Rule,{path,publicKey,now,permit,price}:Owner) {
  const {guild,channel,author,recipient,account,bot,leaseMs}=rule
  const scope=Object.freeze({guild,channel,author,recipient,account,bot})
  if(![guild,channel,author].every(snowflake))throw Error('Invalid source')
  if(![recipient,account,bot].every(v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/.test(v))||
    !Number.isSafeInteger(leaseMs)||leaseMs<=0||publicKey.type!=='public'||publicKey.asymmetricKeyType!=='ed25519')
    throw Error('Invalid binding')
  const symbols=new Set(rule.symbols)
  if(!symbols.size||symbols.size>50||![...symbols].every(s=>typeof s==='string'&&/^[A-Z]{1,5}$/.test(s)))
    throw Error('Invalid symbols')
  const key=publicKey.export({type:'spki',format:'der'}).toString('base64')
  const binding=hash('sha256',JSON.stringify([scope,[...symbols].sort(),leaseMs,key]))
  const db=new DatabaseSync(path,{allowExtension:false})
  try{
    db.exec(`PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS watch(pk INTEGER PRIMARY KEY,binding TEXT,last INTEGER,connected INTEGER);
      CREATE TABLE IF NOT EXISTS messages(
        id TEXT PRIMARY KEY,revision INTEGER,sent INTEGER,symbol TEXT,state TEXT,delivered INTEGER DEFAULT 0);
      CREATE INDEX IF NOT EXISTS by_time ON messages(sent);`)
    db.prepare('INSERT OR IGNORE INTO watch VALUES(1,?,0,1)').run(binding)
    if(db.prepare('SELECT binding FROM watch WHERE pk=1').get()?.binding!==binding)throw Error('Wrong watch')
  }catch(error){db.close();throw error}

  function transaction<T>(run:(time:number,connected:boolean)=>T):T {
    db.exec('BEGIN IMMEDIATE')
    try{
      const row=db.prepare('SELECT * FROM watch WHERE pk=1').get()!
      const time=now()
      if(row.binding!==binding||!Number.isSafeInteger(time)||time<Number(row.last))throw Error('Invalid watch clock or scope')
      db.prepare('UPDATE watch SET last=? WHERE pk=1').run(time)
      const result=run(time,row.connected===1&&time<leaseMs)
      db.exec('COMMIT')
      return result
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  function eligible(symbol:string,time:number,sentMs:number) {
    let a:Quote|undefined,b:Quote|undefined,allowed=false
    try{
      if(permit(scope)===true){
        a=structuredClone(price('primary',symbol))
        b=structuredClone(price('secondary',symbol))
        allowed=permit(scope)===true
      }
    }catch{ /* A failed lookup still consumes elapsed time. */ }
    // Retain the latest observation even when the event must be retired.
    const current=now()
    if(!Number.isSafeInteger(current)||current<time)return
    db.prepare('UPDATE watch SET last=? WHERE pk=1').run(current)
    if(allowed&&current<leaseMs&&fresh(sentMs,current)&&a&&b&&
      a.feed==='primary'&&b.feed==='secondary'&&a.cents===b.cents&&
      [a,b].every(q=>q.symbol===symbol&&q.venue==='XNAS'&&q.currency==='USD'&&q.session==='regular'&&
        Number.isSafeInteger(q.cents)&&q.cents>0&&fresh(q.asOf,current)))return current
  }
  return Object.freeze({
    ingest(input:Envelope){
      const event=parse(input,publicKey)
      if(!event||event.guild!==guild||event.channel!==channel||event.author!==author||
        event.account!==account||event.bot!==bot||event.recipient!==recipient)return 'rejected'
      return transaction((time,connected)=>{
        const {kind,id,revision,sentMs,text}=event
        if(!connected||!fresh(sentMs,time))return 'rejected'
        const old=db.prepare('SELECT revision FROM messages WHERE id=?').get(id)
        if(kind==='MESSAGE_UPDATE'||kind==='MESSAGE_DELETE'){
          if(revision<2)return 'rejected'
          if(old&&Number(old.revision)>=revision)return 'duplicate'
          // Even a revision delivered before its create prevents a later simulation.
          db.prepare(`INSERT INTO messages(id,revision,sent,state) VALUES(?,?,?,'invalidated')
            ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,state='invalidated',symbol=NULL`).run(id,revision,sentMs)
          return 'invalidated'
        }
        if(kind!=='MESSAGE_CREATE'||revision!==1)return 'rejected'
        if(old)return 'duplicate'
        if(Number(db.prepare('SELECT count(*) AS n FROM messages WHERE sent>?').get(time-15000)?.n)>=1000)return 'rejected'
        db.prepare("INSERT INTO messages(id,revision,sent,state) VALUES(?,?,?,'ignored')").run(id,revision,sentMs)
        if(text.length>64)return 'ignored'
        const match=/^(?:BUY|\u0627\u0634\u062A\u0631|\u0634\u0631\u0627\u0621) +\$?([A-Z]{1,5})$/u.exec(text)
        const symbol=match?.[1]
        if(!symbol||!symbols.has(symbol)||eligible(symbol,time,sentMs)===undefined)return 'ignored'
        db.prepare("UPDATE messages SET state='queued',symbol=? WHERE id=?").run(symbol,id)
        return 'queued'
      })
    },
    deliver(id:string,destination:string){
      if(destination!==recipient||!snowflake(id))return
      return transaction((time,connected)=>{
        const row=db.prepare("SELECT * FROM messages WHERE id=? AND state='queued'").get(id)
        if(!row)return
        const sentMs=Number(row.sent),symbol=String(row.symbol)
        const current=connected&&fresh(sentMs,time)?eligible(symbol,time,sentMs):undefined
        if(current===undefined){
          db.prepare("UPDATE messages SET state='invalidated' WHERE id=?").run(id)
          return
        }
        db.prepare("UPDATE messages SET state='delivered',delivered=1 WHERE id=?").run(id)
        return {type:'simulation-only' as const,symbol,recipient,
          source:{guild,channel,author,message:id,revision:Number(row.revision)},
          ageMs:current-sentMs,expiresMs:sentMs+15000}
      })
    },
    disconnect(){
      db.exec('BEGIN IMMEDIATE')
      try{
        db.exec("UPDATE watch SET connected=0; UPDATE messages SET state='invalidated' WHERE state='queued'; COMMIT")
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
    },
    close(){if(db.isOpen)db.close()}
  })
}
