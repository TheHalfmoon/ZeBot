// AUTH-1, C60/C61 through W15. See README.md and packages/catalog/NOTICE.nod.
import {hash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {materializeInventory,summarize} from '../../packages/catalog/index.ts'
import {connectorKit,operationIndex} from '../../packages/connector-kit/index.ts'

const pins={
  'feature-parity.csv':'d7906c8cd58e8aad5948e31be90385aeffa911c7e4ca8b865ab6729d69d91d83',
  'nod-direct.csv':'2dec8d9219739f4d3c8f738beda7b143243a826debf17cd32073a9b6b1cb551a',
  'nod-apps.json':'d077d855647335e11e5bbc63dcabee9e8a584877b0c68a8f86353e927b1b647f',
  'composio-public.csv':'cceb400d982c288f4a7da9fb01aa04f4ddc2fc3bb60054806f78f61f748abfad'
}
function check(ok:unknown):asserts ok{if(!ok)throw Error('Pack unavailable')}
const digest=(data:unknown)=>hash('sha256',JSON.stringify(data))
function frozen(name:keyof typeof pins){
  const text=readFileSync(new URL('../../docs/zebot/execution/'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
  check(hash('sha256',text)===pins[name])
  return text
}
// W15 manifest parser restricted to the pinned, single-line FP records.
function csv(name:Exclude<keyof typeof pins,'nod-apps.json'>){
  const [header,...lines]=frozen(name).trimEnd().split('\n')
  const keys=header!.split(',')
  return lines.map(line=>{
    const fields=[...(line+',').matchAll(/(?:"(?:[^"]|"")*"|[^",]*),/g)]
    check(fields.length===keys.length&&fields.map(f=>f[0]).join('')===line+',')
    return Object.fromEntries(fields.map(([field],i)=>[keys[i]!,field.slice(0,-1).replace(/^"|"$/g,'').replaceAll('""','"')]))
  })
}
type Row={id:string,origin:string,kind:string,name:string,contract:string,reason:string}
export function inventory(){
  const {rows,families}=materializeInventory()
  const fp=csv('feature-parity.csv'),direct=csv('nod-direct.csv'),directory=csv('composio-public.csv')
  const records=new Map<string,Row>()
  for(const r of rows.values())records.set(r.id,{id:r.id,origin:r.source,kind:r.kind,name:r.operation,
    contract:digest([r.inventory,r.matrix,r.scopes]),reason:r.reason})
  for(const r of fp){
    const id=r.id!
    check(/^FP-[a-f0-9]{12}$/.test(id)&&!records.has(id))
    records.set(id,{id,origin:r.product!,kind:r.kind!,name:r.behavior!,contract:digest(r),reason:'unverified '+r.kind})
  }
  check(records.size===22446+6766&&rows.size===22446&&direct.length===160&&directory.length===2573)
  const links=[]
  for(const app of JSON.parse(frozen('nod-apps.json'))){
    const match=[...rows.values()].filter(r=>r.source==='R022'&&r.kind==='example'&&r.app===app.app&&
      r.operation===app.contract&&app.source.endsWith('/'+r.inventory.locator))
    check(match.length===1&&direct.some(d=>d.app===app.app&&d.name===app.contract&&d.contract==='True'))
    const related=fp.filter(r=>r.product==='Nod'&&r.dependency!.split(' / ')[0]!.toLowerCase()===app.app&&
      ((r.kind==='definition'&&r.source===app.source)||(r.kind==='tool'&&r.behavior===app.contract)))
    check(related.length===2)
    for(const row of related)links.push({inventory:match[0]!.id,fp:row.id!,contract:app.contractDigest as string})
  }
  return {records,families,links,direct,directory}
}

type Scope={profile:string,account:string,subject:string,organization:string}
type Operation={id:string,contract:string,action:'list'|'draft'|'event'|'discovery',required:string[],scopes:string[]}
type Schema={scope:Scope,version:number,operations:Operation[]}
type Owner={file:string,kit:ReturnType<typeof connectorKit>,scope:Scope,records:ReadonlyMap<string,Row>,
  current:()=>{scope:Scope,digest:string,generation:number,connected:boolean},now:()=>number}
const id=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v)
const keys=(v:object,expected:string)=>Object.keys(v).sort().join(',')===expected
export const resource='zebot://packs/schema'

