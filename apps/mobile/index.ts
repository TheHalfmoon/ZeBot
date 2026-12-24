// AUTH-1. PocketPal P02 draft/delete and P06 active role adaptation. See README.md.
// Local state has no transport, approval token, model or account credentials.
export type Role='ze'|'personal'
type Mode='note'|'sar'
type Entry={id:number,mode:Mode,text:string,pinned:boolean}
type Thread={draft:string,editing:number|null,items:Entry[]}
type Phone={profile:string,revision:number,role:Role,ze:Thread,personal:Thread}
export type Action={kind:'draft',text:string}|{kind:'role',role:Role}|
  {kind:'pin'|'edit',id:number}|{kind:'save',mode:Mode}|{kind:'erase'|'cancel'}
const empty=():Thread=>({draft:'',editing:null,items:[]})
const validText=(s:string)=>typeof s==='string'&&s.length<=2048
const validRole=(role:string)=>role==='ze'||role==='personal'
const validMode=(mode:string)=>mode==='note'||mode==='sar'
function check(ok:unknown):asserts ok {if(!ok)throw Error('Invalid local entry')}

// Explicit signed line items with an optional spending limit after "=".
// Integer halalas only. An unrecognized token invalidates the entire entry.
export function balance(text:string){
  check(validText(text))
  const normalized=text.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16))
    .replace(/٫/g,'.').replace(/−/g,'-').trim()
  const [sum,limit,...extra]=normalized.split('=')
  check(sum&&extra.length===0)
  function amount(token:string){
    check(/^\d{1,9}(?:\.\d{1,2})?$/.test(token))
    const [whole,part='']=token.split('.')
    return Number(whole)*100+Number(part.padEnd(2,'0'))
  }
  const items=sum.trim().split(/(?=[+-])/)
  check(items.length<=100)
  let total=0
  for(const item of items){
    const sign=item.startsWith('-')?-1:1
    total+=sign*amount(item.replace(/^[+-]/,'').trim())
  }
  return {total,left:limit===undefined?null:amount(limit.trim())-total}
}

function validate(s:Phone,profile:string){
  check(s.profile===profile&&validRole(s.role)&&Number.isSafeInteger(s.revision)&&s.revision>=0)
  const ids=new Set<number>()
  for(const thread of [s.ze,s.personal]){
    check(validText(thread.draft)&&Array.isArray(thread.items)&&thread.items.length<=100)
    for(const item of thread.items){
      check(Number.isSafeInteger(item.id)&&item.id>0&&item.id<=s.revision&&!ids.has(item.id))
      check(validText(item.text)&&item.text.trim()&&validMode(item.mode)&&typeof item.pinned==='boolean')
      if(item.mode==='sar')balance(item.text)
      ids.add(item.id)
    }
    check(thread.editing===null||thread.items.some(i=>i.id===thread.editing))
  }
  return s
}

export function reducePhone(s:Phone,a:Action):Phone{
  const next={...s,revision:s.revision+1}
  const t=next[s.role]={...s[s.role],items:[...s[s.role].items]}
  switch(a.kind){
    case 'role':next.role=a.role;break
    case 'draft':t.draft=a.text;break
    case 'cancel':t.draft='';t.editing=null;break
    case 'erase':next[s.role]=empty();break
    case 'pin':
    case 'edit':{
      const i=t.items.findIndex(item=>item.id===a.id)
      const item=t.items[i]
      check(item)
      if(a.kind==='pin')t.items[i]={...item,pinned:!item.pinned}
      else{
        check(!t.draft&&t.editing===null)
        t.editing=item.id
        t.draft=item.text
      }
      break
    }
    case 'save':{
      const text=t.draft.trim()
      if(!text)throw Error('empty draft')
      if(t.editing!==null){
        const i=t.items.findIndex(item=>item.id===t.editing)
        const old=t.items[i]
        check(old&&old.mode===a.mode)
        t.items[i]={...old,text}
      }else{
        if(t.items.length>=100)throw Error('thread full')
        t.items.push({id:next.revision,mode:a.mode,text,pinned:false})
      }
      t.draft='';t.editing=null
      break
    }
    default:throw Error('Unsupported local action')
  }
  return validate(next,s.profile)
}

