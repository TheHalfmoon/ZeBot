// AUTH-1 private simulation. C04 source binding via W17, C06 transactions via W25.
// No checkout, broker, network or credential path. See README.md for notices.
import {hash,type KeyObject} from 'node:crypto'
import {journal,timestamp,valid} from '../wallet/ledger.ts'
import {fresh,message,prices,requirePaper as check,snowflake,type Envelope,type Scope} from './feed.ts'

type Policy=Scope&{version:number,symbol:string,from:number,until:number,cooldown:number,ceiling:number,
  fee:number,slippage:number,maxNotional:number,maxPosition:number,lossStop:number}
type Options={path:string,policy:Policy,keys:readonly KeyObject[],now:()=>number,
  permit:(scope:Scope,purpose:'watch'|'paper')=>boolean}
type Source={id:string,revision:number,sentMs:number,digest:string}
type Alert=Source&{at:number,recipient:string,generation:number,quotes:Envelope[]}
type Fill={id:string,version:number,at:number,cents:number,cost:number,fee:number,slippage:number,quotes:Envelope[]}
type State={frozen:boolean,gaps:{from:number,to?:number}[],history:Source[],alerts:Alert[],
  amendments:Source[],fills:Fill[],last?:ReturnType<typeof prices>,crossing?:number,stop?:{at:number,quotes:Envelope[]}}
