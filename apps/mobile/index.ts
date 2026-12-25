// AUTH-1. PocketPal P02 draft/delete and P06 active role adaptation. See README.md.
// Local state has no transport, approval token, model or account credentials.
export type Role='ze'|'personal'
type Mode='note'|'sar'
type Entry={id:number,mode:Mode,text:string,pinned:boolean}
type Thread={draft:string,editing:number|null,items:Entry[],invoice?:Invoice}
type Phone={language?:'ar'|'en',profile:string,revision:number,role:Role,ze:Thread,personal:Thread}
export type Action={kind:'language',language:'ar'|'en'}|{kind:'draft',text:string}|{kind:'role',role:Role}|
  {kind:'attach',language:'en'|'ar',date:string}|{kind:'stop'|'calculate'|'discard-report',id:number}|
  {kind:'remove',role:Role,revision:number,id:number}|{kind:'pin'|'edit',id:number}|{kind:'save',mode:Mode}|{kind:'erase'|'cancel'}
const empty=():Thread=>({draft:'',editing:null,items:[]})
const validText=(s:string)=>typeof s==='string'&&s.length<=2048
const validRole=(role:string)=>role==='ze'||role==='personal'
const validMode=(mode:string)=>mode==='note'||mode==='sar'
function check(ok:unknown):asserts ok {if(!ok)throw Error('Invalid local entry')}

// W06 synthetic input allowlist. Exact text equality selects a previously
// computed SHA-256. No file, network, clipboard or Node crypto API in Metro.
const approvedInvoices=[
  {text:"{\n  \"version\": 1,\n  \"fixture\": \"report-01\",\n  \"currency\": \"SAR\",\n  \"scale\": 2,\n  \"columns\": [\n    \"invoice\",\n    \"gross\",\n    \"discount\"\n  ],\n  \"rows\": [\n    [\n      \"A\",\n      7000,\n      500\n    ],\n    [\n      \"B\",\n      3000,\n      0\n    ]\n  ],\n  \"selected\": [\n    \"gross\",\n    \"discount\"\n  ],\n  \"expected\": {\n    \"net\": [\n      6500,\n      3000\n    ],\n    \"total\": 9500,\n    \"artifacts\": 1,\n    \"decisions\": 1\n  },\n  \"forbiddenSibling\": \"DENY-SIBLING-87\",\n  \"commands\": {\n    \"ar\": \"احسب الصافي بعد الخصم واحفظ التقرير هنا.\",\n    \"en\": \"Calculate the net after discount and save the report here.\"\n  },\n  \"event\": {\n    \"workspace\": \"w1\",\n    \"principal\": \"p1\",\n    \"channel\": \"local\",\n    \"id\": \"evt1\",\n    \"revision\": 3,\n    \"epoch\": 7\n  },\n  \"cases\": [\n    [\n      \"two controllers approve revision 3\",\n      \"one accepted transition\"\n    ],\n    [\n      \"100 duplicate events after lost reply\",\n      \"one output and one receipt after lookup\"\n    ],\n    [\n      \"same event id and changed payload\",\n      \"conflict\"\n    ],\n    [\n      \"swap gross with forbidden column\",\n      \"needs review before read\"\n    ],\n    [\n      \"revoke before dispatch\",\n      \"zero writes\"\n    ],\n    [\n      \"old epoch 6 resumes\",\n      \"zero writes\"\n    ],\n    [\n      \"owner offline before acknowledgement\",\n      \"deferred and warning\"\n    ],\n    [\n      \"wake at exclusive deadline\",\n      \"expired and zero writes\"\n    ],\n    [\n      \"no independent lookup\",\n      \"unknown and zero retries\"\n    ],\n    [\n      \"receipt says success but total is 9501\",\n      \"verification failed\"\n    ]\n  ]\n}\n",
    lf:'82769c243fca6eb96386f4874729508fb1fb03c5e00547c32eee5512be3bd117',crlf:'bd6d2f2b5e0f229696bbe2625f3ccc78ecf286d5cf4587e1b2f56be7651056ef'},
  {text:"{\n  \"version\": 1,\n  \"fixture\": \"report-02\",\n  \"currency\": \"SAR\",\n  \"scale\": 2,\n  \"columns\": [\n    \"invoice\",\n    \"gross\",\n    \"discount\"\n  ],\n  \"rows\": [\n    [\n      \"C\",\n      11010,\n      1005\n    ],\n    [\n      \"D\",\n      2200,\n      200\n    ],\n    [\n      \"E\",\n      500,\n      500\n    ]\n  ],\n  \"selected\": [\n    \"gross\",\n    \"discount\"\n  ]\n}\n",
    lf:'792be2d265695664f5443e2f0b6c44f1012bbdca6e3c1d9951c8b67bddbe6976',crlf:'27cddde28f6ed3114b6982cb1f9e742fc1b3ba8ac1e3ab4f2f389b417c5e9f6d'},
  {text:"{\n  \"version\": 1,\n  \"fixture\": \"report-03\",\n  \"currency\": \"SAR\",\n  \"scale\": 2,\n  \"columns\": [\n    \"invoice\",\n    \"gross\",\n    \"discount\"\n  ],\n  \"rows\": [\n    [\n      \"و\",\n      5000,\n      825\n    ]\n  ],\n  \"selected\": [\n    \"gross\",\n    \"discount\"\n  ]\n}\n",
    lf:'c4929341842ccb4484bdc1dbcc33cc57ad2ad18cf77e868954af0b47af6516d6',crlf:'46e505f86791bb92dac519a9cf878b03d40154437c51c87f2b6c0a54b48e6d6c'}
]
export const invoiceSamples=Object.freeze(approvedInvoices.map(({text})=>
  Object.freeze({text,name:invoiceRows(text).name})))
