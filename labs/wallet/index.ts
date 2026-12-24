// Synthetic ZeCard only. No adapters, payment credentials, card numbers or network.
// Adapted from the frozen C06 simulator. See README.md and the T3 Code notice.
import {hash,verify,type KeyObject} from 'node:crypto'
import {add,amount,check,id,journal,subtract,timestamp,valid} from './ledger.ts'

type Actor={workspace:string,profile:string,bot:string,task:string}
type Terms=Actor&{intent:string,event:string,date:string,zone:string,merchant:string,alias:string,card:string,
  quantity:1,currency:'SAR',start:number,expiry:number,cap:number,taskCap:number}
type Quote=Terms&{price:number,fees:number,allIn:number,validUntil:number,available:boolean,
  primarySale:boolean,extras:boolean,recurring:boolean,challenge:boolean}
type Config={file:string,issuer:KeyObject,seller:KeyObject,now:()=>number,permit:(actor:Actor)=>boolean,
  totalCap:number,transactionCap:number,cards:{card:string,aliases:string[],balance:number,cap:number}[],
  bots:{bot:string,cap:number}[]}
type Event={id:string,intent:string,order:string,card:string,merchant:string,event:string,quantity:number,
  currency:string,amount:number,refund?:string,
  kind:'challenge'|'authorized'|'capture'|'settled'|'absent'|'ticket'|'missing'|'refund'}
type Ticket=Terms&{state:'watching'|'challenge'|'reserved'|'unknown'|'authorized'|'captured'|'settled'|
  'fulfilled'|'dispute'|'refunded'|'absent'|'cancelled',total:number,held:number,captured:number,
  credited:number,until:number,order?:string,disputeUntil?:number,excess?:number,
  refunds:{id:string,amount:number,confirmed:boolean}[]}
type State={tickets:Ticket[],frozen:boolean,retired:string[],events:{source:string,event:Event,signature:string}[]}
const actorOf=({workspace,profile,bot,task}:Actor)=>({workspace,profile,bot,task})
const sameActor=(a:Actor,b:Actor)=>a.workspace===b.workspace&&a.profile===b.profile&&a.bot===b.bot&&a.task===b.task
const fingerprint=(key:KeyObject)=>{
  check(key.type==='public'&&key.asymmetricKeyType==='ed25519')
  return hash('sha256',key.export({type:'spki',format:'der'}))
}
export const statement=(event:Event)=>Buffer.from(JSON.stringify(['ZeBot.wallet.simulation.v1',event]))
const spend=(t:Ticket)=>subtract(t.captured,t.credited)
const used=(t:Ticket)=>add(spend(t),t.held)
const unresolved=(t:Ticket)=>['unknown','authorized','captured','settled','dispute'].includes(t.state)
const sum=(rows:Ticket[],value:(t:Ticket)=>number)=>rows.reduce((total,row)=>add(total,value(row)),0)