// One private database per permanently bound synthetic principal. The signed
// W33 data resource contains declarations, never executable tool code.
export function openPack({file,kit,scope:input,current,now,records:source}:Owner){
  const records=new Map(Array.from(source,([id,row])=>[id,Object.freeze({...row})]))
  const scope=structuredClone(input)
  check(keys(scope,'account,organization,profile,subject')&&Object.values(scope).every(id))
  const binding=digest(scope)
  const db=new DatabaseSync(file,{allowExtension:false})
  try{
    db.exec(`PRAGMA synchronous=FULL; PRAGMA locking_mode=EXCLUSIVE;
      CREATE TABLE IF NOT EXISTS owner(id INTEGER PRIMARY KEY,binding TEXT);
      CREATE TABLE IF NOT EXISTS snapshots(version INTEGER PRIMARY KEY,release TEXT,body TEXT);
      CREATE TABLE IF NOT EXISTS sink(event TEXT PRIMARY KEY,operation TEXT,binding TEXT,release TEXT,at INTEGER);`)
    db.prepare('INSERT OR IGNORE INTO owner VALUES(1,?)').run(binding)
    check(db.prepare('SELECT binding FROM owner').get()?.binding===binding)
  }catch(error){db.close();throw error}
  let active:{schema:Schema,release:string,generation:number}|undefined
  let grant:{operation:Operation,ticket:object,cursor:object|null,event?:string}|undefined
  function disconnect(){active=undefined;grant=undefined}
  function valid(){
    const a=active
    try{
      check(kit.search(resource).includes(resource))
      const view=current()
      check(a&&a===active&&db.isOpen&&kit.status()==='installed'&&view.connected===true&&
        view.digest===a.release&&view.generation===a.generation&&digest(view.scope)===binding)
      return a
    }catch(error){disconnect();throw error}
  }
  function refresh(){
    disconnect()
    const view=structuredClone(current())
    check(view.connected===true&&digest(view.scope)===binding&&Number.isSafeInteger(view.generation)&&view.generation>0)
    const body=kit.read(view.digest,resource).contents[0]!.text
    const schema:Schema=JSON.parse(body)
    check(keys(schema,'operations,scope,version')&&digest(schema.scope)===binding&&
      Number.isSafeInteger(schema.version)&&schema.version>0&&Array.isArray(schema.operations)&&schema.operations.length<=100)
    const seen=new Set<string>()
    for(const op of schema.operations){
      check(keys(op,'action,contract,id,required,scopes')&&id(op.id)&&!seen.has(op.id)&&
        typeof op.contract==='string'&&/^[0-9a-f]{64}$/.test(op.contract)&&
        ['list','draft','event','discovery'].includes(op.action)&&
        [op.required,op.scopes].every(a=>Array.isArray(a)&&a.every(id)&&new Set(a).size===a.length))
      seen.add(op.id)
    }
    const prior=db.prepare('SELECT * FROM snapshots ORDER BY version DESC LIMIT 1').get()
    check(!prior||schema.version>Number(prior.version)||(prior.body===body&&prior.release===view.digest))
    const before:Schema|undefined=prior?JSON.parse(String(prior.body)):undefined
    db.prepare('INSERT OR IGNORE INTO snapshots VALUES(?,?,?)').run(schema.version,view.digest,body)
    active={schema,release:view.digest,generation:view.generation}
    valid()
    return structuredClone({before,after:schema})
  }
  function checked(ticket:unknown){
    const a=valid(),g=grant
    check(g&&ticket===g.ticket)
    try{
      const body=kit.read(a.release,resource).contents[0]!.text
      check(valid()===a&&grant===g&&digest(JSON.parse(body))===digest(a.schema))
    }catch(error){disconnect();throw error}
    return g
  }
  return Object.freeze({
    refresh,disconnect,
    matrix(){
      const a=active?valid():undefined
      const exported=new Map(a?.schema.operations.map(op=>[op.id,op]))
      const cells=Array.from(records.values(),row=>{
        const op=exported.get(row.id)
        exported.delete(row.id)
        const reason=!a?'disconnected':!op?row.reason:op.contract!==row.contract?'drifted':
          op.action==='discovery'?'discovery only':op.required.length||op.scopes.length!==1||
          op.scopes[0]!==op.action?'unsupported scope or arguments':'synthetic declaration'
        return {id:row.id,origin:row.origin,binding,reason}
      })
      return {cells,unmatched:[...exported.keys()],live:0,sandbox:0}
    },
    search(query:string){
      const a=valid()
      check(typeof query==='string'&&query.trim()&&query.length<=120)
      const terms=query.toLowerCase().split(/\s+/).filter(word=>word!=='my')
      check(terms.some(Boolean))
      return a.schema.operations.flatMap(op=>{
        const row=records.get(op.id)
        if(row&&row.contract===op.contract&&terms.every(word=>row.name.toLowerCase().includes(word)))
          return [{id:op.id,name:row.name,binding,organization:scope.organization,subject:'…'+scope.subject.slice(-2),
            action:op.action,version:a.schema.version}]
        return []
      })
    },
    approve(operation:string,action:Operation['action'],event?:string){
      grant=undefined
      const a=valid()
      const row=records.get(operation)
      check(row&&(action==='list'?event===undefined:id(event)))
      const op=a.schema.operations.find(o=>o.id===operation)
      check(op&&op.contract===row.contract&&op.action===action&&action!=='discovery'&&
        op.required.length===0&&op.scopes.length===1&&op.scopes[0]===action)
      const ticket=Object.freeze({binding,operation:op.id,action,event,release:a.release,generation:a.generation})
      grant={operation:op,ticket,cursor:null,event}
      return ticket
    },
    page(ticket:unknown,cursor:unknown,lookup:()=>string){
      const g=checked(ticket)
      check(g.operation.action==='list'&&g.cursor===cursor)
      grant=undefined
      const a=valid()
      const value=lookup()
      check(valid()===a&&!grant&&typeof value==='string')
      if(cursor===null){g.cursor=Object.freeze({});grant=g}
      return {value,next:cursor===null?g.cursor:null}
    },
    callback(ticket:unknown,event:string){
      const g=checked(ticket)
      check(id(event)&&event===g.event&&['draft','event'].includes(g.operation.action))
      const at=now()
      const a=valid()
      check(grant===g&&Number.isSafeInteger(at)&&at>=0)
      grant=undefined
      // The unique event key belongs to the receiving fixture. It survives
      // reconnect, grant replacement and schema changes. No replay on loss.
      const result=db.prepare('INSERT OR IGNORE INTO sink VALUES(?,?,?,?,?)').run(event,g.operation.id,binding,a.release,at)
      return {binding,operation:g.operation.id,release:a.release,at,committed:result.changes===1}
    },
    receipt(event:string){
      // Offline history still belongs to the original local identity.
      check(id(event)&&digest(current().scope)===binding)
      const row=db.prepare('SELECT binding,operation,release,at FROM sink WHERE event=? AND binding=?').get(event,binding)
      return row?{...row,scope:'local fixture',upstreamRevocation:'unverified'}:null
    },
    close(){disconnect();if(db.isOpen)db.close()}
  })
}
export {summarize,operationIndex}
