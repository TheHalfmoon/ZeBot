// Trusted owner-only conversation projection. Synthetic data only.
// Adapted OpenWorker O01/O06/O10, Zain C08/C09 and Nod N01/E02. See README.md.
import {DatabaseSync} from 'node:sqlite'
import type {Owner} from '../owner/index.ts'
import type {DecisionInbox,Ticket} from '../inbox/index.ts'

type Settings={file:string,workspace:string,principal:string,account:string,thread:string,owner:Owner,authorized:()=>boolean}
type Language='en'|'ar'
type Attachment={kind:'file'|'screen'|'image'|'voice',handle:string,digest:string,total:number,received:number}
type Draft={text:string,language:Language,locale?:string,attachments:Attachment[]}
type Artifact={turn:number,handle:string,digest:string}
type Context={dueAt?:number,artifact?:Artifact}
type Progress=Context & {task:string,revision:number,phase:'waiting'|'running'|'checking'|'stopped',text:string}
const phases:Progress['phase'][]=['waiting','running','checking','stopped']
type Event=Context & {seq:number,kind:'draft'|'attachment'|'user'|'progress',text:string,language:Language,locale?:string,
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
    CREATE TABLE IF NOT EXISTS progress(scope TEXT,task TEXT,revision INTEGER,phase TEXT,PRIMARY KEY(scope,task)) STRICT;
    CREATE INDEX IF NOT EXISTS task_turns ON turns(scope,json_extract(payload,'$.task'),seq)
      WHERE json_extract(payload,'$.kind')='progress'`)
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
  // Adapt OpenWorker O05 ordered observations and Nod E02 scoped streams.
  const byTask=`SELECT seq,payload FROM turns WHERE scope=? AND json_extract(payload,'$.kind')='progress'
    AND json_extract(payload,'$.task')=?`
  function current(task:string){
    const row=db.prepare(byTask+' ORDER BY seq DESC LIMIT 1').get(scope,task)
    const state=latest(task)
    if(!state||!row)deny()
    const event=JSON.parse(String(row.payload)) as Event & Progress
    if(event.seq!==row.seq||event.phase!==state.phase||event.revision!==state.revision)deny()
    return event
  }
  // Zain C09 selection pinning. Resolve exactly one completed handle from
  // its original user turn. No file bytes, sibling handles or live grants.
  function pin({turn,handle,digest}:Artifact):Artifact{
    if(!Number.isSafeInteger(turn)||turn<1||!valid(handle)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))deny()
    const row=db.prepare('SELECT payload FROM turns WHERE scope=? AND seq=?').get(scope,turn)
    if(!row)deny()
    const event=JSON.parse(String(row.payload)) as Event
    if(event.kind!=='user'||event.seq!==turn||!event.attachments.some(a=>
      a.handle===handle&&a.digest===digest&&a.received===a.total))deny()
    return {turn,handle,digest}
  }
  function append(expected:number,kind:Event['kind'],change:(draft:Draft)=>void,progress?:Progress){
    return transaction(true,()=>{
      const {seq,draft}=head()
      if(expected!==seq||!Number.isSafeInteger(seq+1))deny()
      change(draft)
      const text=progress?.text??(kind==='user'?draft.text:'')
      const event:Event={seq:seq+1,kind,text,language:draft.language,...(draft.locale?{locale:draft.locale}:{}),
        direction:direction(kind==='draft'?draft.text:text,draft.language),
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
    draft(expected:number,text:string,language:Language,locale?:string){
      return append(expected,'draft',draft=>{
        if(!textOK(text)||!['en','ar'].includes(language))deny()
        if(locale!==undefined){
          if(typeof locale!=='string'||!/^(en|ar)(-[A-Za-z]{2})?$/.test(locale)||locale.split('-')[0]!==language)deny()
          draft.locale=Intl.getCanonicalLocales(locale)[0]
        }else if(language!==draft.language)delete draft.locale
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
    progress(expected:number,{task,revision,phase,text,dueAt,artifact}:Progress){
      const update:Progress={task,revision,phase,text}
      return append(expected,'progress',()=>{
        if(!valid(task)||!Number.isSafeInteger(revision)||revision<1||!textOK(text)||
          !phases.includes(phase))deny()
        const prior=latest(task)
        if(prior){
          const from=phases.indexOf(prior.phase as Progress['phase'])
          if(from<0||revision<Number(prior.revision)||(revision===prior.revision&&phases.indexOf(phase)<=from))deny()
          if(revision===prior.revision){
            const last=current(task)
            if(dueAt!==undefined&&dueAt!==last.dueAt)deny()
            if(artifact!==undefined&&JSON.stringify(pin(artifact))!==JSON.stringify(last.artifact))deny()
            dueAt=last.dueAt
            artifact=last.artifact
          }
        }
        if(dueAt!==undefined){
          if(!Number.isSafeInteger(dueAt)||dueAt<0)deny()
          update.dueAt=dueAt
        }
        if(artifact!==undefined)update.artifact=pin(artifact)
        db.prepare('INSERT OR REPLACE INTO progress VALUES(?,?,?,?)').run(scope,task,revision,phase)
      },update)
    },
    overdue(now:number,after={dueAt:-1,seq:0}){
      return transaction(false,()=>{
        if(!Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(after.dueAt)||after.dueAt< -1||
          !Number.isSafeInteger(after.seq)||after.seq<0)deny()
        // Index the latest task event once per candidate inside SQLite.
        // Send at most one page of payloads across the owner boundary.
        const rows=db.prepare(`SELECT p.task,p.revision,p.phase,t.seq,t.payload,
          json_extract(t.payload,'$.dueAt') AS deadline
          FROM progress p LEFT JOIN turns t ON t.scope=p.scope AND t.seq=(
            SELECT seq FROM turns WHERE scope=p.scope AND json_extract(payload,'$.kind')='progress'
            AND json_extract(payload,'$.task')=p.task ORDER BY seq DESC LIMIT 1)
          WHERE p.scope=? AND p.phase!='stopped' AND
          (t.seq IS NULL OR json_extract(t.payload,'$.revision') IS NOT p.revision
           OR json_extract(t.payload,'$.phase') IS NOT p.phase
           OR (deadline<? AND (deadline,t.seq)>(?,?)))
          ORDER BY deadline,t.seq LIMIT 50`).all(scope,now,after.dueAt,after.seq)
        return rows.map(row=>{
          if(!row.payload)deny()
          const event=JSON.parse(String(row.payload)) as Event & Progress
          if(event.seq!==row.seq||event.task!==row.task||event.phase!==row.phase||
            event.revision!==row.revision||!Number.isSafeInteger(event.dueAt))deny()
          return event
        })
      })
    },
    timeline(task:string,expectedSeq:number,after=0){
      return transaction(false,()=>{
        if(!valid(task)||current(task).seq!==expectedSeq||!Number.isSafeInteger(after)||after<0||after>expectedSeq)deny()
        return db.prepare(byTask+' AND seq>? ORDER BY seq LIMIT 50').all(scope,task,after).map(row=>{
          const event=JSON.parse(String(row.payload)) as Event & Progress
          if(event.seq!==row.seq)deny()
          return event
        })
      })
    },
    // A second trusted client supplies the observed digest. This is a
    // read-only resume, never an approval, dispatch or attachment grant.
    resumeTask(task:string,expectedSeq:number,observedDigest:string){
      return transaction(false,()=>{
        if(!valid(task))deny()
        const event=current(task)
        if(event.seq!==expectedSeq||event.phase==='stopped'||!event.artifact||
          event.artifact.digest!==observedDigest)deny()
        return {...event,artifact:pin(event.artifact)}
      })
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
