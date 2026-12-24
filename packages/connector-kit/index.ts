// W33 trusted owner only. One private SQLite file per synthetic account and connector.
// W46 signs exact UTF-8 statements with Node Ed25519. C44 review identity via W07.
import {DatabaseSync} from 'node:sqlite'
import {createPublicKey,hash,sign,verify,type KeyObject} from 'node:crypto'
import {fixture,requireValid,validVersion,type Resource} from './sandbox.ts'
export {operationIndex} from './sandbox.ts'

type Release={body:string,digest:string,signature:string}
type Config={path:string,name:string,profile:string,account:string,publisher:KeyObject,reviewer:KeyObject,
  now:()=>number,permit:(profile:string,account:string,uri:string)=>boolean}

function signed(body:string,key:KeyObject){
  requireValid(key.type==='private'&&key.asymmetricKeyType==='ed25519'&&Buffer.byteLength(body)<=262144)
  return Object.freeze({body,digest:hash('sha256',body),signature:sign(null,Buffer.from(body),key).toString('base64')})
}
export function generate(name:string,version:string,resources:Resource[],publisher:KeyObject){
  return signed(JSON.stringify(fixture(name,version,resources)),publisher)
}
function check({body,digest,signature}:Release,key:KeyObject){
  requireValid(typeof body==='string'&&Buffer.byteLength(body)<=262144&&hash('sha256',body)===digest)
  requireValid(typeof signature==='string'&&signature.length===88)
  const bytes=Buffer.from(signature,'base64')
  requireValid(bytes.toString('base64')===signature&&verify(null,Buffer.from(body),key,bytes))
}
function fingerprint(key:KeyObject){
  return hash('sha256',key.export({type:'spki',format:'der'}))
}

