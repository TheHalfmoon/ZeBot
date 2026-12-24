import {generateKeyPairSync,hash,sign,verify,type KeyObject} from 'node:crypto'

export function check(ok:unknown):asserts ok {if(!ok)throw Error('Disposable update refused')}
export type Release={body:string,signature:string,manifest:string}
type Request={sequence:number,schema:number,reader:number,minReader:number,expires:number,manifest:string}
export const digest=(data:string|Buffer)=>hash('sha256',data)
function envelope(r:Request){
  const m=JSON.parse(r.manifest)
  return JSON.stringify({channel:'ZeBot/disposable/v1',platform:m.platform,version:m.version,
    digest:digest(r.manifest),sequence:r.sequence,schema:r.schema,reader:r.reader,minReader:r.minReader,expires:r.expires})
}
// Private key is generated here and never accepted from a caller or exported.
export function channel(){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  return {key:publicKey,issue(input:Request):Release{
    const body=envelope(input)
    return Object.freeze({body,manifest:input.manifest,signature:sign(null,Buffer.from(body),privateKey).toString('base64')})
  }}
}
export function inspect(r:Release,key:KeyObject,now:number){
  check(key.type==='public'&&key.asymmetricKeyType==='ed25519'&&Number.isSafeInteger(now)&&now>=0)
  check(typeof r.body==='string'&&r.body.length<=2048&&typeof r.manifest==='string'&&r.manifest.length<=4194304)
  const sig=Buffer.from(r.signature,'base64')
  check(sig.toString('base64')===r.signature&&verify(null,Buffer.from(r.body),key,sig))
  const m=JSON.parse(r.manifest)
  const data=JSON.parse(r.body)
  check(envelope({...data,manifest:r.manifest})===r.body&&m.platform===process.platform+'-'+process.arch)
  check(typeof m.version==='string'&&/^[0-9][a-zA-Z0-9.-]{0,63}$/.test(m.version))
  check(m.sha256&&typeof m.sha256==='object'&&!Array.isArray(m.sha256)&&Object.keys(m.sha256).length>0&&
    Object.values(m.sha256).every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))
  check(Number.isSafeInteger(data.sequence)&&data.sequence>0&&Number.isSafeInteger(data.expires)&&data.expires>now)
  check([data.schema,data.reader,data.minReader].every(x=>x===1||x===2)&&data.reader>=Math.max(data.schema,data.minReader))
  return data as Omit<Request,'manifest'>
}