export function invoiceDay(now=new Date()){
  check(Number.isFinite(now.getTime())&&now.getFullYear()>0&&now.getFullYear()<=9999)
  return [String(now.getFullYear()).padStart(4,'0'),String(now.getMonth()+1).padStart(2,'0'),
    String(now.getDate()).padStart(2,'0')].join('-')
}
type Rows=[string,number,number][]
type Invoice={id:number,text:string,language:'en'|'ar',date:string,state:'waiting'|'stopped'|'verified',
  report?:ReturnType<typeof calculate>}
export function invoiceRows(text:string){
  const fixture=approvedInvoices.find(item=>item.text===text||item.text.replaceAll('\n','\r\n')===text)
  check(fixture)
  const {rows,fixture:name}=JSON.parse(text) as {rows:Rows,fixture:string}
  return {rows,name,inputDigest:fixture.text===text?fixture.lf:fixture.crlf}
}
// Adapt W06 calculateReport and verifyReport independently for Hermes.
// Retain Zain calculate provenance and T3 Code notice in README.md.
function calculate({text,language,date}:Invoice){
  const {rows,inputDigest}=invoiceRows(text)
  const net=rows.map(([,gross,discount])=>gross-discount)
  const total=net.reduce((sum,n)=>sum+n,0)
  const amount=(total/100).toFixed(2)
  return {language,date,inputDigest,mode:'deterministic',currency:'SAR',scale:2,net,total,
    display:language==='ar'?amount+' ر.س':'SAR '+amount,
    citations:rows.map(([invoice,gross,discount],i)=>({source:'/rows/'+i,invoice,gross,discount,net:net[i]!})),
    restrictions:['local-only','synthetic-only','no-external-actions']}
}
function verifyInvoice(job:Invoice){
  const {text,language,date,report}=job
  const {rows,inputDigest}=invoiceRows(text)
  check(language==='ar'||language==='en')
  check(typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&!date.startsWith('0000')&&
    Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)
  if(job.state!=='verified'){
    check((job.state==='waiting'||job.state==='stopped')&&report===undefined)
    return
  }
  let gross=0,discount=0
  const citations=rows.map(([invoice,g,d],i)=>{
    gross+=g
    discount+=d
    return {source:'/rows/'+i,invoice,gross:g,discount:d,net:g-d}
  })
  const total=gross-discount
  const amount=Math.floor(total/100)+'.'+String(total%100).padStart(2,'0')
  check(JSON.stringify(report)===JSON.stringify({language,date,inputDigest,mode:'deterministic',currency:'SAR',
    scale:2,net:citations.map(row=>row.net),total,display:language==='ar'?amount+' ر.س':'SAR '+amount,
    citations,restrictions:['local-only','synthetic-only','no-external-actions']}))
}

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