const digest=(text:string)=>hash('sha256',text)
export function paper({path,policy,keys:input,now,permit}:Options){
  const {guild,channel,author,recipient,account,bot,symbol,version,from,until,cooldown,
    ceiling,fee,slippage,maxNotional,maxPosition,lossStop}=policy
  const scope=Object.freeze({guild,channel,author,recipient,account,bot})
  check([guild,channel,author].every(snowflake)&&[recipient,account,bot].every(x=>typeof x==='string'&&/^[a-z0-9_-]{1,64}$/.test(x)))
  check(typeof symbol==='string'&&/^[A-Z]{1,5}$/.test(symbol)&&timestamp(from)&&timestamp(until)&&from<until&&
    [version,cooldown,ceiling,maxNotional,maxPosition,lossStop].every(valid)&&
    [fee,slippage].every(x=>x===0||valid(x))&&maxPosition<=10000)
  const keys=[...input]
  const pins=keys.map(key=>{
    check(key.type==='public'&&key.asymmetricKeyType==='ed25519')
    return key.export({type:'spki',format:'der'}).toString('base64')
  })
  check(pins.length===3&&new Set(pins).size===3)
  const binding=digest(JSON.stringify(['ze.paper.v1',scope,symbol,version,from,until,cooldown,
    ceiling,fee,slippage,maxNotional,maxPosition,lossStop,pins]))
  const {atomic,close}=journal<State>(path,binding,
    {frozen:false,gaps:[],history:[],alerts:[],amendments:[],fills:[]},now)
  function access(observe:()=>number,simulation:boolean){
    let current:number
    try{
      check(permit(scope,'watch')===true)
      if(simulation)check(permit(scope,'paper')===true&&permit(scope,'watch')===true)
    }finally{current=observe()}
    return current
  }
  function live(s:State,time:number,sent:number){
    const gap=s.gaps.at(-1)
    check(!s.frozen&&time>=from&&time<until&&sent>=from&&fresh(sent,time)&&
      (!gap||(gap.to!==undefined&&sent>gap.to)))
  }
  function observeMarket(s:State,pair:Envelope[],time:number){
    const point=prices(pair,keys,symbol,time)
    const prior=s.last
    const end=s.gaps.at(-1)?.to
    // Agreement between feeds cannot override a signed price from the same
    // source at the same timestamp. Preserve the newer peer's cursor too.
    const revised=prior&&prior.cents!==null&&point.cents!==prior.cents&&
      (point.primary===prior.primary||point.secondary===prior.secondary)
    if(point.cents===null||revised){
      // A superseded disagreement cannot rewind either feed. No alert or fill.
      if(!prior||point.primary>=prior.primary||point.secondary>=prior.secondary){
        s.last={primary:Math.max(prior?.primary??0,point.primary),
          secondary:Math.max(prior?.secondary??0,point.secondary),cents:null}
      }
      return null
    }
    for(const source of ['primary','secondary'] as const){
      // Equal timestamps can replay only an already agreed price. After a
      // disagreement both sources must advance before a price is usable.
      check(!prior||point[source]>prior[source]||(point[source]===prior[source]&&point.cents===prior.cents))
      check(end===undefined||point[source]>end)
    }
    s.last=point
    const cost=s.fills.reduce((sum,f)=>sum+f.cost,0)
    const loss=cost-s.fills.length*point.cents
    if(loss>=lossStop){
      s.frozen=true
      s.stop={at:time,quotes:pair}
    }
    return {cost,loss,cents:point.cents}
  }
  function market<R>(run:(s:State,time:number,observe:()=>number)=>R|null){
    // W25 persists body changes on normal return. Reject a disagreement only
    // after its cursor update has committed under the same writer lock.
    const result=atomic(run)
    check(result!==null)
    return result
  }
  return Object.freeze({
    close,
    freeze(){atomic(s=>{s.frozen=true})},
    audit(){return atomic((s,_,observe)=>{access(observe,true);return s})},
    disconnect(){atomic((s,time)=>{
      if(!s.gaps.length||s.gaps.at(-1)?.to!==undefined)s.gaps.push({from:time})
    })},
    reconnect(){atomic((s,_,observe)=>{
      const gap=s.gaps.at(-1)
      check(gap&&gap.to===undefined)
      gap.to=access(observe,false)
      delete s.crossing
    })},
    watch(raw:Envelope,feeds:Envelope[]=[]){
      const input=structuredClone(raw),pair=structuredClone(feeds)
      const source={...message(input,keys[0]!,scope,symbol),digest:digest(input.body)}
      return market((s,_,observe)=>{
        const time=access(observe,false)
        const {id,revision,sentMs}=source
        check(sentMs<=time)
        const old=s.history.findLast(item=>item.id===id)
        if(old&&old.revision>=revision)return 'duplicate'
        check(s.history.length<10000||revision>1)
        if(revision>1){
          s.history.push(source)
          if(s.alerts.some(a=>a.id===id))s.amendments.push(source)
          return 'amended'
        }
        live(s,time,sentMs)
        const current=observeMarket(s,pair,time)
        if(!current)return null
        const {cents}=current
        s.history.push(source)
        if(s.frozen)return 'stopped'
        const crossed=cents<=ceiling&&(s.crossing===undefined||s.crossing>ceiling)
        s.crossing=cents
        const last=s.alerts.at(-1)
        if(!crossed||(last&&time-last.at<cooldown))return 'quiet'
        s.alerts.push({...source,at:time,generation:s.gaps.length,recipient,quotes:pair})
        return 'alert'
      })
    },
    mark(feeds:Envelope[]){
      const pair=structuredClone(feeds)
      return market((s,_,observe)=>{
        const time=access(observe,true)
        live(s,time,time)
        if(!observeMarket(s,pair,time))return null
        return s.frozen?'stopped':'marked'
      })
    },
    fill(id:string,feeds:Envelope[]){
      const pair=structuredClone(feeds)
      return market((s,_,observe)=>{
        const time=access(observe,true)
        if(s.fills.some(f=>f.id===id))return 'duplicate'
        const alert=s.alerts.find(a=>a.id===id)
        check(alert&&alert.generation===s.gaps.length&&!s.amendments.some(a=>a.id===id))
        live(s,time,alert.sentMs)
        const current=observeMarket(s,pair,time)
        if(!current)return null
        if(s.frozen)return 'stopped'
        const cost=current.cents+fee+slippage
        if(current.cents>ceiling||s.fills.length>=maxPosition||current.cost+cost>maxNotional||
          current.loss+fee+slippage>=lossStop)return 'limit'
        s.fills.push({id,at:time,version,cents:current.cents,cost,fee,slippage,quotes:pair})
        return 'filled'
      })
    }
  })
}
