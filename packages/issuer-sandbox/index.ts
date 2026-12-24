// AUTH-1 synthetic doubles only. C06 labWallet and M01 via W25. See README.md.
import {DatabaseSync} from 'node:sqlite'
import {createPublicKey,hash,sign,verify,type KeyObject} from 'node:crypto'
import {openWallet,statement} from '../../labs/wallet/index.ts'
import {check,id,subtract,timestamp} from '../../labs/wallet/ledger.ts'

type Wallet=ReturnType<typeof openWallet>
type Config=Parameters<typeof openWallet>[0]
type Terms=Parameters<Wallet['arm']>[0]
type Actor=Parameters<Wallet['submit']>[0]
type Event=Parameters<typeof statement>[0]
type Source='issuer'|'seller'
type RecordRow={event:Event,signature:Uint8Array,eligible:boolean}
const fingerprint=(key:KeyObject)=>hash('sha256',key.export({type:'spki',format:'der'}))
const sellerEvent=(e:Event)=>e.kind==='ticket'||e.kind==='missing'

// A separate SQLite store and Ed25519 signer for each fixture witness.
// Only the fixture driver holds the writing side. No outbound transport.
export function witness(file:string,source:Source,privateKey:KeyObject){
  check(privateKey.type==='private'&&privateKey.asymmetricKeyType==='ed25519')
  const key=createPublicKey(privateKey)
  const db=new DatabaseSync(file,{allowExtension:false})
  const binding=source+'-'+fingerprint(key)
  try{
    db.exec(`PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS witness(id INTEGER PRIMARY KEY,binding TEXT);
      CREATE TABLE IF NOT EXISTS evidence(seq INTEGER PRIMARY KEY,ref TEXT UNIQUE,body TEXT,signature BLOB);
      CREATE TABLE IF NOT EXISTS refund_requests(intent TEXT,ref TEXT,amount INTEGER,after_seq INTEGER,
        PRIMARY KEY(intent,ref)) STRICT;
      CREATE TABLE IF NOT EXISTS requests(intent TEXT PRIMARY KEY,body TEXT);`)
    db.prepare('INSERT OR IGNORE INTO witness VALUES(1,?)').run(binding)
    check(db.prepare('SELECT binding FROM witness WHERE id=1').get()?.binding===binding)
  }catch(error){db.close();throw error}
  function history():RecordRow[]{
    return db.prepare('SELECT seq,body,signature FROM evidence ORDER BY seq').all().map(row=>{
      const event:Event=JSON.parse(String(row.body))
      const signature=row.signature
      check(signature instanceof Uint8Array&&sellerEvent(event)===(source==='seller')&&
        verify(null,statement(event),key,signature))
      const eligible=event.kind!=='refund'||!!db.prepare(
        'SELECT 1 FROM refund_requests WHERE intent=? AND ref=? AND amount=? AND after_seq<?'
      ).get(event.intent,event.refund??null,event.amount,Number(row.seq))
      return {event,signature,eligible}
    })
  }
  function request(intent:string){
    return db.prepare('SELECT body FROM requests WHERE intent=?').get(intent)?.body
  }
  return Object.freeze({
    port:Object.freeze({source,key,history,request,
      registerRefund(intent:string,ref:string,amount:number){
        check(source==='issuer')
        // Serialize the request with evidence publication in the same issuer
        // journal. Replayed IDs keep their original sequence across restart.
        db.prepare(`INSERT INTO refund_requests(intent,ref,amount,after_seq)
          SELECT ?,?,?,COALESCE(MAX(seq),0) FROM evidence`).run(intent,ref,amount)
      },
      receive(intent:string,body:string){
        check(source==='issuer')
        check(db.prepare('INSERT OR IGNORE INTO requests VALUES(?,?)').run(intent,body).changes===1)
      }}),
    publish(input:Event){
      const event=structuredClone(input)
      check(sellerEvent(event)===(source==='seller'))
      const signature=sign(null,statement(event),privateKey)
      const body=JSON.stringify(event)
      const added=db.prepare('INSERT OR IGNORE INTO evidence(ref,body,signature) VALUES(?,?,?)')
        .run(id(event.id),body,signature)
      if(!added.changes)check(db.prepare('SELECT body FROM evidence WHERE ref=?').get(event.id)?.body===body)
      return added.changes===1
    },
    close(){if(db.isOpen)db.close()}
  })
}

type Port=ReturnType<typeof witness>['port']
type Options=Omit<Config,'issuer'|'seller'>&{issuer:Port,seller:Port}
function requestBody(t:Terms,total:number){
  return JSON.stringify([t.workspace,t.profile,t.bot,t.task,t.intent,t.card,t.alias,t.merchant,
    t.event,t.date,t.zone,t.quantity,t.currency,total])
}

