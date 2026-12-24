// C04 via W17. Same signed event contract, no channel adapter. See README.md.
// Consume normalized events from an authenticated bot adapter only.
// This module has no network, payment, messaging or broker capabilities.
import {verify,type KeyObject} from 'node:crypto'
import {timestamp,valid} from '../wallet/ledger.ts'

export type Envelope={body:string,signature:string}
export type Scope=Readonly<{guild:string,channel:string,author:string,recipient:string,account:string,bot:string}>
export function requirePaper(ok:unknown):asserts ok{if(!ok)throw Error('Paper simulation unavailable')}
export const snowflake=(n:string)=>typeof n==='string'&&/^[1-9][0-9]{16,19}$/.test(n)
export const fresh=(asOf:number,time:number)=>timestamp(asOf)&&asOf<=time&&time-asOf<15000
function signed({body,signature}:Envelope,key:KeyObject){
  requirePaper(typeof body==='string'&&Buffer.byteLength(body)<=4096&&typeof signature==='string'&&signature.length===88)
  const bytes=Buffer.from(signature,'base64')
  requirePaper(bytes.toString('base64')===signature&&verify(null,Buffer.from(body),key,bytes))
  return JSON.parse(body)
}
export function message(input:Envelope,key:KeyObject,scope:Scope,symbol:string){
  const {domain,guild,channel,author,recipient,account,bot,id,kind,revision,human,original,forwarded,webhook,sentMs,text}=signed(input,key)
  const event={domain,guild,channel,author,recipient,account,bot,id,kind,revision,human,original,forwarded,webhook,sentMs,text}
  requirePaper(JSON.stringify(event)===input.body&&domain==='ze.discord.v1'&&snowflake(id)&&
    guild===scope.guild&&channel===scope.channel&&author===scope.author&&recipient===scope.recipient&&
    account===scope.account&&bot===scope.bot&&human===true&&original===true&&forwarded===false&&webhook===false&&
    Number.isSafeInteger(revision)&&timestamp(sentMs)&&typeof text==='string')
  if(kind==='MESSAGE_CREATE'){
    requirePaper(revision===1&&text.length<=64&&/^(?:BUY|اشتر|شراء) +\$?([A-Z]{1,5})$/u.exec(text)?.[1]===symbol)
  }else requirePaper((kind==='MESSAGE_UPDATE'||kind==='MESSAGE_DELETE')&&revision>=2)
  return {id:String(id),revision:Number(revision),sentMs:Number(sentMs)}
}
export function prices(pair:Envelope[],keys:readonly KeyObject[],symbol:string,time:number){
  requirePaper(Array.isArray(pair)&&pair.length===2)
  function read(i:number){
    const input=pair[i]!
    const {domain,feed,symbol:instrument,venue,currency,session,halted,forwarded,asOf,cents}=signed(input,keys[i+1]!)
    requirePaper(JSON.stringify({domain,feed,symbol:instrument,venue,currency,session,halted,forwarded,asOf,cents})===input.body&&
      domain==='ze.paper.quote.v1'&&feed===(i===0?'primary':'secondary')&&instrument===symbol&&venue==='XNAS'&&
      currency==='USD'&&session==='regular'&&halted===false&&forwarded===false&&fresh(asOf,time)&&valid(cents))
    return {asOf:Number(asOf),cents:Number(cents)}
  }
  const a=read(0),b=read(1)
  // Preserve both authenticated timestamps even when there is no usable price.
  return {primary:a.asOf,secondary:b.asOf,cents:a.cents===b.cents?a.cents:null}
}
