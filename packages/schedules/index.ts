// W09 synthetic local owner. C76 adapted from labs/owner-spike/schedule.ts.
// See README.md and ../../labs/owner-spike/notices/T3-Code-LICENSE.txt.
import {DatabaseSync} from 'node:sqlite'
import {createHmac,randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import type {Owner} from '../../apps/owner/index.ts'
import type {Anchor} from '../fencing/anchor.ts'

export type Rule={id:string,title:string,revision:number,date:string,time:string,zone:string,
  repeat:'once'|'daily'|'weekly',windowMs:number,kind:'reminder'|'read'|'purchase',device:string,
  epoch:number,lockedReason?:string}
type Health={heartbeat:number,power:boolean,permissions:boolean,credentials:boolean,cost:number,notifications:boolean}
type Options={file:string,workspace:string,device:string,epoch:number,anchor:Anchor,secret:Buffer,
  owner:Pick<Owner,'continuity'>,now:()=>number,authorize:()=>boolean,preflight:()=>Health}
type Fixed={date:string,due:number,windowMs:number,reason:string}
type Proof={rule:Rule,issued:number,due:number,until:number,health:Health,nonce:string,signature:string,exception?:Fixed|null}
type Slot={slot:string,state:'missed'|'offered'|'nonexistent',due:number|null,reason?:string}
type Task={rule:Rule,history:Rule[],slots:Slot[],state:'prepared'|'active'|'paused'|'finished',
  date:string,next:number|null,proof:Proof,activation?:string,unconfirmed:boolean,warning:string}
type State={high:number,tasks:Task[],activations:string[],coverage:[number,number][]}
function deny():never{throw Error('schedule unavailable')}
const valid=(id:string)=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)
const minute=60000
function parseTimeOfDay(value:string){
  const match=/^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim())
  if(!match)deny()
  return {hour:Number(match[1]),minute:Number(match[2])}
}
// Resolve a civil slot against offsets on either side of the transition.
// Round-trip candidates so a gap cannot slide into another wall time.
export function occurrence(rule:Pick<Rule,'zone'|'date'|'time'>,date=rule.date){
  const clock=parseTimeOfDay(rule.time)
  const day=Date.parse(date+'T00:00Z')
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date||
    !rule.zone||typeof rule.zone!=='string')deny()
  const target=day+(clock.hour*60+clock.minute)*minute
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:rule.zone,year:'numeric',month:'2-digit',
    day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  function wall(ms:number){
    const p=Object.fromEntries(fmt.formatToParts(ms).map(v=>[v.type,v.value]))
    return Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+'Z')
  }
  const candidates=[target-86400000,target,target+86400000].map(t=>target+t-wall(t))
    .filter(t=>wall(t)===target)
  return candidates.length?Math.min(...candidates):null
}
function slotKey(rule:Rule,date:string){return rule.id+':'+date+':0'}
function fixed(t:Task){
  const exception=t.proof.exception
  // Before per-slot exceptions, lockedReason was stored only on the rule.
  if(exception===undefined&&t.rule.lockedReason&&t.next!==null&&t.next===t.proof.due)
    return {date:t.date,due:t.next,windowMs:t.rule.windowMs,reason:t.rule.lockedReason}
  return exception?.date===t.date?exception:undefined
}
// Adapt C76 nextScheduledRunAt: advance original civil dates, never elapsed
// time from wake. Store the skipped slot as an explanation for the panel.
function advance(task:Task){
  const {rule}=task
  for(let n=0;n<370;n++){
    if(!task.slots.some(s=>s.slot===slotKey(rule,task.date))){
      task.next=occurrence(rule,task.date)
      if(task.next!==null)return
      task.slots.push({slot:slotKey(rule,task.date),state:'nonexistent',due:null})
    }
    if(rule.repeat==='once'){task.next=null;task.state='finished';return}
    if(task.date<rule.date){task.date=rule.date;continue}
    const day=Date.parse(task.date+'T00:00Z')
    task.date=new Date(day+(rule.repeat==='daily'?1:7)*86400000).toISOString().slice(0,10)
  }
  deny()
}
function ready(h:Health,now:number){
  return Number.isSafeInteger(h.heartbeat)&&h.heartbeat<=now&&now-h.heartbeat<=90000&&
    h.power===true&&h.permissions===true&&h.credentials===true&&h.cost===0
}
export function warningPlan(proof:Proof){
  const due=proof.due
  return {message:'Check local schedule readiness',notificationRisk:proof.health.notifications!==true,
    checks:[due-30*minute,due-5*minute,due].filter(t=>t>=proof.issued),sampleMs:30000,staleMs:90000}
}