// SQLite API subset shared by Expo SQLite and the test adapter.
interface Storage {
  execSync(sql:string):void
  runSync(sql:string,...values:string[]):{changes:number}
  getFirstSync(sql:string,...values:string[]):unknown
}
type Binding={active:()=>boolean,nonce:()=>string,store:(handle:string)=>void,read:()=>string|null}
type Pin=Readonly<{profile:string,role:Role,id:number,revision:number,pinned:boolean,text:string}>
export function localPhone(db:Storage,profile:string,binding?:Binding){
  check(typeof profile==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(profile))
  db.execSync('PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS phone(profile TEXT PRIMARY KEY, body TEXT NOT NULL)')
  const initial:Phone={profile,revision:0,role:'ze',ze:empty(),personal:empty()}
  db.runSync('INSERT OR IGNORE INTO phone VALUES (?,?)',profile,JSON.stringify(initial))
  function readBody(){
    const row=db.getFirstSync('SELECT body FROM phone WHERE profile=?',profile) as {body:string}
    validate(JSON.parse(row.body),profile)
    return row.body
  }
  let body=readBody()
  const state=():Phone=>JSON.parse(body)
  function apply(a:Action){
    check(a.kind!=='pin')
    return commit(a)
  }
  function commit(a:Action){
    dismissReview()
    const updated=reducePhone(state(),a)
    const encoded=JSON.stringify(updated)
    const result=db.runSync('UPDATE phone SET body=? WHERE profile=? AND body=?',encoded,profile,body)
    if(result.changes!==1)throw Error('Local session changed')
    body=encoded
    if(a.kind==='save')return {profile,role:updated.role,revision:updated.revision,mode:a.mode,scope:'phone' as const}
  }
  // The durable proposal is the existing role-scoped edit draft. A screen
  // capability exists only in memory and can only replace that local entry.
  let channel:ReturnType<typeof reviewChannel>|undefined
  let receipt:ReturnType<typeof apply>
  let pending:{intent:Pin,handle:string}|undefined
  function dismissReview(){channel=undefined;pending=undefined}
  // A new explicit preview issues an ephemeral handle. No cold-start restore,
  // notification payload, or missing key can reconstruct the live intent.
  function openPin(id:number,revision:number){
    dismissReview()
    try{
      const s=state(),item=s[s.role].items.find(i=>i.id===id)
      if(!item||!binding?.active()||s.revision!==revision||readBody()!==body)return null
      const intent=Object.freeze({profile,role:s.role,id,revision,pinned:!item.pinned,text:item.text})
      const handle=binding.nonce()
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(handle))return null
      binding.store(handle)
      if(binding.read()!==handle||!binding.active())return null
      pending={intent,handle}
      return intent
    }catch{return null}
  }
  function confirmPin(input:unknown){
    const live=pending
    dismissReview()
    if(!live||input!==live.intent||!binding)return null
    const {role,id,revision,pinned}=live.intent
    try{
      if(binding.read()!==live.handle||!binding.active())return null
      const s=state()
      if(s.role!==role||s.revision!==revision||readBody()!==body)return null
      commit({kind:'pin',id})
      if(readBody()!==body||state()[role].items.find(i=>i.id===id)?.pinned!==pinned)return null
      return Object.freeze({scope:'phone' as const,profile,role,id,pinned,revision:revision+1})
    }catch{return null}
  }
  function current(){
    if(readBody()!==body)return null
    const s=state(),thread=s[s.role]
    const item=thread.items.find(entry=>entry.id===thread.editing)
    const summary=thread.draft.trim()
    if(!item||!summary||item.text===summary)return null
    if(item.mode==='sar')balance(summary)
    return {device:profile,epoch:1,request:s.role+'-'+item.id,revision:s.revision,summary}
  }
  function openReview(){
    dismissReview()
    channel=reviewChannel(current,()=>{
      const s=state(),thread=s[s.role]
      const item=thread.items.find(entry=>entry.id===thread.editing)
      if(!item)return false
      receipt=apply({kind:'save',mode:item.mode})
      return !!receipt
    })
    return channel.open()
  }
  function confirmEdit(input:unknown){
    const live=channel
    dismissReview()
    receipt=undefined
    if(!live?.confirm(input))return null
    return receipt??null
  }
  function reload(){
    dismissReview()
    body=readBody()
    return state()
  }
  return {state,apply,reload,openReview,dismissReview,confirmEdit,openPin,confirmPin}
}

type Review=Readonly<{device:string,epoch:number,request:string,revision:number,summary:string}>
// Only an authenticated coordinator may supply these ports. current() returns null
// offline, when a key is unavailable or after revocation. consume() must atomically
// match the exact revision and consume once at the owner. Never queue on failure.
export function reviewChannel(current:()=>Review|null,consume:(review:Review)=>boolean){
  let active:Review|null=null
  function read(){
    const r=current()
    if(!r||!r.device||!r.request||!Number.isSafeInteger(r.epoch)||r.epoch<1||
       !Number.isSafeInteger(r.revision)||r.revision<1||!validText(r.summary)||!r.summary.trim())return null
    return Object.freeze({device:r.device,epoch:r.epoch,request:r.request,revision:r.revision,summary:r.summary})
  }
  return {
    open(){
      active=null
      active=read()
      return active
    },
    confirm(input:unknown){
      const review=active
      active=null
      if(!review||input!==review)return false
      const latest=read()
      return !!latest&&latest.device===review.device&&latest.epoch===review.epoch&&
        latest.request===review.request&&latest.revision===review.revision&&
        latest.summary===review.summary&&consume(review)===true
    }
  }
}
