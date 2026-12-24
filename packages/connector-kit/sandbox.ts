// W13 sources.mjs resource contract. Only static JSON data crosses this boundary.
// No package scripts, executable path, credential, file or network transport.
export type Resource={uri:string,mimeType:'application/json',text:string}
export function requireValid(ok:unknown):asserts ok{if(!ok)throw Error('Connector unavailable')}
export function validVersion(value:string){
  requireValid(typeof value==='string'&&/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(value))
  return value.split('.').reduce((n,x)=>n*1000000n+BigInt(x),0n)
}

// Adapt C60 name and numeric version checks via apps/connections/index.mjs.
// Copyright n8n GmbH. See README.md for the Apache license and NOTICE.
export function fixture(name:string,version:string,resources:Resource[]){
  requireValid(typeof name==='string'&&/^[a-z][a-z0-9-]{0,38}[a-z0-9]$/.test(name)&&!name.includes('--'))
  validVersion(version)
  requireValid(Array.isArray(resources)&&resources.length>0&&resources.length<=50)
  const seen=new Set<string>()
  const entries=resources.map(({uri,mimeType,text})=>{
    requireValid(typeof uri==='string'&&/^zebot:\/\/[a-z0-9-]{1,40}\/[a-z0-9_-]{1,80}$/.test(uri)&&!seen.has(uri))
    requireValid(mimeType==='application/json'&&typeof text==='string'&&Buffer.byteLength(text)<=65536)
    JSON.parse(text)
    seen.add(uri)
    return Object.freeze({uri,mimeType,text})
  })
  return Object.freeze({format:1,name,version,transport:'local-data',operation:'resources/read',resources:Object.freeze(entries)})
}

// Owner-provided synthetic metadata only. The authorization decision is never cached.
export function operationIndex(ids:readonly string[],allowed:(id:string)=>boolean){
  requireValid(ids.length<=250000)
  const sorted=[...ids].sort()
  for(let i=0;i<sorted.length;i++){
    const id=sorted[i]!
    requireValid(typeof id==='string'&&id.length>0&&id.length<=160&&sorted[i-1]!==id)
  }
  return (prefix:string)=>{
    requireValid(typeof prefix==='string'&&prefix.length>0&&prefix.length<=160)
    let low=0,high=sorted.length
    while(low<high){
      const mid=(low+high)>>>1
      if(sorted[mid]!<prefix)low=mid+1
      else high=mid
    }
    const hits:string[]=[]
    for(let i=low;i<sorted.length&&hits.length<20;i++){
      const id=sorted[i]!
      if(!id.startsWith(prefix))break
      if(allowed(id)===true)hits.push(id)
    }
    return hits
  }
}
