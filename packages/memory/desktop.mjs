// Disposable Windows desktop owner only. Nod N03 applyOps (0e04b9c6,
// src/server/memory-ops.ts, 55e8823b81b3a740e8477a6fc4269369c5d6e050)
// stated origin via W12 Memory.save. See PROVENANCE.md and NOD-NOTICE.txt.
// The host supplies the current bot from its own authenticated thread.
// No model commands, implicit extraction or automatic prompt injection.
import {hash,randomUUID} from 'node:crypto'
import {lstatSync,renameSync,mkdirSync,readFileSync,writeFileSync,readdirSync,unlinkSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {basename,isAbsolute,join,resolve} from 'node:path'
import {openOwner} from '../../apps/owner/index.ts'
import {localAnchor} from '../fencing/anchor.ts'
import {openWindowsMemory} from './windows.ts'
import {factsSchema} from './index.ts'

const actor={workspace:'desktop-memory',subject:'desktop-user'}
const grant='desktop-memory-access'
const day=86400000
function deny(){throw Error('Memory unavailable')}
function directory(path){
  const file=lstatSync(path)
  if(!file.isDirectory() || file.isSymbolicLink())deny()
}
function ordinary(path){
  const file=lstatSync(path)
  if(!file.isFile() || file.nlink!==1)deny()
}

// The source identifier is inside the authenticated payload. Encode the
// bot identity with letters only to avoid false card-number matches in W12.
function sourceFor(botId){
  if(typeof botId!=='string'||!/^[\w-]{1,128}$/.test(botId))deny()
  return 'manual-'+hash('sha256',botId).replace(/\d/g,n=>'ghijklmnop'[Number(n)])
}

// The application owns the profile path and keeps this synthetic W46
// comparison database outside it. Never accept either location from IPC.
// This detects restoring the profile alone. Both locations share an OS user.
export function openDesktopMemories(root){
  if(process.platform!=='win32'||typeof root!=='string'||!/^[A-Za-z]:[\\/]/.test(root)||
    root.slice(2).includes(':')||resolve(root)!==root||!basename(root))deny()
  directory(root)
  const path=root+'.memory-head.sqlite'
  const pointer=join(root,'memory.active')
  const present=file=>!!lstatSync(file,{throwIfNoEntry:false})
  const installed=present(pointer)
  if(installed)ordinary(pointer)
  const name=installed?readFileSync(pointer,'utf8'):'memory-v2-'+randomUUID()
  const staged=path+'.'+name
  function checkDb(file,exists){
    if(present(file)!==exists)deny()
    if(exists)ordinary(file)
    for(const suffix of ['-wal','-shm','-journal']){
      if(!present(file+suffix))continue
      if(!exists)deny()
      ordinary(file+suffix)
    }
  }
  if(installed&&/^memory-[a-f0-9-]{36}$/.test(name)){
    checkDb(path,false)
    return openMemories(root)
  }
  if(!/^memory-v2-[a-f0-9-]{36}$/.test(name))deny()
  // Provision an empty profile before publishing its external head. Failed
  // attempts before pointer publication cannot block a new random name.
  if(!installed){
    checkDb(path,false)
    checkDb(staged,false)
    writeFileSync(staged,Buffer.alloc(0),{flag:'wx',mode:0o600,flush:true})
    const pending=localAnchor(staged)
    try{openProfile(join(root,name),true,{scope:'desktop-memory',store:pending}).close()}
    finally{pending.close()}
    // No pointer is visible while SQLite may need its journal to recover.
    checkDb(staged,true)
    if(['-wal','-shm','-journal'].some(suffix=>present(staged+suffix)))deny()
    publish(root,name)
  }
  if(!present(path)){
    // A crash after publishing the pointer can leave only its matching
    // staged DB. Never regenerate a missing head, or move a live WAL.
    checkDb(path,false)
    checkDb(staged,true)
    if(['-wal','-shm','-journal'].some(suffix=>present(staged+suffix)))deny()
    renameSync(staged,path)
  }
  checkDb(path,true)
  const store=localAnchor(path)
  try{
    const profile=openStore(root,{scope:'desktop-memory',store})
    let closed=false
    return {run:profile.run,recoveryFile:profile.recoveryFile,close(){
      if(closed)return
      closed=true
      try{profile.close()}finally{store.close()}
    }}
  }catch(error){store.close();throw error}
}

export function openMemories(root){return openStore(root)}
function publish(root,name){
  const staged=join(root,name+'.ready')
  writeFileSync(staged,name,{flag:'wx',flush:true,mode:0o600})
  // The chat worker holds the exclusive profile lock.
  renameSync(staged,join(root,'memory.active'))
}
function openStore(root,anchor){
  if(process.platform!=='win32'||!isAbsolute(root))deny()
  directory(root)
  // W05 binds its witness to the absolute database path. Publish a
  // pointer only after successful provisioning, never relocate the store.
  const pointer=join(root,'memory.active')
  if(!lstatSync(pointer,{throwIfNoEntry:false})){
    if(anchor)deny()
    const name='memory-'+randomUUID()
    const store=openProfile(join(root,name),true)
    try{
      publish(root,name)
      return store
    }catch(error){store.close();throw error}
  }
  ordinary(pointer)
  const name=readFileSync(pointer,'utf8')
  if(!(anchor?/^memory-v2-[a-f0-9-]{36}$/:/^memory-[a-f0-9-]{36}$/).test(name))deny()
  return openProfile(join(root,name),false,anchor)
}
// The chat worker owns the exclusive profile lock. A missing data file alone
// must not strand the repair picker. Reuse the desktop staged publication
// pattern and validate the existing W12 ledger, key and W46 head first.
function recoverProjection(owner,options,home){
  const {file,ledger,envelope}=options
  const present=path=>!!lstatSync(path,{throwIfNoEntry:false})
  if(options.create||!options.anchor||present(file))return
  ordinary(ledger)
  ordinary(envelope)
  function quiescent(){
    if(present(file)||readdirSync(home).some(name=>/^(facts|ledger)\.sqlite-(wal|shm|journal|mj)/i.test(name)))deny()
  }
  quiescent()
  const staged=join(home,'projection-'+randomUUID()+'.sqlite')
  writeFileSync(staged,Buffer.alloc(0),{flag:'wx',mode:0o600})
  let published=false
  try{
    const db=new DatabaseSync(staged,{allowExtension:false})
    try{db.exec(factsSchema)}finally{db.close()}
    // Never create or import authority during repair. Reopening in existing
    // mode verifies the seal and reconciles expiry against the current ledger.
    openWindowsMemory(owner,{...options,file:staged}).close()
    quiescent()
    ordinary(staged)
    if(['-wal','-shm','-journal'].some(suffix=>present(staged+suffix)))deny()
    renameSync(staged,file)
    published=true
  }finally{
    if(!published&&present(staged))unlinkSync(staged)
  }
}
function openProfile(home,create,anchor){
  const identity=join(home,'profile')
  const data=join(home,'authority'),witnessDirectory=join(home,'proof')
  const database=join(data,'owner.sqlite')
  if(create){
    mkdirSync(home,{mode:0o700})
    mkdirSync(data,{mode:0o700})
    mkdirSync(witnessDirectory,{mode:0o700})
    writeFileSync(identity,randomUUID(),{flag:'wx',mode:0o600,flush:true})
  }
  directory(home)
  directory(data)
  directory(witnessDirectory)
  ordinary(identity)
  if(!create)ordinary(database)
  const profile=readFileSync(identity,'utf8')
  if(!/^[a-f0-9-]{36}$/.test(profile))deny()
  const owner=openOwner({database,witnessDirectory,workspace:actor.workspace,
    ownerKey:profile,profile:'profile-synthetic'})
  let memory,citation,closed=false
  try{
    // Initial provisioning only. Never reissue a missing or revoked grant.
    if(create&&!owner.addGrant({subject:actor.subject,id:grant,scopeRef:'memory',
      device:'desktop',version:1,expires:Number.MAX_SAFE_INTEGER}).ok)deny()
    const options={...actor,profile,create,anchor,now:Date.now,
      file:join(home,'facts.sqlite'),ledger:join(home,'ledger.sqlite'),envelope:join(home,'key.dpapi'),
      grantFor:()=>grant,source:(_,source,page)=>page===1&&source===citation?.source?citation.text:undefined}
    recoverProjection(owner,options,home)
    memory=openWindowsMemory(owner,options)
  }catch(error){owner.close();throw error}

  function list(local){
    if(!owner.memoryAllowed(actor.workspace,actor.subject,grant))deny()
    const items=[]
    const {records,incomplete}=memory.ownerView(actor)
    for(const fact of records){
      const shared=fact.source==='manual-shared'&&fact.kind==='team'
      if(!shared && !(fact.source===local&&fact.kind==='bot'))continue
      items.push({id:fact.id,text:fact.text,scope:shared?'shared':'bot',
        revision:fact.rev,source:'manual',expires:fact.expires})
    }
    return {items,continuity:anchor?'separate':'legacy',...(incomplete?{incomplete:true}:{})}
  }
  function run(command,botId){
    if(closed||!command||typeof command!=='object'||Array.isArray(command))deny()
    const local=sourceFor(botId)
    const {op,id,revision,scope,text,days}=command
    if(op==='clear'){
      // Never expand a stale preview to include newly saved memories.
      const {versions}=command
      if(!['bot','shared'].includes(scope)||!Array.isArray(versions)||!versions.length||
         Object.keys(command).some(k=>!['op','scope','versions'].includes(k)))deny()
      const view=list(local)
      if(view.incomplete)deny()
      const selected=view.items.filter(item=>item.scope===scope)
      if(selected.length!==versions.length||selected.some((item,i)=>
        item.id!==versions[i]?.id||item.revision!==versions[i]?.revision))deny()
      memory.eraseMany(actor,selected.map(({id,revision})=>({id,rev:revision})))
      return list(local)
    }
    if(!['list','add','edit','delete'].includes(op) ||
       Object.keys(command).some(k=>!['op','id','revision','scope','text','days'].includes(k)))deny()
    const visible=list(local)
    if(op==='list')return visible
    const prior=visible.items.find(item=>item.id===id)
    if(op==='add'){
      if(!['bot','shared'].includes(scope)||id!==undefined||revision!==undefined)deny()
    }else if(!prior||prior.revision!==revision||(scope!==undefined&&scope!==prior.scope))deny()
    if(op==='delete'){
      memory.erase(actor,id,revision)
      return list(local)
    }
    if(typeof text!=='string'||!text.trim()||text.length>4096||text.includes('\0') ||
       (days!==undefined&&(!Number.isSafeInteger(days)||days<1||days>365)))deny()
    const shared=(prior?.scope??scope)==='shared'
    const source=shared?'manual-shared':local
    const expires=prior&&days===undefined?prior.expires:Date.now()+(days??30)*day
    // An explicit add/edit is the only source. Keep its verbatim quote in
    // memory for this call alone. W12 validates the quote and secret shapes.
    citation={source,text}
    try{
      memory.save(actor,{source,text,page:1,kind:shared?'team':'bot',expires,consent:true},
        prior?{id,rev:revision}:undefined)
    }finally{citation=undefined}
    return list(local)
  }
  // Trusted file handback only. Never attach sealed rows to run() or
  // send recovery metadata to a model. Same installation, all bot scopes.
  function recoveryFile(data){
    if(closed||!anchor)deny()
    const format='ZeBot.memory-repair.v1',limit=4194304
    if(data===undefined){
      const rows=memory.recoveryRows(actor)
      const encoded=JSON.stringify({format,rows})
      if(Buffer.byteLength(encoded)>limit)deny()
      return {data:encoded}
    }
    if(typeof data!=='string'||!data.length||Buffer.byteLength(data)>limit)deny()
    const parsed=JSON.parse(data)
    if(parsed?.format!==format||Object.keys(parsed).length!==2||!Array.isArray(parsed.rows))deny()
    return {restored:memory.repair(actor,parsed.rows)}
  }
  return {run,recoveryFile,close(){
    if(closed)return
    closed=true
    try{memory.close()}finally{owner.close()}
  }}
}
