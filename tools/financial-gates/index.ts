// W45 disposable evidence reader. AUTH-1 C06 via W25, C42 via W23.
// No payment, brokerage, release or credential interface. See README.md.
import {hash,verify,type KeyObject} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual as same} from 'node:util'
import {journal,timestamp} from '../../labs/wallet/ledger.ts'

const roles=['provider','region','reviewer','owner'] as const
const controls={
  issuer:['tokenization','instrument-link','shared-limits','conditional-reserve','idempotency',
    'release-lookup','challenge-redirect','freeze-status','signed-events','refunds'],
  merchant:['seller-identity','all-in-quote','order-lookup','ticket-readback','refund-terms','disputes'],
  broker:['sandbox','account-eligibility','permissions','two-feeds','limits','loss-stop','kill-switch']
}
type Role=typeof roles[number]
type Scope=Readonly<{workspace:string,profile:string,provider:string,account:string,rail:keyof typeof controls,
  region:string,build:string,binding:string,evidence:string}>
type Claim={role:Role,generation:number,issued:number,expires:number,decision:'approve'|'deny'}
type Envelope={payload:string,signature:string}
type Policy={file:string,scope:Scope,keys:Record<Role,KeyObject>,now:()=>number,
  permit?:(scope:Scope,action:'review'|'read'|'reconcile')=>boolean}
type Archive={revoked:boolean,history:Envelope[]}
function check(ok:unknown):asserts ok{if(!ok)throw Error('Synthetic dossier unavailable')}

function normalize(input:Scope){
  const {workspace,profile,provider,account,rail,region,build,binding,evidence}=input
  const scope=Object.freeze({workspace,profile,provider,account,rail,region,build,binding,evidence})
  check(same(scope,input)&&typeof rail==='string'&&Object.hasOwn(controls,rail))
  check([workspace,profile,provider,account].every(x=>typeof x==='string'&&/^demo-[a-z][a-z0-9_-]{0,39}$/.test(x)&&!/\d{7}/.test(x)))
  check(typeof region==='string'&&/^[A-Z]{2}$/.test(region))
  check([build,binding,evidence].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))
  return scope
}
// Fixture authorities sign the exact returned UTF-8 string independently.
export function statement(subject:Scope,claim:Claim){
  const scope=normalize(subject)
  const {role,generation,issued,expires,decision}=claim
  check(roles.includes(role)&&Number.isSafeInteger(generation)&&generation>0&&
    timestamp(issued)&&timestamp(expires)&&issued<expires&&(decision==='approve'||decision==='deny'))
  const required={provider:controls[scope.rail],region:['jurisdiction','account-eligibility'],
    reviewer:['independent-reconciliation','sandbox-evidence','rollback'],owner:['scope','limits','explicit-review']}
  return JSON.stringify({domain:'ze.synthetic.finance.v1',scope,role,generation,issued,expires,decision,controls:required[role]})
}

export function dossier({file,scope:input,keys,now,permit}:Policy){
  const scope=normalize(input)
  const authorities=roles.map(role=>keys[role])
  const pins=authorities.map(key=>{
    check(key.type==='public'&&key.asymmetricKeyType==='ed25519')
    return key.export({type:'spki',format:'der'}).toString('base64')
  })
  check(new Set(pins).size===roles.length)
  const binding=hash('sha256',JSON.stringify(['ze.synthetic.finance.v1',scope,pins]))
  check(file.length>0&&file!==':memory:')
  const {atomic,close}=journal<Archive>(file,binding,{revoked:false,history:[]},now)
  // Use the same SQLite writer lock as W25, but no clock or permission callback
  // on this one-way path. Keep the old archive flag for existing readers.
  const latch=new DatabaseSync(file,{allowExtension:false})
  try{
    latch.exec(`PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS financial_revocations(binding TEXT PRIMARY KEY) STRICT`)
  }catch(error){latch.close();close();throw error}
  function revoked(archive:Archive){
    return archive.revoked||!!latch.prepare('SELECT 1 FROM financial_revocations WHERE binding=?').get(binding)
  }
  function access(action:Parameters<NonNullable<Policy['permit']>>[1],observe:()=>number){
    let time:number
    try{check(permit?.(scope,action)===true)}finally{time=observe()}
    return time
  }
  // C42 via W23 reopen. Reconstruct every payload against the pinned local
  // scope and required checks before trusting a stored or supplied signature.
  function read(envelope:Envelope){
    const {payload,signature}=envelope
    check(typeof payload==='string'&&Buffer.byteLength(payload)<=4096&&typeof signature==='string'&&
      signature.length===88&&same(envelope,{payload,signature}))
    const claim:Claim=JSON.parse(payload)
    check(statement(scope,claim)===payload)
    const bytes=Buffer.from(signature,'base64')
    check(bytes.toString('base64')===signature&&verify(null,Buffer.from(payload),authorities[roles.indexOf(claim.role)]!,bytes))
    return claim
  }
  function replay(archive:Archive){
    check(typeof archive.revoked==='boolean'&&Array.isArray(archive.history))
    let generation=0
    const approvals=new Map<Role,Claim>()
    for(const row of archive.history){
      const claim=read(row)
      check(claim.generation>=generation)
      if(claim.generation>generation){
        generation=claim.generation
        approvals.clear()
      }
      check(!approvals.has(claim.role))
      approvals.set(claim.role,claim)
    }
    return {generation,approvals}
  }
  const disabled=()=>({state:'disabled' as const,live:false as const,missing:[...roles]})
  return Object.freeze({
    close(){if(latch.isOpen)latch.close();close()},
    record(input:Envelope){
      const row=structuredClone(input)
      atomic((archive,_,observe)=>{
        check(!revoked(archive))
        const claim=read(row)
        const {generation,approvals}=replay(archive)
        check(claim.generation>generation||(claim.generation===generation&&!approvals.has(claim.role)))
        // Keep signed denials and expired replacements. Never fall back to a
        // previously complete generation when a newer one is incomplete.
        check(claim.issued<=access('review',observe))
        archive.history.push(row)
      })
    },
    status(){
      try{
        return atomic((archive,_,observe)=>{
          const {approvals}=replay(archive)
          const time=access('read',observe)
          if(revoked(archive))return {...disabled(),state:'revoked' as const}
          const missing=roles.filter(role=>{
            const claim=approvals.get(role)
            return !claim||claim.decision!=='approve'||time<claim.issued||time>=claim.expires
          })
          return {state:missing.length?'disabled' as const:'synthetic-complete' as const,live:false as const,missing}
        })
      }catch{return disabled()}
    },
    revoke(){
      latch.exec('BEGIN IMMEDIATE')
      try{
        latch.prepare('INSERT OR IGNORE INTO financial_revocations VALUES(?)').run(binding)
        check(latch.prepare("UPDATE simulation SET body=json_set(body,'$.revoked',json('true')) WHERE id=1 AND binding=?")
          .run(binding).changes===1)
        latch.exec('COMMIT')
      }catch(error){if(latch.isTransaction)latch.exec('ROLLBACK');throw error}
    },
    reconcile(){
      return atomic((archive,_,observe)=>{
        replay(archive)
        access('reconcile',observe)
        return {...archive,revoked:revoked(archive)}
      })
    }
  })
}
