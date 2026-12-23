// Trusted owner-only conversation projection. Synthetic data only.
// Adapted OpenWorker O01/O06/O10, Zain C08/C09 and Nod N01/E02. See README.md.
import {DatabaseSync} from 'node:sqlite'
import type {Owner} from '../owner/index.ts'
import type {DecisionInbox,Ticket} from '../inbox/index.ts'

type Settings={file:string,workspace:string,principal:string,account:string,thread:string,owner:Owner,authorized:()=>boolean}
type Language='en'|'ar'
type Attachment={kind:'file'|'screen'|'image'|'voice',handle:string,digest:string,total:number,received:number}
type Draft={text:string,language:Language,attachments:Attachment[]}
type Progress={task:string,revision:number,phase:'waiting'|'running'|'checking'|'stopped',text:string}
const phases:Progress['phase'][]=['waiting','running','checking','stopped']
type Event={seq:number,kind:'draft'|'attachment'|'user'|'progress',text:string,language:Language,
  direction:'rtl'|'ltr',attachments:Attachment[],task?:string,revision?:number,phase?:Progress['phase']}
type View=ReturnType<DecisionInbox['view']>
const valid=(s:string)=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)
const textOK=(s:string)=>typeof s==='string'&&s.length<=8192&&!s.includes('\0')
function deny():never{throw Error('Conversation unavailable')}
function direction(text:string,language:Language){
  const first=text.match(/\p{L}/u)?.[0]
  return (first?/\p{Script=Arabic}|\p{Script=Hebrew}/u.test(first):language==='ar')?'rtl':'ltr'
}