export function openSandbox({issuer,seller,...config}:Options){
  check(issuer.source==='issuer'&&seller.source==='seller')
  const ledger=openWallet({...config,issuer:issuer.key,seller:seller.key})
  let review:Readonly<{terms:Terms,at:number}>|undefined
  function status(intent:string){
    const t=ledger.status(intent)
    check(t)
    const net=subtract(t.captured,t.credited)
    const events=ledger.audit().filter(row=>row.event.intent===intent)
    const tickets=events.filter(r=>r.source==='seller'&&r.event.kind==='ticket')
    const submitted=issuer.request(intent)===requestBody(t,t.total)
    const ticket=tickets[0]?.event
    // A cached seller receipt alone does not establish current access.
    const matched=(port:Port)=>{
      const live=port.history().filter(row=>row.event.intent===intent)
      const posted=events.filter(row=>row.source===port.source)
      return posted.length===live.length&&live.every(r=>posted.some(p=>p.signature===Buffer.from(r.signature).toString('base64')))
    }
    // The synthetic merchant uses the original business intent as its
    // order key. Two witnesses agreeing about a different order is insufficient.
    const booked=submitted&&t.order===intent&&t.state==='fulfilled'&&t.credited===0&&net===t.total&&
      tickets.length===1&&ticket!==undefined&&ticket.order===t.order&&ticket.amount===net&&
      matched(issuer)&&matched(seller)
    const escalation=t.state==='dispute'||(net>0&&!booked)
    const state=t.state==='fulfilled'&&!booked?'dispute':t.state
    return {intent,state,submitted,uncertain:state==='unknown',booked,escalation,net,held:t.held,credited:t.credited,
      discrepancy:t.excess??0,deadline:t.until||t.expiry,disputeUntil:t.disputeUntil,
      ticket:booked?ticket.id:null,postings:events.map(({source,event})=>({
        source,ref:event.id,kind:event.kind,amount:event.amount
      }))}
  }
  return Object.freeze({
    preview(terms:Terms){
      review=undefined
      const at=config.now()
      check(timestamp(at)&&at<terms.expiry)
      return review=Object.freeze({terms:Object.freeze(structuredClone(terms)),at})
    },
    confirm(ticket:unknown){
      const prior=review
      review=undefined
      check(prior&&prior===ticket&&config.now()>=prior.at)
      ledger.arm(prior.terms)
    },
    offer:ledger.offer,offerBatch:ledger.offerBatch,balance:ledger.balance,status,
    submit(actor:Actor,intent:string){
      // W25 persists unknown before handing out its sole permit. A failure
      // between these stores is a hold, never permission for another attempt.
      if(!ledger.submit(actor,intent))return false
      try{
        const t=ledger.status(intent)!
        issuer.receive(intent,requestBody(t,t.total))
      }catch{
        // The permit is consumed even if the issuer lost its acknowledgement.
        throw Object.assign(Error('Issuer outcome unknown. Reconcile before continuing.'),{code:'UNCERTAIN'})
      }
      return true
    },
    reconcile(intent:string){
      try{
        // Re-read both witnesses on every reconciliation, including restart.
        // W25 verifies each signature and deduplicates issuer and seller IDs.
        const blocked=[]
        for(const port of [issuer,seller]){
          for(const {event,signature,eligible} of port.history()){
            if(event.intent!==intent)continue
            try{check(eligible);ledger.observe(event,signature)}
            catch{
              // An expired challenge must not hide a later capture. Preserve
              // rejected evidence in its journal and surface it for review.
              ledger.freeze()
              blocked.push({source:port.source,ref:event.id})
            }
          }
        }
        if(!ledger.status(intent)){
          const unmatched=ledger.audit().filter(r=>r.event.intent===intent)
          check(unmatched.length)
          ledger.freeze()
          return {intent,state:'unmatched',escalation:true,booked:false,blocked,
            postings:unmatched.map(({source,event})=>({source,ref:event.id,kind:event.kind,amount:event.amount}))}
        }
        const result=status(intent)
        if(result.escalation)ledger.freeze()
        return {...result,blocked}
      }catch(error){ledger.freeze();throw error}
    },
    requestRefund(intent:string,ref:string,amount:number){
      ledger.requestRefund(intent,ref,amount)
      try{issuer.registerRefund(intent,ref,amount)}
      catch(error){ledger.freeze();throw error}
    },
    freeze(){review=undefined;ledger.freeze()},
    revoke(card:string){review=undefined;ledger.revoke(card)},
    close(){review=undefined;ledger.close()}
  })
}
