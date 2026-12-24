// W16 synthetic owner only. Adapt C04 createWatch and W09's local journal.
// See README.md and ../../labs/owner-spike/notices/T3-Code-LICENSE.txt.
import {DatabaseSync} from 'node:sqlite'
import {hash,verify,type KeyObject} from 'node:crypto'
export {followUpBrief} from './delta.ts'

type Scope={workspace:string,account:string,owner:string,epoch:number,author:string}
type Options=Scope&{file:string,publicKey:KeyObject,zone:string,quietStart:number,quietEnd:number,
  now:()=>number,authorize:(scope:Readonly<Scope>)=>boolean}
type Change={id:string,title:string}&(
  {kind:'stock',price:number,quantity:number}|
  {kind:'mail',answered:boolean}|
  {kind:'calendar',due:number,prepare?:boolean})
type Feed=Scope&{from:number,to:number,sent:number,rescue:number,cursor:number,rows:Change[]}
type Entry={key:string,last:string,event:Change,expires:number}
type Gap={from:number,to:number,rescue:number}
type State={cursor:number,high:number,paused:boolean,observed:[number,number]|null,
  rescue:number,missed:Gap[],entries:Entry[],digest:string}

function check(value:unknown):asserts value{if(!value)throw Error('Brief unavailable')}
const id=(v:string)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v)
const millis=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000
export function statement(event:Feed){return Buffer.from(JSON.stringify(['ZeBot.brief.v1',event]))}

function material(row:Change){
  check(row&&id(row.id)&&typeof row.title==='string'&&row.title.trim()&&row.title.length<=160)
  switch(row.kind){
    case 'stock':
      check(millis(row.price)&&millis(row.quantity))
      return JSON.stringify([row.price,row.quantity])
    case 'mail':
      check(typeof row.answered==='boolean')
      return row.answered?'':'unanswered'
    case 'calendar':
      check(millis(row.due)&&(row.prepare===undefined||typeof row.prepare==='boolean'))
      return JSON.stringify([row.title,row.due,!!row.prepare])
    default:throw Error('Invalid observation')
  }
}

