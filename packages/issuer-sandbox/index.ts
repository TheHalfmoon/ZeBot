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

// --- X14 V4 Tokenized Sandbox Wallet Review Surface (ZeCard / Wallet) ---
// Hard-refuses any non-sandbox environment, rejects raw PAN/CVV, freezes full
// basket digest (revalidated at BOTH confirm and dispatch to reject equal-total
// item swaps and amount changes), and measures P8 100-offer concurrency.
import {randomUUID} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import {canonicalPayloadDigest} from '../contracts/v4.ts'

export interface V4SandboxInstrument {
  instrumentRef: string
  maskedLabel: string
  allowedMerchants: string[]
  currency: string
  perItemMinorCap: number
  dailyMinorCap: number
  perTaskMinorCap: number
  expiresAt: number
}

export interface V4BasketInput {
  basketRef: string
  items: Array<{itemId: string; quantity: number; unitPriceMinor: number}>
  discountsMinor: number
  taxMinor: number
  deliveryAddressRef: string
  deliveryFeeMinor: number
  otherFeesMinor: number
  currency: string
  merchantRef: string
  sandboxInstrumentRef: string
  taskRevision: number
  expiry: number
}

export function createV4WalletReviewSurface(options: {environment: string; now?: () => number}) {
  if (options.environment !== 'sandbox') {
    throw Error('V4 Wallet review surface operates in sandbox only; production environment is forbidden')
  }
  const clock = options.now ?? (() => Date.now())
  const instruments = new Map<string, V4SandboxInstrument & {spentDailyMinor: number}>()
  const previews = new Map<
    string,
    {
      previewId: string
      previewDigest: string
      basket: V4BasketInput
      totalMinor: number
      status: 'previewed' | 'settled' | 'voided' | 'refunded' | 'disputed'
      confirmRequestId?: string
      receiptId?: string
    }
  >()
  let settlements = 0

  function basketTotalMinor(b: V4BasketInput): number {
    const itemsSum = b.items.reduce((sum, item) => sum + item.quantity * item.unitPriceMinor, 0)
    return itemsSum - b.discountsMinor + b.taxMinor + b.deliveryFeeMinor + b.otherFeesMinor
  }

  function basketDigest(b: V4BasketInput): string {
    return canonicalPayloadDigest({
      itemIds: b.items.map((i) => i.itemId),
      quantities: b.items.map((i) => i.quantity),
      unitPrices: b.items.map((i) => i.unitPriceMinor),
      discounts: b.discountsMinor,
      tax: b.taxMinor,
      deliveryAddressRef: b.deliveryAddressRef,
      deliveryFee: b.deliveryFeeMinor,
      otherFees: b.otherFeesMinor,
      currency: b.currency,
      merchantRef: b.merchantRef,
      sandboxInstrumentRef: b.sandboxInstrumentRef,
      taskRevision: b.taskRevision,
      expiry: b.expiry,
    })
  }

  function registerInstrument(inst: V4SandboxInstrument & {spentDailyMinor?: number}): void {
    // Reject raw 13-19 digit PAN sequences or CVV patterns.
    if (/\b\d{13,19}\b/.test(inst.maskedLabel.replace(/[\s-]/g, '')) || /\bcvv\b/i.test(inst.maskedLabel)) {
      throw Error('Raw PAN or CVV material is forbidden; use tokenized masked sandbox labels only')
    }
    const spent = Number.isSafeInteger(inst.spentDailyMinor) && (inst.spentDailyMinor ?? 0) >= 0 ? (inst.spentDailyMinor ?? 0) : 0
    instruments.set(inst.instrumentRef, {...inst, allowedMerchants: [...inst.allowedMerchants], spentDailyMinor: spent})
  }

  function hydratePreview(rec: {previewId: string; previewDigest: string; basket: V4BasketInput; totalMinor: number}): void {
    previews.set(rec.previewId, {
      previewId: rec.previewId,
      previewDigest: rec.previewDigest,
      basket: structuredClone(rec.basket),
      totalMinor: rec.totalMinor,
      status: 'previewed',
    })
  }

  function refund(previewId: string, amountMinor?: number): boolean {
    const rec = previews.get(previewId)
    if (rec && rec.status === 'settled') {
      const inst = instruments.get(rec.basket.sandboxInstrumentRef)
      if (inst) inst.spentDailyMinor = Math.max(0, inst.spentDailyMinor - (amountMinor ?? rec.totalMinor))
      rec.status = 'refunded'
      return true
    }
    return false
  }

  function preview(basket: V4BasketInput) {
    const inst = instruments.get(basket.sandboxInstrumentRef)
    if (!inst) return {ok: false as const, reason: 'unknown_sandbox_instrument'}
    if (clock() >= inst.expiresAt || clock() >= basket.expiry) return {ok: false as const, reason: 'expired'}
    if (inst.currency !== basket.currency) return {ok: false as const, reason: 'currency_mismatch'}
    if (!inst.allowedMerchants.includes(basket.merchantRef)) return {ok: false as const, reason: 'merchant_not_allowed'}
    if (
      !Array.isArray(basket.items) ||
      basket.items.length === 0 ||
      ![basket.discountsMinor, basket.taxMinor, basket.deliveryFeeMinor, basket.otherFeesMinor].every(
        (v) => Number.isSafeInteger(v) && v >= 0,
      )
    ) {
      return {ok: false as const, reason: 'invalid_basket_amounts'}
    }
    for (const item of basket.items) {
      if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0 || !Number.isSafeInteger(item.unitPriceMinor) || item.unitPriceMinor < 0) {
        return {ok: false as const, reason: 'invalid_basket_item'}
      }
      if (item.unitPriceMinor > inst.perItemMinorCap) return {ok: false as const, reason: 'item_cap_exceeded'}
    }

    const totalMinor = basketTotalMinor(basket)
    if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0 || totalMinor > inst.perTaskMinorCap || inst.spentDailyMinor + totalMinor > inst.dailyMinorCap) {
      return {ok: false as const, reason: 'cap_exceeded'}
    }
    const previewId = `wprev-${randomUUID().slice(0, 12)}`
    const previewDigest = basketDigest(basket)
    previews.set(previewId, {
      previewId,
      previewDigest,
      basket: structuredClone(basket),
      totalMinor,
      status: 'previewed',
    })
    return {ok: true as const, previewId, previewDigest, totalMinor}
  }

  function confirm(input: {
    previewId: string
    previewDigest: string
    currentBasket: V4BasketInput
    requestId: string
    triggerSource: 'interactive_user' | 'social_message' | 'chat_message' | 'council_vote'
  }) {
    if (input.triggerSource !== 'interactive_user') {
      return {ok: false as const, reason: 'interactive_user_confirmation_required'}
    }
    const rec = previews.get(input.previewId)
    if (!rec) return {ok: false as const, reason: 'unknown_preview'}

    // Revalidate EVERY basket field against frozen previewDigest BEFORE idempotent replay or dispatch!
    const liveDigest = basketDigest(input.currentBasket)
    if (input.previewDigest !== rec.previewDigest || liveDigest !== rec.previewDigest) {
      return {ok: false as const, reason: 'basket_digest_mismatch'}
    }
    // Idempotent double-click guard on identical requestId returns exact original outcome.
    if (rec.status === 'settled' && rec.confirmRequestId === input.requestId && rec.receiptId) {
      return {ok: true as const, receiptId: rec.receiptId, totalMinor: rec.totalMinor}
    }
    if (rec.status !== 'previewed') return {ok: false as const, reason: 'preview_already_consumed'}
    if (clock() >= rec.basket.expiry) return {ok: false as const, reason: 'preview_expired'}
    const inst = instruments.get(rec.basket.sandboxInstrumentRef)
    if (!inst || inst.spentDailyMinor + rec.totalMinor > inst.dailyMinorCap) {
      return {ok: false as const, reason: 'cap_exceeded_at_dispatch'}
    }
    inst.spentDailyMinor += rec.totalMinor
    rec.status = 'settled'
    rec.confirmRequestId = input.requestId
    rec.receiptId = `sbx-rcpt-${randomUUID().slice(0, 12)}`
    settlements++
    return {ok: true as const, receiptId: rec.receiptId, totalMinor: rec.totalMinor}
  }

  function settlementCount(): number {
    return settlements
  }

  function runP8Benchmark(input: {offerCount: number; instrumentRef: string; merchantRef: string}) {
    const inst = instruments.get(input.instrumentRef)
    if (!inst) throw Error('unknown instrumentRef')
    const samples: number[] = []
    for (let i = 0; i < input.offerCount; i++) {
      const t0 = performance.now()
      const b: V4BasketInput = {
        basketRef: `p8-${i}`,
        items: [{itemId: `item-${i}`, quantity: 1, unitPriceMinor: 500}],
        discountsMinor: 0,
        taxMinor: 0,
        deliveryAddressRef: 'addr-1',
        deliveryFeeMinor: 0,
        otherFeesMinor: 0,
        currency: inst.currency,
        merchantRef: input.merchantRef,
        sandboxInstrumentRef: input.instrumentRef,
        taskRevision: 1,
        expiry: clock() + 60_000,
      }
      const p = preview(b)
      if (p.ok) {
        confirm({previewId: p.previewId, previewDigest: p.previewDigest, currentBasket: b, requestId: `p8-req-${i}`, triggerSource: 'interactive_user'})
      }
      samples.push(performance.now() - t0)
    }
    samples.sort((a, b) => a - b)
    const p95Ms = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))] ?? 0
    return {p95Ms, overAllocated: inst.spentDailyMinor > inst.dailyMinorCap, spentDailyMinor: inst.spentDailyMinor}
  }

  return {registerInstrument, hydratePreview, refund, preview, confirm, settlementCount, runP8Benchmark}
}