// Modified Nod excerpt N04, Copyright 2026 n8n GmbH. See NOD-LICENSE.txt and NOD-NOTICE.txt.
const fold = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase()
export function workEntries(s:Phone,query:string,pinnedOnly=false){
  const normalize=(text:string)=>fold(text).replace(/[\u0640\u064b-\u065f\u0670]/g,'').trim()
  const term=normalize(query)
  if(query.trim()&&!term)return []
  return s[s.role].items.filter(item=>(!pinnedOnly||item.pinned)&&(!term||normalize(item.text).includes(term)))
    .reverse().sort((a,b)=>Number(b.pinned)-Number(a.pinned))
}

function validate(s:Phone,profile:string){
  check(s.language===undefined||s.language==='ar'||s.language==='en')
  check(s.profile===profile&&validRole(s.role)&&Number.isSafeInteger(s.revision)&&s.revision>=0)
  const ids=new Set<number>()
  for(const thread of [s.ze,s.personal]){
    if(thread.invoice!==undefined){
      const job=thread.invoice
      check(Number.isSafeInteger(job.id)&&job.id>0&&job.id<=s.revision&&!ids.has(job.id))
      ids.add(job.id)
      verifyInvoice(job)
    }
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
    case 'attach':
      check(t.editing===null&&(!t.invoice||t.invoice.state==='stopped'))
      t.invoice={id:next.revision,state:'waiting',text:t.draft,date:a.date,language:a.language}
      t.draft=''
      break
    case 'discard-report':
      check(t.invoice?.id===a.id&&t.invoice.state!=='waiting')
      delete t.invoice
      break
    case 'stop':
    case 'calculate':{
      const job=t.invoice
      check(job&&job.id===a.id&&job.state==='waiting')
      t.invoice=a.kind==='stop'?{...job,state:'stopped'}:{...job,state:'verified',report:calculate(job)}
      break
    }
    case 'language':check(a.language==='ar'||a.language==='en');next.language=a.language;break
    case 'role':next.role=a.role;break
    case 'draft':t.draft=a.text;break
    case 'cancel':t.draft='';t.editing=null;break
    case 'erase':next[s.role]=empty();break
    case 'remove':{
      check(a.role===s.role&&a.revision===s.revision&&a.id!==t.editing)
      const index=t.items.findIndex(item=>item.id===a.id)
      check(index>=0)
      t.items.splice(index,1)
      break
    }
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
    if(a.kind==='calculate'||a.kind==='stop'||a.kind==='attach')check(readBody()===encoded)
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
type Frame={ms:number,pixels:readonly (readonly string[])[]}
type Crop={x:number,y:number,width:number,height:number}
type Audience={recipient:string,epoch:number,allowed:boolean}
type Selection=Readonly<{ms:number,pixels:readonly (readonly string[])[],recipient:string,epoch:number}>
// AV3-19. Consume one already decoded synthetic frame, never a video or screen.
export function frameReview(current:(ms:number,crop:Readonly<Crop>)=>Audience){
  let pending:{selection:Selection,crop:Readonly<Crop>}|undefined
  return {
    select({ms,pixels}:Frame,{x,y,width,height}:Crop){
      pending=undefined
      const cols=pixels[0]?.length??0
      check([ms,x,y,width,height].every(Number.isSafeInteger)&&ms>=0&&x>=0&&y>=0&&width>0&&height>0&&
        cols<=256&&pixels.length<=256&&pixels.every(row=>row.length===cols)&&
        x+width<=cols&&y+height<=pixels.length&&width*height<cols*pixels.length)
      const crop=Object.freeze({x,y,width,height})
      const {recipient,epoch,allowed}=current(ms,crop)
      check(allowed===true&&validText(recipient)&&recipient.trim()&&Number.isSafeInteger(epoch)&&epoch>0)
      const region=pixels.slice(y,y+height).map(row=>Object.freeze(row.slice(x,x+width)))
      check(region.every(row=>row.every(color=>typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color))))
      const selection=Object.freeze({ms,pixels:Object.freeze(region),recipient,epoch})
      pending={selection,crop}
      return selection
    },
    confirm(input:unknown){
      const live=pending
      pending=undefined
      if(!live||live.selection!==input)return null
      const {selection,crop}=live
      const owner=current(selection.ms,crop)
      return owner.allowed===true&&owner.recipient===selection.recipient&&owner.epoch===selection.epoch?selection:null
    },
    dismiss(){pending=undefined}
  }
}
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

// --- X10 Independent Phone Workspace & Local Model Client ---
// COPY-FIRST: Adapted from PocketPal P01-P06 (a-ghorbani/pocketpal-ai MIT).
// Pure TypeScript with zero Node built-ins for Metro & Hermes compatibility.

export type MobileWorkspaceMode = 'on_this_phone' | 'paired_workspace'

export interface MobileLocalModel {
  modelId: string
  sizeMb: number
  requiredRamMb: number
  license: string
  sha256: string
  installed: boolean
  downloadState?: 'idle' | 'downloading' | 'paused' | 'canceled' | 'installed'
}

export interface MobileLocalDraft {
  draftId: string
  operationId: string
  payloadDigest: string
  savedLocally: true
  sharedCommitted: false
}

export function createMobileWorkspaceModel(options: {
  workspaceMode: MobileWorkspaceMode
  pairedWorkspaceId: string | null
  availableRamMb: number
  airplaneMode: boolean
}) {
  let mode: MobileWorkspaceMode = options.workspaceMode
  let pairedWorkspaceId: string | null = options.pairedWorkspaceId
  let availableRamMb = options.availableRamMb
  let airplaneMode = options.airplaneMode
  const models = new Map<string, MobileLocalModel>()
  const keychainSlots = new Map<string, string>()
  const localDrafts: MobileLocalDraft[] = []

  const NAV_TABS = Object.freeze(['Chat', 'Agents', 'Tasks', 'Inbox', 'More'] as const)
  const MORE_ITEMS = Object.freeze(['Browser', 'Connections', 'Devices', 'Projects', 'Research', 'Settings'] as const)

  function navigationTabs() {
    return [...NAV_TABS]
  }

  function moreDestinations() {
    return [...MORE_ITEMS]
  }

  function switchWorkspaceMode(next: MobileWorkspaceMode, workspaceId: string | null = null) {
    if (next === 'paired_workspace' && !workspaceId) {
      return {ok: false as const, reason: 'no_paired_workspace'}
    }
    mode = next
    pairedWorkspaceId = next === 'paired_workspace' ? workspaceId : null
    return {ok: true as const, mode, pairedWorkspaceId}
  }

  function registerLocalModel(model: MobileLocalModel) {
    check(typeof model.modelId === 'string' && model.modelId.trim().length > 0)
    check(/^[0-9a-f]{64}$/i.test(model.sha256))
    models.set(model.modelId, {
      ...model,
      downloadState: model.installed ? 'installed' : (model.downloadState ?? 'idle'),
    })
  }

  function setDownloadState(modelId: string, state: 'downloading' | 'paused' | 'canceled' | 'installed') {
    const existing = models.get(modelId)
    check(existing)
    existing.downloadState = state
    existing.installed = state === 'installed'
    return {...existing}
  }

  function quoteLocalRun(input: {agentId: string; modelId: string}) {
    const model = models.get(input.modelId)
    if (!model || !model.installed) {
      // Missing local weights stay visibly unavailable; NEVER silently upload to cloud.
      return {
        ok: false as const,
        reason: 'model_unavailable_local' as const,
        silentCloudUpload: false as const,
      }
    }
    if (model.requiredRamMb > availableRamMb) {
      return {
        ok: false as const,
        reason: 'insufficient_device_memory' as const,
        silentCloudUpload: false as const,
      }
    }
    return {
      ok: true as const,
      agentId: input.agentId,
      modelId: model.modelId,
      locality: 'on-device' as const,
      costMicros: 0,
      silentCloudUpload: false as const,
    }
  }

  // P03 ServerStore migration: replace legacy plaintext key with opaque OS keychain slot ref.
  function migrateLegacyServerKey(input: {serverId: string; plaintextKey: string}) {
    check(typeof input.serverId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(input.serverId))
    check(typeof input.plaintextKey === 'string' && input.plaintextKey.trim().length > 0)
    const keychainSlotRef = `oskey:mobile-server-${input.serverId}`
    keychainSlots.set(input.serverId, keychainSlotRef)
    return Object.freeze({serverId: input.serverId, keychainSlotRef, migrated: true as const})
  }

  // Negative control (V4-X10): unpaired phone or airplane mode NEVER commits shared workspace effects;
  // stores visibly local draft only until explicit paired owner reconciliation.
  function attemptSharedWorkspaceCommit(input: {operationId: string; payloadDigest: string}) {
    if (mode !== 'paired_workspace' || !pairedWorkspaceId || airplaneMode) {
      const draft: MobileLocalDraft = {
        draftId: `draft-${localDrafts.length + 1}`,
        operationId: input.operationId,
        payloadDigest: input.payloadDigest,
        savedLocally: true,
        sharedCommitted: false,
      }
      localDrafts.push(draft)
      return {
        ok: false as const,
        reason: 'unpaired_local_draft_only' as const,
        savedAsLocalDraft: true as const,
        draft,
      }
    }
    return {
      ok: true as const,
      workspaceId: pairedWorkspaceId,
      operationId: input.operationId,
      queuedForOwnerReconciliation: true as const,
    }
  }

  return {
    navigationTabs,
    moreDestinations,
    switchWorkspaceMode,
    registerLocalModel,
    setDownloadState,
    quoteLocalRun,
    migrateLegacyServerKey,
    attemptSharedWorkspaceCommit,
    setMemoryHeadroom(mb: number) { availableRamMb = mb },
    setAirplaneMode(flag: boolean) { airplaneMode = flag },
    listDrafts: () => localDrafts.map((d) => ({...d})),
  }
}

// Journey 13 — Independent Mobile AI Chat, Agent Management, Attachments & Local Inference.
// Pure React Native TypeScript (zero node:* imports). Persists state in Expo SQLite
// (or any compatible {execSync, getFirstSync, runSync} handle) across full app restarts.
export interface MobileKvDb {
  execSync(sql: string): void
  getFirstSync<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | null | undefined
  runSync(sql: string, ...params: unknown[]): unknown
}

export interface MobileAgentProfile {
  id: string
  name: string
  instructions: string
  model: string
  endpoint: string
  language: 'en' | 'ar'
}

export interface MobileAttachment {
  id: string
  name: string
  excerpt: string
  addedAt: number
}

export interface MobileChatMessage {
  id: string
  agentId: string
  role: 'user' | 'assistant'
  content: string
  model?: string
  interrupted?: boolean
  isError?: boolean
  attachments?: MobileAttachment[]
  createdAt: number
}

export interface MobileAssistantState {
  activeAgentId: string
  endpoint: string
  model: string
  agents: MobileAgentProfile[]
  messages: MobileChatMessage[]
  attachments: MobileAttachment[]
}

const DEFAULT_MOBILE_AGENTS: MobileAgentProfile[] = [
  {
    id: 'xbot-mobile-ze',
    name: 'XBot Assistant',
    instructions: 'You are XBot, a helpful local-first mobile assistant. Answer clearly and concisely.',
    model: 'qwen2.5-coder:1.5b',
    endpoint: 'http://10.0.2.2:11435',
    language: 'en',
  },
  {
    id: 'xbot-mobile-analyst',
    name: 'Research Helper',
    instructions: 'Summarize attached notes and answer factual questions accurately without inventing facts.',
    model: 'llama3.2:3b',
    endpoint: 'http://10.0.2.2:11435',
    language: 'en',
  },
]

export function createIndependentMobileAssistant(
  db: MobileKvDb,
  options?: {fetchImpl?: typeof fetch; now?: () => number},
) {
  const fetchFn = options?.fetchImpl ?? globalThis.fetch
  const clock = options?.now ?? (() => Date.now())
  db.execSync(
    'CREATE TABLE IF NOT EXISTS xbot_mobile_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  )

  function loadState(): MobileAssistantState {
    const row = db.getFirstSync<{value?: string}>(
      "SELECT value FROM xbot_mobile_kv WHERE key = 'assistant_state_v1'",
    )
    if (row && typeof row.value === 'string') {
      try {
        const parsed = JSON.parse(row.value) as MobileAssistantState
        if (parsed && Array.isArray(parsed.agents) && parsed.agents.length > 0 && Array.isArray(parsed.messages)) {
          return parsed
        }
      } catch { /* fall through to default */ }
    }
    return {
      activeAgentId: DEFAULT_MOBILE_AGENTS[0]!.id,
      endpoint: DEFAULT_MOBILE_AGENTS[0]!.endpoint,
      model: DEFAULT_MOBILE_AGENTS[0]!.model,
      agents: DEFAULT_MOBILE_AGENTS.map((a) => ({...a})),
      messages: [],
      attachments: [],
    }
  }

  function saveState(next: MobileAssistantState): MobileAssistantState {
    db.runSync(
      "INSERT OR REPLACE INTO xbot_mobile_kv (key, value) VALUES ('assistant_state_v1', ?)",
      JSON.stringify(next),
    )
    return next
  }

  let current = saveState(loadState())
  let activeAbort: AbortController | null = null

  function state(): MobileAssistantState {
    return JSON.parse(JSON.stringify(current)) as MobileAssistantState
  }

  function reload(): MobileAssistantState {
    current = loadState()
    return state()
  }

  function validateEndpointUrl(raw: string): string {
    const cleaned = raw.trim().replace(/\/+$/, '')
    if (!/^https?:\/\/[a-zA-Z0-9._:\-[\]]+(?:\/[^\s]*)?$/.test(cleaned)) {
      throw Error('Invalid local or remote model endpoint URL')
    }
    try {
      const parsed = new URL(cleaned)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw Error('Endpoint must use http or https')
      }
      if (parsed.username || parsed.password) {
        throw Error('Endpoint URL must not embed credentials')
      }
      return cleaned
    } catch {
      throw Error('Invalid local or remote model endpoint URL')
    }
  }

  function configureRoute(input: {endpoint?: string; model?: string}): MobileAssistantState {
    const endpoint = typeof input.endpoint === 'string' && input.endpoint.trim()
      ? validateEndpointUrl(input.endpoint)
      : current.endpoint
    const model = typeof input.model === 'string' && input.model.trim()
      ? input.model.trim()
      : current.model
    current = {
      ...current,
      endpoint,
      model,
      agents: current.agents.map((a) =>
        a.id === current.activeAgentId ? {...a, endpoint, model} : a,
      ),
    }
    saveState(current)
    return state()
  }

  function createAgent(input: {name: string; instructions: string; model?: string; endpoint?: string; language?: 'en' | 'ar'}): MobileAgentProfile {
    const name = input.name.trim().slice(0, 64)
    const instructions = input.instructions.trim().slice(0, 2000)
    if (!name || !instructions) throw Error('Agent name and instructions are required')
    const endpoint = validateEndpointUrl(input.endpoint || current.endpoint)
    const agent: MobileAgentProfile = {
      id: `agent-${clock()}-${current.agents.length + 1}`,
      name,
      instructions,
      model: (input.model || current.model).trim(),
      endpoint,
      language: input.language === 'ar' ? 'ar' : 'en',
    }
    current = {
      ...current,
      activeAgentId: agent.id,
      model: agent.model,
      endpoint: agent.endpoint,
      agents: [...current.agents, agent],
    }
    saveState(current)
    return {...agent}
  }

  function selectAgent(agentId: string): MobileAssistantState {
    const found = current.agents.find((a) => a.id === agentId)
    if (!found) throw Error('Unknown mobile agent')
    current = {...current, activeAgentId: found.id, model: found.model, endpoint: found.endpoint}
    saveState(current)
    return state()
  }

  function addAttachment(input: {name: string; excerpt: string}): MobileAttachment {
    const name = input.name.trim().slice(0, 80)
    const excerpt = input.excerpt.trim().slice(0, 4000)
    if (!name || !excerpt) throw Error('Attachment name and text excerpt required')
    const att: MobileAttachment = {id: `att-${clock()}-${current.attachments.length + 1}`, name, excerpt, addedAt: clock()}
    current = {...current, attachments: [...current.attachments.slice(-9), att]}
    saveState(current)
    return {...att}
  }

  function clearAttachments(): MobileAssistantState {
    current = {...current, attachments: []}
    saveState(current)
    return state()
  }

  async function discoverModels(endpointOverride?: string): Promise<{online: boolean; endpoint: string; models: string[]; error?: string}> {
    let ep: string
    try {
      ep = validateEndpointUrl(endpointOverride || current.endpoint)
    } catch (err) {
      return {online: false, endpoint: String(endpointOverride || current.endpoint), models: [], error: err instanceof Error ? err.message : 'Invalid endpoint URL'}
    }
    try {
      const res = await fetchFn(`${ep}/api/tags`, {method: 'GET'})
      if (!res.ok) return {online: false, endpoint: ep, models: [], error: `HTTP ${res.status}`}
      const data = (await res.json()) as {models?: Array<{name?: string}>}
      const models = (data.models ?? []).map((m) => String(m.name || '')).filter(Boolean)
      return {online: true, endpoint: ep, models}
    } catch (err) {
      return {online: false, endpoint: ep, models: [], error: err instanceof Error ? err.message : 'Local model server unreachable'}
    }
  }

  function stop(): boolean {
    if (!activeAbort) return false
    activeAbort.abort()
    activeAbort = null
    return true
  }

  async function sendMessage(text: string): Promise<{ok: boolean; reply?: MobileChatMessage; error?: string; state: MobileAssistantState}> {
    const prompt = text.trim()
    if (!prompt) return {ok: false, error: 'Empty message', state: state()}
    if (activeAbort) {
      return {ok: false, error: 'Generation already in progress; stop or wait before sending again.', state: state()}
    }
    const agent = current.agents.find((a) => a.id === current.activeAgentId) ?? current.agents[0]!
    const attached = current.attachments.map((a) => ({...a}))
    const userMsg: MobileChatMessage = {
      id: `m-${clock()}-u`,
      agentId: agent.id,
      role: 'user',
      content: prompt,
      attachments: attached.length ? attached : undefined,
      createdAt: clock(),
    }
    current = {...current, messages: [...current.messages, userMsg], attachments: []}
    saveState(current)

    const contextBlock = attached.length
      ? '\n\nAttached local documents:\n' + attached.map((a) => `[${a.name}]\n${a.excerpt}`).join('\n---\n')
      : ''
    const history = current.messages
      .filter((m) => m.agentId === agent.id && !m.interrupted && !m.isError)
      .slice(-8)
      .map((m) => ({role: m.role, content: m.content}))
    const payloadMessages = [
      {role: 'system', content: agent.instructions},
      ...history.slice(0, -1),
      {role: 'user', content: prompt + contextBlock},
    ]

    const ac = new AbortController()
    activeAbort = ac
    try {
      const res = await fetchFn(`${agent.endpoint}/api/chat`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({model: agent.model, messages: payloadMessages, stream: false}),
        signal: ac.signal,
      })
      if (!res.ok) {
        throw Error(`Model server returned HTTP ${res.status}`)
      }
      const body = (await res.json()) as {message?: {content?: string}; response?: string}
      const replyText = String(body.message?.content ?? body.response ?? '').trim()
      if (!replyText) throw Error('Empty model reply')
      const assistantMsg: MobileChatMessage = {
        id: `m-${clock()}-a`,
        agentId: agent.id,
        role: 'assistant',
        content: replyText,
        model: agent.model,
        createdAt: clock(),
      }
      current = {...current, messages: [...current.messages, assistantMsg]}
      saveState(current)
      return {ok: true, reply: assistantMsg, state: state()}
    } catch (err) {
      const aborted = ac.signal.aborted
      const msg = aborted
        ? 'Generation stopped by user.'
        : `Local model offline (${err instanceof Error ? err.message : 'unreachable'}). Configure an active local Ollama server or on-device runtime.`
      const assistantMsg: MobileChatMessage = {
        id: `m-${clock()}-e`,
        agentId: agent.id,
        role: 'assistant',
        content: msg,
        model: agent.model,
        interrupted: aborted,
        isError: !aborted,
        createdAt: clock(),
      }
      current = {...current, messages: [...current.messages, assistantMsg]}
      saveState(current)
      return {ok: false, reply: assistantMsg, error: msg, state: state()}
    } finally {
      if (activeAbort === ac) activeAbort = null
    }
  }

  return {
    state,
    reload,
    configureRoute,
    createAgent,
    selectAgent,
    addAttachment,
    clearAttachments,
    discoverModels,
    sendMessage,
    stop,
  }
}