export function openBriefing(input:Options){
  const {workspace,account,owner,epoch,author,publicKey,zone,quietStart,quietEnd,authorize,now}=input
  check([workspace,account,owner,author].every(id)&&Number.isSafeInteger(epoch)&&epoch>0)
  check(publicKey.type==='public'&&publicKey.asymmetricKeyType==='ed25519')
  check([quietStart,quietEnd].every(h=>Number.isInteger(h)&&h>=0&&h<24))
  const scope=Object.freeze({workspace,account,owner,epoch,author})
  const binding=JSON.stringify([scope,zone,quietStart,quietEnd,publicKey.export({format:'der',type:'spki'}).toString('base64')])
  const local=new Intl.DateTimeFormat('en-CA',{timeZone:zone,hour:'numeric',hourCycle:'h23'})
  const quiet=(ms:number)=>{
    const hour=Number(local.format(ms))
    return quietStart<=quietEnd?hour>=quietStart&&hour<quietEnd:hour>=quietStart||hour<quietEnd
  }
  const db=new DatabaseSync(input.file,{allowExtension:false})
  const close=()=>{if(db.isOpen)db.close()}
  let ticket:object|undefined
  function authorized(){
    let allowed=false
    try{allowed=authorize(scope)===true}catch{ /* fail closed */ }
    if(!allowed){
      ticket=undefined
      try{db.exec("UPDATE brief SET revoked=1,body='{}'")}finally{close()}
      throw Error('Brief unavailable')
    }
  }
  try{
    db.exec('PRAGMA synchronous=FULL; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; CREATE TABLE IF NOT EXISTS brief(id INTEGER PRIMARY KEY, binding TEXT, revoked INTEGER, body TEXT); COMMIT')
    const initial:State={cursor:0,paused:false,high:0,observed:null,rescue:0,missed:[],entries:[],digest:''}
    db.prepare('INSERT OR IGNORE INTO brief VALUES(1,?,0,?)').run(binding,JSON.stringify(initial))
    const row=db.prepare('SELECT binding,revoked FROM brief WHERE id=1').get()
    check(row?.binding===binding&&row.revoked===0)
    authorized()
  }catch(error){close();throw error}

  let busy=false
  type Operation<T>=(state:State,time:number)=>T
  function transaction<T>(op:Operation<T>):T
  function transaction<T,R>(op:Operation<T>,release:(result:T,time:number)=>R):R
  function transaction<T,R>(op:Operation<T>,release?:(result:T,time:number)=>R){
    check(!busy)
    busy=true
    try{return update(op,release)}finally{busy=false}
  }
  function update<T,R>(op:Operation<T>,release?:(result:T,time:number)=>R){
    check(db.isOpen)
    authorized()
    const state:State=JSON.parse(String(db.prepare('SELECT body FROM brief WHERE id=1').get()!.body))
    const time=now()
    check(millis(time)&&time>=state.high)
    state.high=time
    let result:T|R
    try{
      const staged=op(state,time)
      authorized()
      // Permission checks may take us across a due time or a quiet boundary.
      const current=now()
      check(millis(current)&&current>=time)
      state.high=current
      result=release?release(staged,current):staged
    }
    catch(error){
      // Keep the high-water mark even when a late observation was refused.
      if(db.isOpen)db.prepare("UPDATE brief SET body=json_set(body,'$.high',?) WHERE id=1").run(BigInt(state.high))
      throw error
    }
    db.prepare('UPDATE brief SET body=? WHERE id=1').run(JSON.stringify(state))
    return result
  }

  function accept(input:Feed,signature:Uint8Array){
    const event=structuredClone(input)
    const bytes=statement(event)
    check(bytes.length<=131072&&signature.byteLength===64&&verify(null,bytes,publicKey,signature))
    check(event.workspace===workspace&&event.owner===owner&&event.account===account&&event.epoch===epoch&&event.author===author)
    return transaction((s,time)=>{
      check(!s.paused&&Number.isSafeInteger(event.cursor)&&event.cursor>0)
      const digest=hash('sha256',bytes)
      if(event.cursor===s.cursor&&digest===s.digest)return false
      check(event.cursor>s.cursor&&[event.sent,event.from,event.to,event.rescue].every(millis)&&
        event.sent<=time&&time-event.to<15000&&event.from<event.to&&event.to<=event.sent&&
        event.rescue>time&&Array.isArray(event.rows)&&event.rows.length<=100)
      if(s.observed){
        const end=s.observed[1]
        check(event.from>=end)
        if(event.from>end||event.cursor>s.cursor+1)
          s.missed.push({from:end,to:event.from,rescue:s.rescue})
      }
      const seen=new Set<string>()
      for(const row of event.rows){
        const value=material(row)
        const key=row.kind+'/'+row.id
        check(!seen.has(key))
        seen.add(key)
        let entry=s.entries.find(e=>e.key===key)
        if(!entry){
          check(s.entries.length<1000)
          entry={key,last:row.kind==='stock'?value:'',event:row,expires:event.rescue}
          s.entries.push(entry)
        }
        entry.event=row
        entry.expires=event.rescue
        if(!value)entry.last='' // A reply cancels its held reminder.
      }
      s.observed=[event.from,event.to]
      s.rescue=event.rescue
      s.digest=digest
      s.cursor=event.cursor
      ticket=undefined
      return true
    },(accepted,current)=>{
      if(accepted)check(current-event.to<15000&&current<event.rescue)
      return accepted
    })
  }

  function pending(s:State,time:number){
    if(s.paused||quiet(time))return []
    return s.entries.filter(e=>time<e.expires&&material(e.event)!==e.last&&
      (e.event.kind!=='calendar'||e.event.due>time))
  }
  return Object.freeze({
    accept,close,
    pause(){ticket=undefined;transaction(s=>{s.paused=true})},
    resume(){transaction(s=>{s.paused=false})},
    status(){return transaction(({cursor,paused,observed,rescue,missed})=>({cursor,paused,observed,rescue,missed}))},
    compose(recipient:string){
      check(recipient===owner)
      ticket=undefined
      return transaction(s=>s,(s,time)=>{
        if(!pending(s,time).length)return null
        return ticket=Object.freeze({})
      })
    },
    deliver(proof:unknown,recipient:string,language:'en'|'ar'){
      check(recipient===owner&&(language==='ar'||language==='en'))
      if(proof===null&&!ticket)return null
      check(ticket&&proof===ticket)
      ticket=undefined
      return transaction(s=>s,(s,time)=>{
        const entries=pending(s,time)
        if(!entries.length)return null
        const ar=language==='ar'
        const date=new Intl.DateTimeFormat(ar?'ar-SA-u-ca-gregory':'en',{timeZone:zone,dateStyle:'medium',timeStyle:'short'})
        const drafts:string[]=[],lines:string[]=[]
        for(const entry of entries){
          const row=entry.event
          entry.last=material(row)
          if(row.kind==='stock'){
            lines.push(row.title+' · '+(row.price/100).toFixed(2)+(ar?' ر.س · الكمية ':' SAR · Quantity ')+row.quantity)
          }else if(row.kind==='mail'){
            lines.push((ar?'بانتظار الرد · ':'Awaiting reply · ')+row.title)
          }else{
            const when=date.format(row.due)
            lines.push(row.title+' · '+when)
            if(row.prepare)drafts.push((ar?'مسودة محلية · التحضير لـ ':'Local draft · Prepare for ')+row.title+' · '+when)
          }
        }
        return {owner,lines,drafts,observed:s.observed,rescue:s.rescue,missed:s.missed}
      })
    }
  })
}