export function connectorKit({path,name,profile,account,publisher,reviewer,now,permit}:Config){
  for(const id of [profile,account,name])requireValid(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(id))
  requireValid(publisher.type==='public'&&reviewer.type==='private'&&
    [publisher,reviewer].every(key=>key.asymmetricKeyType==='ed25519'))
  const local=createPublicKey(reviewer)
  const issuer=fingerprint(publisher)
  requireValid(issuer!==fingerprint(local))
  const scope=JSON.stringify([profile,account,name,issuer,fingerprint(local)])
  const db=new DatabaseSync(path,{allowExtension:false})
  function reviewBody(digest:string){
    return JSON.stringify({purpose:'ze.local.install.v1',profile,account,name,issuer,digest})
  }
  function decode(release:Release){
    check(release,publisher)
    const data=JSON.parse(release.body)
    const manifest=fixture(name,data.version,data.resources)
    requireValid(JSON.stringify(manifest)===release.body)
    return manifest
  }
  type Candidate={release:Release,manifest:ReturnType<typeof decode>}
  let active:Candidate|undefined
  let pending:{candidate:Candidate,ticket:object}|undefined
  let state='empty'
  try{
    db.exec("PRAGMA locking_mode=EXCLUSIVE; PRAGMA synchronous=FULL; BEGIN EXCLUSIVE;"+
      "CREATE TABLE IF NOT EXISTS kit(id INTEGER PRIMARY KEY, scope TEXT, status TEXT, last INTEGER, quota INTEGER);"+
      "CREATE TABLE IF NOT EXISTS installed(seq INTEGER PRIMARY KEY, release TEXT, receipt TEXT);"+
      "CREATE TABLE IF NOT EXISTS blocked(value TEXT PRIMARY KEY); COMMIT")
    db.prepare("INSERT OR IGNORE INTO kit VALUES(1,?,'empty',0,0)").run(scope)
    const row=db.prepare('SELECT * FROM kit WHERE id=1').get()!
    requireValid(row.scope===scope)
    state=String(row.status)
    const saved=db.prepare('SELECT * FROM installed ORDER BY seq DESC LIMIT 1').get()
    if(saved){
      const release:Release=JSON.parse(String(saved.release))
      const receipt:Release=JSON.parse(String(saved.receipt))
      check(receipt,local)
      requireValid(receipt.body===reviewBody(release.digest))
      active={release,manifest:decode(release)}
    }
  }catch(error){db.close();throw error}

  function allowed(candidate:Candidate){
    const {manifest,release}=candidate
    requireValid(!db.prepare('SELECT 1 FROM blocked WHERE value IN (?,?)').get(manifest.version,release.digest))
    if(active){
      const previous=active.manifest.version
      requireValid(validVersion(manifest.version)>validVersion(previous)||release.digest===active.release.digest)
    }
  }
  function update(status:string,write:()=>void){
    pending=undefined
    state='quarantined'
    db.exec('BEGIN IMMEDIATE')
    try{
      write()
      db.prepare('UPDATE kit SET status=? WHERE id=1').run(status)
      db.exec('COMMIT')
      state=status
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  function block(value:string,status:string){
    const matches=(candidate?:Candidate)=>candidate?.manifest.version===value||candidate?.release.digest===value
    const affected=matches(active)
    const keep=affected||matches(pending?.candidate)?undefined:pending
    update(affected?status:state,()=>{db.prepare('INSERT OR IGNORE INTO blocked VALUES(?)').run(value)})
    pending=keep
  }
  function current(){
    requireValid(state==='installed'&&active&&db.isOpen)
    allowed(active)
    return active
  }
  return Object.freeze({
    status:()=>state,
    inspect(input:Release){
      pending=undefined
      try{
        const release=Object.freeze({body:input.body,digest:input.digest,signature:input.signature})
        const manifest=decode(release)
        const candidate={release,manifest}
        allowed(candidate)
        // A retained audit record confers no permissions after the release is disabled.
        const old=state==='installed'&&active?active.manifest.resources.map(r=>r.uri):[]
        const next=manifest.resources.map(r=>r.uri)
        const ticket=Object.freeze({profile,account,name,issuer,version:manifest.version,digest:release.digest,
          added:Object.freeze(next.filter(id=>!old.includes(id))),removed:Object.freeze(old.filter(id=>!next.includes(id))),
          resources:manifest.resources})
        pending={ticket,candidate}
        return ticket
      }catch{
        // A failed re-import must not hide a recorded revocation reason.
        if(!['removed','deleted','withdrawn'].includes(state))update('quarantined',()=>{})
        throw Error('Package quarantined')
      }
    },
    install(ticket:unknown){
      requireValid(pending&&ticket===pending.ticket)
      const {candidate}=pending
      allowed(candidate)
      const receipt=signed(reviewBody(candidate.release.digest),reviewer)
      update('installed',()=>{
        db.prepare('INSERT INTO installed(release,receipt) VALUES(?,?)')
          .run(JSON.stringify(candidate.release),JSON.stringify(receipt))
      })
      active=candidate
      return receipt
    },
    search(query:string){
      requireValid(typeof query==='string'&&query.trim()&&query.length<=120)
      const candidate=current()
      const matches=candidate.manifest.resources.map(r=>r.uri)
        .filter(uri=>uri.includes(query)&&permit(profile,account,uri)===true)
      requireValid(current()===candidate)
      return matches
    },
    read(digest:string,uri:string){
      const candidate=current()
      const row=candidate.manifest.resources.find(r=>r.uri===uri)
      requireValid(row&&candidate.release.digest===digest)
      const time=now()
      requireValid(Number.isSafeInteger(time)&&time>=0&&permit(profile,account,uri)===true&&current()===candidate)
      const result=db.prepare('UPDATE kit SET last=?,quota=CASE WHEN last/1000=?/1000 THEN quota+1 ELSE 1 END '+
        'WHERE last<=? AND (last/1000<>?/1000 OR quota<4)').run(time,BigInt(time),time,BigInt(time))
      if(result.changes!==1)throw Error('Connector limit')
      return {contents:[{...row}]}
    },
    // C69 interface only. The trusted importer supplies deletion rows separately.
    importDeletion(row:{profile:string,account:string,name:string,version:string,status:'deleted'}){
      const {version}=row
      requireValid(row.profile===profile&&row.account===account&&row.name===name&&row.status==='deleted')
      validVersion(version)
      block(version,'deleted')
    },
    withdraw(digest:string){
      requireValid(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest))
      block(digest,'withdrawn')
    },
    remove(){
      requireValid(active&&db.isOpen&&(state==='installed'||state==='quarantined'))
      block(active.release.digest,'removed')
    },
    close(){pending=undefined;active=undefined;state='closed';if(db.isOpen)db.close()}
  })
}
