import {createHash, verify, type KeyObject} from 'node:crypto'

interface Item {
  id:string,name:string,version:string,excluded?:'region'|'deleted'|'plan'|'scope'
  aliases?:string[],locale?:string,capability?:string,risk?:string
}
const words=(text:string)=>text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
interface Page {
  snapshot:string,revision:number,binding:string,filter:string,subjectClass:string,serverVersion:string,
  total:number,index:number,cursor:string|null,next:string|null,
  completeCredentials:boolean,source:string,rows:Item[],signature?:string
}
const digest=({signature,...page}:Page)=>createHash('sha256').update(JSON.stringify(page)).digest('hex')
export const statement=(pages:Page[])=>Buffer.from(JSON.stringify(['ZeBot/catalog/v1',pages.map(digest)]))
const context=(p:Page)=>JSON.stringify([p.snapshot,p.revision,p.binding,p.filter,p.subjectClass,p.serverVersion,p.total])
type Snapshot={
  complete:true,snapshot:string,revision:number,eligibleRows:number,eligibleOperationVersions:null,
  rows:Item[],exclusions:{id:string,reason:string}[],
  pages:Page[],digests:string[]
}
export class SignedCensus {
  #key:KeyObject
  #binding:string
  #pending:Page[]=[]
  #good?:Snapshot
  #history=new Set<string>()
  #snapshots=new Set<string>()
  #revoked=false
  #index=new Map<string,Item[]>()
  #active=false
  constructor(key:KeyObject,binding:string){
    if(key.type!=='public'||key.asymmetricKeyType!=='ed25519'||!binding) throw new Error('Invalid issuer or binding')
    this.#key=key
    this.#binding=binding
  }
  get current(){return structuredClone(this.#good)}
  revoke(){
    this.#revoked=true
    this.#pending=[]
    this.#good=undefined
    this.#index.clear()
    this.#history.clear()
    this.#snapshots.clear()
    this.#active=false
  }
  search(query:string,binding:string,snapshot:string,reviewed:ReadonlyMap<string,string>){
    const selected=this.#good
    if(!this.#active || !selected || binding!==this.#binding || snapshot!==selected.snapshot)return []
    const tokens=words(query)
    const candidates=tokens.map(t=>this.#index.get(t)??[]).sort((a,b)=>a.length-b.length)[0]??[]
    const matches=[]
    for(const row of candidates){
      if(row.excluded)continue
      const version=reviewed.get(row.id)
      // Policy lookup may synchronously revoke, suspend or replace this census.
      if(!this.#active || this.#good!==selected)return []
      if(version!==row.version)continue
      if(tokens.length>1){
        const terms=this.#terms(row)
        if(!tokens.every(t=>terms.has(t)))continue
      }
      matches.push({id:row.id,name:row.name,version:row.version,snapshot,binding})
      if(matches.length===20)break
    }
    return matches
  }
  #terms(row:Item){
    return new Set(words([row.name,row.locale,row.capability,row.risk,...(row.aliases??[])].join(' ')))
  }
  resume(pages:Page[]){return this.scan([...this.#pending,...pages])}
  scan(input:Page[]){
    this.#active=false
    this.#pending=[]
    if(this.#revoked)return {complete:false as const,missing:null,reason:'revoked',quarantined:true}
    const pages=structuredClone(input)
    const cursors=new Set<string>()
    const rows=new Map<string,Item>()
    let missing:string|null=null
    const stop=(index:number,reason:string)=>{
      this.#pending=pages.slice(0,index)
      return {complete:false as const,missing,reason,quarantined:true}
    }
    const first=pages[0]
    if(!first)return stop(0,'empty')
    // Only a signed successor for the same enumeration universe can retire rows.
    const prior=this.#good?.pages[0]
    if(!Number.isSafeInteger(first.revision)||first.revision<1||this.#snapshots.has(first.snapshot)||
       (prior&&(first.revision<=prior.revision||first.filter!==prior.filter||first.subjectClass!==prior.subjectClass)))
      return stop(0,'stale revision or changed enumeration scope')
    for(const [index,p] of pages.entries()){
      if(index>=10000||!p||!Array.isArray(p.rows)||p.rows.length>10000||
        p.source!=='raw'||p.completeCredentials!==true||p.binding!==this.#binding||
        ![p.snapshot,p.subjectClass,p.serverVersion,p.filter].every(x=>typeof x==='string'&&x.trim())||
        !Number.isSafeInteger(p.total)||p.total<0||p.total>1_000_000||context(p)!==context(first))
        return stop(index,'incomplete or changed source')
      if(index!==p.index||p.cursor!==missing||
        (p.next!==null&&(typeof p.next!=='string'||!p.next||cursors.has(p.next))))
        return stop(index,'cursor gap or loop')
      for(const item of p.rows){
        if(!item||![item.id,item.name,item.version].every(x=>typeof x==='string'&&x.trim())||
          (item.excluded!==undefined&&!['region','deleted','scope','plan'].includes(item.excluded))||
          (item.aliases!==undefined&&(!Array.isArray(item.aliases)||item.aliases.length>50||item.aliases.some(a=>typeof a!=='string')))||
          [item.locale,item.capability,item.risk].some(x=>x!==undefined&&typeof x!=='string')||
          rows.has(item.id))return stop(index,'invalid or duplicate row')
        rows.set(item.id,item)
      }
      if(rows.size>p.total)return stop(index,'excess rows')
      if(p.next===null){
        if(index!==pages.length-1||rows.size!==p.total||typeof p.signature!=='string'||
          !verify(null,statement(pages),this.#key,Buffer.from(p.signature,'base64')))
          return stop(index,'invalid terminal evidence')
        const exclusions:{id:string,reason:string}[]=[]
        for(const item of rows.values())if(item.excluded)exclusions.push({id:item.id,reason:item.excluded})
        for(const id of this.#history)if(!rows.has(id))exclusions.push({id,reason:'vanished'})
        for(const id of rows.keys())this.#history.add(id)
        this.#pending=[]
        this.#index.clear()
        for(const row of rows.values()){
          if(row.excluded)continue
          for(const term of this.#terms(row)){
            const bucket=this.#index.get(term)
            if(bucket)bucket.push(row)
            else this.#index.set(term,[row])
          }
        }
        this.#snapshots.add(p.snapshot)
        this.#good={complete:true,snapshot:p.snapshot,revision:p.revision,
          eligibleRows:[...rows.values()].filter(r=>!r.excluded).length,eligibleOperationVersions:null,
          rows:[...rows.values()],exclusions,pages,digests:pages.map(digest)}
        this.#active=true
        return this.current!
      }
      missing=p.next
      cursors.add(missing)
    }
    return stop(pages.length,'missing terminal')
  }
}