export function openWallet(input:Config){
  const {file,issuer,seller,permit,now}=input
  const policy=structuredClone({cards:input.cards,bots:input.bots,totalCap:input.totalCap,
    transactionCap:input.transactionCap,issuer:fingerprint(issuer),seller:fingerprint(seller)})
  check(policy.issuer!==policy.seller)
  amount(policy.totalCap);amount(policy.transactionCap)
  const names=new Set<string>(),aliases=new Set<string>()
  for(const c of policy.cards){
    check(/^demo-[a-z][a-z0-9-]{0,30}$/.test(id(c.card))&&!names.has(c.card)&&c.aliases.length)
    names.add(c.card)
    amount(c.balance);amount(c.cap)
    for(const alias of c.aliases){check(!aliases.has(id(alias)));aliases.add(alias)}
  }
  check(new Set(policy.bots.map(b=>id(b.bot))).size===policy.bots.length)
  for(const b of policy.bots)amount(b.cap)
  const card=(name:string)=>{
    const c=policy.cards.find(c=>c.card===name)
    check(c)
    return c
  }
  const {atomic,close}=journal<State>(file,JSON.stringify(policy),{tickets:[],events:[],retired:[],frozen:false},now)
  const find=(s:State,intent:string)=>s.tickets.find(r=>r.intent===intent)
  function permitted(s:State,t:Terms,a:Actor,observeTime:()=>number,until:number){
    if(s.frozen||s.retired.includes(t.card)||!sameActor(t,a))return false
    // Even a failed authority lookup can carry the clock past a deadline.
    let allowed:boolean,current:number
    try{allowed=permit(actorOf(t))===true}
    finally{current=observeTime()}
    return allowed&&current<until
  }
  function arm(input:Terms){
    const {workspace,profile,bot,task,intent,event,date,zone,merchant,alias,card:instrument,
      quantity,currency,start,expiry,cap,taskCap}=input
    const terms={workspace,profile,bot,task,intent,event,date,zone,merchant,alias,card:instrument,
      quantity,currency,start,expiry,cap,taskCap}
    for(const key of [workspace,profile,bot,task,intent,event,zone,merchant,alias])id(key)
    check(card(instrument).aliases.includes(alias)&&policy.bots.some(b=>b.bot===bot))
    check(typeof date==='string'&&/^\d{4}-\d\d-\d\d$/.test(date)&&new Date(date).toISOString().slice(0,10)===date)
    check(quantity===1&&currency==='SAR'&&timestamp(start)&&timestamp(expiry)&&start<expiry)
    amount(cap);amount(taskCap)
    atomic((s,time,observeTime)=>{
      check(time<expiry&&permitted(s,terms,terms,observeTime,expiry))
      // One original business intent across aliases, workers and workspaces.
      check(!s.tickets.some(t=>t.intent===intent||(t.event===event&&t.date===date)||
        (t.workspace===workspace&&t.task===task)))
      s.tickets.push({...terms,state:'watching',held:0,captured:0,credited:0,total:0,until:0,refunds:[]})
    })
  }
  function offer(actor:Actor,input:Quote){
    const q=structuredClone(input)
    return atomic((s,time,observeTime)=>reserve(s,time,observeTime,actor,q))
  }
  function reserve(s:State,time:number,observeTime:()=>number,actor:Actor,q:Quote){
    const t=find(s,q.intent)
    const denied={reserved:false,state:'denied'}
    if(!t||!sameActor(t,q)||!timestamp(q.validUntil)||
      !permitted(s,t,actor,observeTime,Math.min(t.expiry,q.validUntil)))return denied
    if(t.state!=='watching')return {reserved:false,state:t.state}
    if(time<t.start||
      q.card!==t.card||q.alias!==t.alias||q.merchant!==t.merchant||q.event!==t.event||
      q.date!==t.date||q.zone!==t.zone||q.quantity!==1||q.currency!=='SAR'||q.extras!==false||
      q.recurring!==false||q.available!==true||q.primarySale!==true||typeof q.challenge!=='boolean'||
      !valid(q.price)||!(q.fees===0||valid(q.fees))||!valid(q.allIn)||add(q.price,q.fees)!==q.allIn)return denied
    const c=card(t.card)
    const sameCard=s.tickets.filter(r=>r.card===t.card)
    // C11 route budget check adapted to shared card, bot and parent totals.
    const bot=policy.bots.find(b=>b.bot===t.bot)!
    const available=Math.min(t.cap,t.taskCap,policy.transactionCap,
      subtract(policy.totalCap,sum(s.tickets,used)),
      subtract(bot.cap,sum(s.tickets.filter(r=>r.bot===bot.bot),used)),
      subtract(Math.min(c.balance,c.cap),sum(sameCard,used)))
    if(q.allIn>available||sameCard.some(unresolved))return denied
    t.total=t.held=q.allIn
    t.until=Math.min(t.expiry,q.validUntil)
    t.state=q.challenge?'challenge':'reserved'
    return {reserved:true,state:t.state}
  }
  // A trusted owner supplies separately authenticated actors for queued
  // requests. Never derive an actor from a caller's quote.
  function offerBatch(requests:readonly {actor:Actor,quote:Quote}[]){
    check(Array.isArray(requests)&&requests.length>0&&requests.length<=25)
    const queue=structuredClone(requests)
    return atomic((s,_time,observeTime)=>{
      const held:Ticket[]=[]
      const outcomes=[]
      for(const {actor,quote} of queue){
        const outcome=reserve(s,observeTime(),observeTime,actor,quote)
        if(outcome.reserved)held.push(find(s,quote.intent)!)
        outcomes.push(outcome)
      }
      // Later lookups can outlast an earlier reservation. Abort the entire
      // staged batch on lost consent or expiry, retaining the journal clock.
      for(const t of held)check(permitted(s,t,t,observeTime,t.until))
      const end=observeTime()
      check(held.every(t=>end<t.until))
      return outcomes
    })
  }
  function submit(actor:Actor,intent:string){
    return atomic((s,time,observeTime)=>{
      const t=find(s,intent)
      if(!t||t.state!=='reserved'||time<t.start||time>=t.until||!permitted(s,t,actor,observeTime,t.until)||
        s.tickets.some(r=>r.card===t.card&&unresolved(r)))return false
      // Commit the uncertainty hold before returning the sole simulated permit.
      t.state='unknown'
      return true
    })
  }
  function dispute(s:State,t:Ticket,time:number){
    t.state='dispute'
    t.disputeUntil??=time+86400000
    s.frozen=true
  }
  function observe(input:Event,signature:Uint8Array){
    const e=structuredClone(input)
    const source=['ticket','missing'].includes(e.kind)?'seller':'issuer'
    const bytes=Buffer.from(signature)
    check(bytes.length===64&&verify(null,statement(e),source==='issuer'?issuer:seller,bytes))
    for(const k of [e.id,e.intent,e.card,e.merchant,e.event,e.order])id(k)
    check(Object.keys(e).every(k=>['id','kind','intent','card','merchant','event','order','quantity','currency','amount','refund'].includes(k)))
    check(typeof e.currency==='string'&&/^[A-Z]{3}$/.test(e.currency)&&(e.amount===0||valid(e.amount))&&valid(e.quantity))
    if(e.refund!==undefined)id(e.refund)
    return atomic((s,time)=>{
      const prior=s.events.find(r=>r.source===source&&r.event.id===e.id)
      if(prior){check(prior.signature===bytes.toString('base64'));return false}
      const t=find(s,e.intent)
      const record=()=>s.events.push({source,event:e,signature:bytes.toString('base64')})
      if(!t||t.card!==e.card||t.merchant!==e.merchant||t.event!==e.event||e.quantity!==1||
        e.currency!=='SAR'||(t.order&&t.order!==e.order)){
        record();s.frozen=true
        if(t)dispute(s,t,time)
        return true
      }
      if(e.kind==='challenge'){
        check(t.state==='challenge'&&e.amount===t.total&&time<t.until)
        t.state='reserved'
      }else if(e.kind==='absent'){
        check(t.state==='unknown'&&e.amount===0&&t.captured===0)
        t.held=0;t.state='absent'
      }else if(e.kind==='authorized'){
        check(t.state==='unknown'&&e.amount===t.total)
        t.state='authorized'
      }else if(e.kind==='capture'){
        amount(e.amount)
        const unexpected=!['authorized','unknown','captured'].includes(t.state)
        t.captured=add(t.captured,e.amount)
        t.held=Math.max(0,subtract(t.held,e.amount))
        t.excess=Math.max(0,subtract(t.captured,t.total))
        t.state='captured'
        t.disputeUntil??=time+86400000
        if(t.excess||unexpected)dispute(s,t,time)
      }else if(e.kind==='settled'){
        check(t.state==='captured'&&t.captured===e.amount&&t.total===e.amount)
        t.state='settled'
      }else if(e.kind==='ticket'||e.kind==='missing'){
        if(e.kind==='ticket'&&t.state==='settled'&&t.total===e.amount){
          t.state='fulfilled'
          delete t.disputeUntil
        }
        else dispute(s,t,time)
      }else if(e.kind==='refund'){
        const refund=t.refunds.find(r=>r.id===e.refund)
        check(refund&&!refund.confirmed&&refund.amount===e.amount)
        refund.confirmed=true
        t.credited=add(t.credited,e.amount)
        if(t.credited===t.captured&&t.held===0)t.state='refunded'
      }else throw Error('Unknown simulation event')
      t.order=e.order
      record()
      return true
    })
  }
  return Object.freeze({
    arm,offer,offerBatch,submit,observe,close,
    requestRefund(intent:string,reference:string,n:number){
      atomic(s=>{
        const t=find(s,intent)
        check(t&&t.captured>0&&!t.refunds.some(r=>r.id===reference))
        const requested=t.refunds.reduce((total,r)=>add(total,r.amount),0)
        check(add(requested,amount(n))<=t.captured)
        t.refunds.push({id:id(reference),amount:n,confirmed:false})
      })
    },
    freeze(){atomic(s=>{s.frozen=true})},
    revoke(instrument:string){atomic(s=>{card(instrument);if(!s.retired.includes(instrument))s.retired.push(instrument)})},
    status(intent:string){return atomic(s=>find(s,intent))},
    audit(){return atomic(s=>s.events)},
    balance(instrument:string){
      return atomic(s=>{
        const tickets=s.tickets.filter(t=>t.card===instrument)
        return {available:subtract(card(instrument).balance,sum(tickets,used)),held:sum(tickets,t=>t.held),spent:sum(tickets,spend)}
      })
    }
  })
}