export function openConversation(settings:Settings){
  const {file,workspace,principal,account,thread,owner,authorized}=settings
  if(![workspace,principal,account,thread].every(valid)||!file)deny()
  const scope=JSON.stringify([workspace,principal,account,thread])
  const check=()=>{
    if(authorized()!==true||!owner.privateViewAllowed(workspace,principal))deny()
  }
  check()
  const db=new DatabaseSync(file,{allowExtension:false})
  db.exec(`PRAGMA busy_timeout=250;PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS turns(scope TEXT,seq INTEGER,payload TEXT,PRIMARY KEY(scope,seq)) STRICT;
    CREATE TABLE IF NOT EXISTS drafts(scope TEXT PRIMARY KEY,seq INTEGER,payload TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS progress(scope TEXT,task TEXT,revision INTEGER,phase TEXT,PRIMARY KEY(scope,task)) STRICT`)
  function transaction<T>(write:boolean,fn:()=>T){
    check()
    db.exec(write?'BEGIN IMMEDIATE':'BEGIN')
    try{
      const result=fn()
      check()
      db.exec('COMMIT')
      return result
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  function head(){
    const row=db.prepare('SELECT seq,payload FROM drafts WHERE scope=?').get(scope)
    const draft:Draft=row?JSON.parse(String(row.payload)):{language:'en',text:'',attachments:[]}
    return {seq:Number(row?.seq??0),draft}
  }
  function read(after=0){
    return transaction(false,()=>{
      const state=head()
      if(!Number.isSafeInteger(after)||after<0||after>state.seq)deny()
      const events=db.prepare('SELECT payload FROM turns WHERE scope=? AND seq>? ORDER BY seq')
        .all(scope,after).map(r=>JSON.parse(String(r.payload)) as Event)
      if(events.length!==state.seq-after||events.some((e,i)=>e.seq!==after+i+1))deny()
      return {...state,events}
    })
  }
  const latest=(task:string)=>db.prepare('SELECT revision,phase FROM progress WHERE scope=? AND task=?').get(scope,task)
  function append(expected:number,kind:Event['kind'],change:(draft:Draft)=>void,progress?:Progress){
    return transaction(true,()=>{
      const {seq,draft}=head()
      if(expected!==seq||!Number.isSafeInteger(seq+1))deny()
      change(draft)
      const text=progress?.text??(kind==='user'?draft.text:'')
      const event:Event={seq:seq+1,kind,text,language:draft.language,direction:direction(text,draft.language),
        attachments:kind==='user'?draft.attachments:[],...progress}
      if(kind==='user'){draft.text='';draft.attachments=[]}
      db.prepare('INSERT INTO turns VALUES(?,?,?)').run(scope,event.seq,JSON.stringify(event))
      db.prepare('INSERT OR REPLACE INTO drafts VALUES(?,?,?)').run(scope,event.seq,JSON.stringify(draft))
      return {seq:event.seq,draft,events:[event]}
    })
  }
  return {
    close(){if(db.isOpen)db.close()},
    read,
    // Indexed backward pagination. before is exclusive, returned rows are chronological.
    recent(before?:number){
      return transaction(false,()=>{
        const state=head()
        const end=before??state.seq+1
        if(!Number.isSafeInteger(end)||end<1||end>state.seq+1)deny()
        const rows=db.prepare('SELECT payload FROM turns WHERE scope=? AND seq<? ORDER BY seq DESC LIMIT 50')
          .all(scope,end).map(row=>JSON.parse(String(row.payload)) as Event)
        if(rows.length!==Math.min(50,end-1)||rows.some((row,i)=>row.seq!==end-i-1))deny()
        return {...state,events:rows.reverse()}
      })
    },
    draft(expected:number,text:string,language:Language){
      return append(expected,'draft',draft=>{
        if(!textOK(text)||!['en','ar'].includes(language))deny()
        draft.text=text
        draft.language=language
      })
    },
    attach(expected:number,{kind,handle,digest,total,received}:Attachment){
      return append(expected,'attachment',draft=>{
        if(!valid(handle)||!['file','image','screen','voice'].includes(kind)||typeof digest!=='string'||
          !/^[a-f0-9]{64}$/.test(digest)||!Number.isSafeInteger(total)||!Number.isSafeInteger(received)||
          received<0||received>total||total<=0)deny()
        const old=draft.attachments.find(a=>a.handle===handle)
        if(old){
          if(old.digest!==digest||old.total!==total||old.kind!==kind||old.received>received)deny()
          old.received=received
        }else{
          if(draft.attachments.length>=8)deny()
          draft.attachments.push({kind,handle,digest,total,received})
        }
      })
    },
    detach(expected:number,handle:string){
      return append(expected,'attachment',draft=>{
        if(!draft.attachments.some(a=>a.handle===handle))deny()
        draft.attachments=draft.attachments.filter(a=>a.handle!==handle)
      })
    },
    send(expected:number){
      return append(expected,'user',draft=>{
        const prefix=/^\s*(?:\/ze(?:bot)?(?=\s|$)|(?:zebot|ze|زي بوت|زيبوت)[،,:])\s*/iu.exec(draft.text)
        const task=draft.text.slice(prefix?.[0].length??0).trim()
        if((!task&&!draft.attachments.length)||draft.attachments.some(a=>a.received!==a.total))deny()
      })
    },
    progress(expected:number,{task,revision,phase,text}:Progress){
      return append(expected,'progress',()=>{
        if(!valid(task)||!Number.isSafeInteger(revision)||revision<1||!textOK(text)||
          !phases.includes(phase))deny()
        const prior=latest(task)
        if(prior){
          const from=phases.indexOf(prior.phase as Progress['phase'])
          if(from<0||revision<Number(prior.revision)||(revision===prior.revision&&phases.indexOf(phase)<=from))deny()
        }
        db.prepare('INSERT OR REPLACE INTO progress VALUES(?,?,?,?)').run(scope,task,revision,phase)
      },{task,revision,phase,text})
    },
    decision(view:View,ticket:Ticket,action:Parameters<View['decide']>[1]){
      // Lock order is projection then inbox. Keep competing progress writers
      // out until the authoritative W08 compare-and-swap has returned.
      return transaction(true,()=>{
        const current=latest(ticket.id)
        if(!current||current.phase!=='waiting'||current.revision!==ticket.revision||
           ticket.account!==account||!view.belongsTo(owner,workspace,principal))deny()
        check()
        return view.decide(ticket,action)
      })
    },
    search(query:string){
      if(!textOK(query)||!query.trim())deny()
      const term=query.trim().toLowerCase()
      return read().events.filter(e=>e.text.toLowerCase().includes(term))
    }
  }
}