// Same compare-and-swap commit barrier as W12. One trusted owner opens this
// synthetic file. The panel only receives copies and cannot supply an anchor.
export function openSchedules(input:Options){
  const c={...input}
  if(!valid(c.workspace)||!valid(c.device)||!Number.isSafeInteger(c.epoch)||c.epoch<1||
    !Buffer.isBuffer(c.secret)||c.secret.length!==32||!c.file||c.file.startsWith(':'))deny()
  const key=Buffer.from(c.secret)
  const scope='schedules:'+c.workspace
  const sign=(label:string,value:unknown)=>createHmac('sha256',key)
    .update(JSON.stringify([scope,c.device,c.epoch,label,value])).digest('hex')
  const fresh=!existsSync(c.file)
  const db=new DatabaseSync(c.file,{allowExtension:false})
  const close=()=>{key.fill(0);if(db.isOpen)db.close()}
  function authorized(){
    if(c.authorize()!==true||c.owner.continuity().dispatchAllowed!==true)deny()
  }
  function observe(s:State){
    const now=c.now()
    if(!Number.isSafeInteger(now)||now<=0||now<s.high)deny()
    s.high=now
    return now
  }
  function transaction<T>(op:(s:State,now:number)=>T){
    authorized()
    db.exec('BEGIN IMMEDIATE')
    try{
      if(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='unconfirmed_clock'").get())deny()
      const raw=db.prepare('SELECT body FROM journal WHERE id=1').get()?.body
      if(typeof raw!=='string')deny()
      const before=sign('state',raw)
      if(c.anchor.current(scope)!==before)deny()
      const s:State=JSON.parse(raw),now=observe(s)
      const publish=(state:State)=>{
        const body=JSON.stringify(state)
        if(raw!==body){
          db.prepare('UPDATE journal SET body=? WHERE id=1').run(body)
          try{
            if(c.anchor.replace(scope,before,sign('state',body))!==true)deny()
          }catch{
            // Keep the old schedule but fence this copy until reconciliation.
            // Otherwise a failed clock publication would allow local rewind.
            db.prepare('UPDATE journal SET body=? WHERE id=1').run(raw)
            db.exec('CREATE TABLE unconfirmed_clock(id INTEGER) STRICT; COMMIT')
            deny()
          }
        }else if(c.anchor.current(scope)!==before)deny()
        db.exec('COMMIT')
      }
      let result:T
      try{
        result=structuredClone(op(s,now))
        authorized()
      }catch(error){
        // Roll back every attempted change except the highest observed clock.
        // A rejected preflight must not make an expired window usable again.
        const prior:State=JSON.parse(raw)
        prior.high=s.high
        publish(prior)
        throw error
      }
      publish(s)
      return result
    }catch(e){if(db.isTransaction)db.exec('ROLLBACK');throw e}
  }
  try{
    authorized()
    db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL')
    if(fresh){
      const body=JSON.stringify({high:0,tasks:[],activations:[],coverage:[]})
      db.exec('CREATE TABLE journal(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL) STRICT')
      db.prepare('INSERT INTO journal VALUES(1,?)').run(body)
      if(c.anchor.replace(scope,null,sign('state',body))!==true)deny()
    }
    transaction(()=>{})
  }catch(e){close();throw e}
  const find=(s:State,id:string)=>s.tasks.find(t=>t.rule.id===id)??deny()
  function display(task:Task){
    const {proof,...view}=task
    return {...view,exception:fixed(task),warning:task.unconfirmed?'Arming unconfirmed, may run':task.warning}
  }
  return {
    close,
    prepare(input:Rule){
      const rule=structuredClone(input)
      return transaction((s,now)=>{
        const prior=s.tasks.find(t=>t.rule.id===rule.id)
        const refresh=prior?.state==='prepared'&&isDeepStrictEqual(rule,prior.rule)
        // Prepared and paused work is never consumed by poll. Only a fresh request can
        // retire its expired recurring slot, without activating the next one.
        if((prior?.state==='prepared'||prior?.state==='paused')&&prior.rule.repeat!=='once'){
          for(let n=0;prior.next!==null&&n<366;n++){
            const locked=fixed(prior)
            if(now<prior.next+(locked?.windowMs??prior.rule.windowMs))break
            prior.slots.push({slot:slotKey(prior.rule,prior.date),due:prior.next,state:'missed',reason:locked?.reason})
            if(locked)prior.proof.exception=null
            advance(prior)
          }
        }
        const pin=prior&&fixed(prior)
        if(!valid(rule.id)||rule.device!==c.device||rule.epoch!==c.epoch||
          typeof rule.title!=='string'||!rule.title.trim()||rule.title.length>200||
          !['once','daily','weekly'].includes(rule.repeat)||!['reminder','read','purchase'].includes(rule.kind)||
          (rule.kind==='purchase'&&rule.repeat!=='once')||
          !Number.isSafeInteger(rule.windowMs)||rule.windowMs<1||rule.windowMs>86400000||
          (!refresh&&rule.revision!==(prior?.rule.revision??0)+1)||prior?.unconfirmed||
          (pin&&(rule.kind!==prior.rule.kind||rule.repeat!==prior.rule.repeat||
            (rule.lockedReason!==undefined&&rule.lockedReason!==pin.reason)||
            (rule.repeat==='once'&&occurrence(rule)!==pin.due)))||
          (prior?.state==='active'&&prior.next!=null&&prior.next<=now)||
          (rule.lockedReason!==undefined&&(!rule.lockedReason.trim()||rule.lockedReason.length>200)))deny()
        const task:Task={rule,state:'prepared',history:prior?(refresh?prior.history:[...prior.history,prior.rule]):[],
          date:refresh?prior.date:rule.date,next:null,slots:prior?.slots??[],warning:'Awaiting signed approval',
          unconfirmed:false,proof:{rule,issued:now,due:0,nonce:randomUUID(),health:structuredClone(c.preflight()),until:0,signature:''}}
        if(pin){
          occurrence(rule)
          task.date=pin.date
          task.next=pin.due
          task.proof.exception=pin
        }else{
          advance(task)
          // A refresh of the old rule cannot transfer its spent lock to tomorrow.
          if(prior?.proof.exception===null&&prior.rule.lockedReason===rule.lockedReason)task.proof.exception=null
          else if(rule.lockedReason&&task.next!==null)task.proof.exception={
            date:task.date,due:task.next,windowMs:rule.windowMs,reason:rule.lockedReason}
        }
        const issued=observe(s)
        if(task.next===null||(prior&&!refresh&&task.next<=now))deny()
        const end=task.next+(pin?.windowMs??rule.windowMs)
        if(issued>=end)deny()
        task.proof.issued=issued
        task.proof.due=task.next
        task.proof.until=Math.min(issued+120000,end)
        if(!ready(task.proof.health,issued))task.warning='Deferred: owner not ready'
        else if(!task.proof.health.notifications)task.warning='Notifications unavailable'
        task.proof.signature=sign('prepare',task.proof)
        if(prior)s.tasks[s.tasks.indexOf(prior)]=task
        else s.tasks.push(task)
        return task.proof
      })
    },
    commit(proof:Proof,activation:string){
      const received=structuredClone(proof)
      return transaction((s,now)=>{
        const t=find(s,received.rule.id)
        if(!valid(activation)||JSON.stringify(received)!==JSON.stringify(t.proof)||
          sign('prepare',{...received,signature:''})!==received.signature)deny()
        if(t.activation===activation)return display(t)
        if(t.state!=='prepared'||now>=received.until||s.activations.includes(activation)||
          !ready(received.health,received.issued))deny()
        const sample=c.preflight()
        const current=observe(s)
        if(current>=received.until||!ready(sample,current))deny()
        s.activations.push(activation)
        t.activation=activation;t.unconfirmed=true;t.state='active';t.warning=''
        return display(t)
      })
    },
    status(id:string){return transaction(s=>{
      const t=find(s,id)
      t.unconfirmed=false
      return display(t)
    })},
    list(){return transaction(s=>s.tasks.map(display))},
    coverage(){return transaction(s=>s.coverage)},
    pause(id:string){return transaction(s=>{
      const t=find(s,id)
      t.state='paused';t.warning='Paused'
      return display(t)
    })},
    poll(){return transaction(s=>{
      const offers:{id:string,revision:number,slot:string,kind:Rule['kind'],title:string,due:number}[]=[]
      const health=c.preflight()
      const now=observe(s)
      if(ready(health,now)){
        const last=s.coverage.at(-1)
        if(last&&now-last[1]<=30000)last[1]=now
        else s.coverage.push([now,now])
      }
      for(const t of s.tasks){
        if(t.state!=='active')continue
        const {rule}=t
        t.warning=ready(health,now)?'':'Deferred: owner not ready'
        // C76 isMissedFixedTimeRun adapted to an exclusive per-slot close.
        for(let n=0;t.next!==null&&t.next<=now&&n<366;n++){
          const due=t.next,slot=slotKey(rule,t.date)
          const pin=fixed(t),end=due+(pin?.windowMs??rule.windowMs)
          const missed=now>=end
          if(!missed){
            const final=c.preflight(),current=observe(s)
            if(current>=end){
              t.warning='Missed window'
              t.slots.push({slot,due,state:'missed',reason:pin?.reason})
              advance(t)
              continue
            }
            if(!ready(health,current)||!ready(final,current)){t.warning='Deferred: owner not ready';break}
            offers.push({id:rule.id,revision:rule.revision,slot,kind:rule.kind,title:rule.title,due})
          }else t.warning='Missed window'
          t.slots.push({slot,due,state:missed?'missed':'offered',reason:pin?.reason})
          advance(t)
        }
      }
      return offers
    })}
  }
}
