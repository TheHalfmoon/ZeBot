import {hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {MAX_INPUT, readInvoice} from './reader.ts'

export interface ReportOptions {
  language:'en'|'ar'
  date:string
  inputDigest?:string
  command?:string
  signal?:AbortSignal
}

// Only the three reviewed synthetic files, LF or CRLF. Dates, labels and
// amounts in any other document remain outside the synthetic profile.
const approved=new Map([
  ['82769c243fca6eb96386f4874729508fb1fb03c5e00547c32eee5512be3bd117','report-01'],
  ['bd6d2f2b5e0f229696bbe2625f3ccc78ecf286d5cf4587e1b2f56be7651056ef','report-01'],
  ['792be2d265695664f5443e2f0b6c44f1012bbdca6e3c1d9951c8b67bddbe6976','report-02'],
  ['27cddde28f6ed3114b6982cb1f9e742fc1b3ba8ac1e3ab4f2f389b417c5e9f6d','report-02'],
  ['c4929341842ccb4484bdc1dbcc33cc57ad2ad18cf77e868954af0b47af6516d6','report-03'],
  ['46e505f86791bb92dac519a9cf878b03d40154437c51c87f2b6c0a54b48e6d6c','report-03']
])
export function approvedName(digest:string){
  const name=approved.get(digest)
  if(!name)throw Error('SYNTHETIC_ONLY')
  return name
}
export function identifyInvoice(bytes:Uint8Array){
  if(!(bytes instanceof Uint8Array) || bytes.byteLength>MAX_INPUT) throw Error('SYNTHETIC_ONLY')
  const inputDigest=hash('sha256',bytes)
  const fixture=approvedName(inputDigest)
  return {fixture,inputDigest}
}
const commands = {
  en:'Calculate the net after discount and save the report here.',
  ar:'احسب الصافي بعد الخصم واحفظ التقرير هنا.'
}

function validate({language,date,command,signal}:ReportOptions) {
  signal?.throwIfAborted()
  if (language !== 'en' && language !== 'ar') throw Error('UNSUPPORTED')
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) || date.startsWith('0000') ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) throw Error('DATE')
  if (command === undefined) return
  if (typeof command !== 'string' || command.length > 256) throw Error('UNSUPPORTED')
  // C08 Zain Build routeZeBot at dac15f2d, apps/web/src/components/chat/zeBot.ts.
  // Reuse the bilingual address grammar only. No Build routing or tool permission.
  const prefix = /^\s*(?:\/ze(?:bot)?(?=\s|$)|(?:zebot|ze|زي بوت|زيبوت)[،,:])\s*/iu.exec(command)
  const task = command.slice(prefix?.[0].length ?? 0).trim()
  if (task !== commands[language]) throw Error('UNSUPPORTED')
}

export function calculateReport(bytes:Uint8Array, options:ReportOptions) {
  validate(options)
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_INPUT) throw Error('SYNTHETIC_ONLY')
  const snapshot = Buffer.from(bytes)
  const {inputDigest}=identifyInvoice(snapshot)
  if(options.inputDigest!==undefined && options.inputDigest!==inputDigest) throw Error('CHANGED')
  const {rows,currency}:{rows:[string,number,number][],currency:string} = JSON.parse(snapshot.toString('utf8'))
  // Extracted from labs/owner-spike/zain.ts calculate (see notices/T3-Code-LICENSE.txt).
  const net=rows.map(([,gross,discount])=>Number(gross)-Number(discount))
  const total=net.reduce((a,b)=>a+b,0)
  if (!net.every(Number.isSafeInteger) || !Number.isSafeInteger(total)) throw Error('INVALID_AMOUNT')
  const amount = (total/100).toFixed(2)
  const {language,date} = options
  return {
    language,date,inputDigest,mode:'deterministic' as const,currency,scale:2,net,total,
    display:language==='ar' ? amount+' ر.س' : currency+' '+amount,
    citations:rows.map(([invoice,gross,discount],index)=>({
      source:'/rows/'+index, invoice,gross,discount,net:net[index]!
    })),
    restrictions:['local-only','synthetic-only','no-external-actions']
  }
}

export function readSelected(path:string, options:ReportOptions) {
  validate(options)
  return calculateReport(readInvoice(path),options)
}

// Independent W06 observer. Recompute gross minus aggregate discounts in
// integer minor units. Never use the producer or its floating-point formatter.
export function verifyReport(bytes:Uint8Array, report:unknown, expected?:ReportOptions){
  try {
    const request=expected??(report as ReportOptions)
    validate(request)
    const {language,date}=request
    const {inputDigest}=identifyInvoice(bytes)
    if(request.inputDigest!==undefined && request.inputDigest!==inputDigest) return false
    const {rows}:{rows:[string,number,number][]}=JSON.parse(Buffer.from(bytes).toString('utf8'))
    let gross=0n,discount=0n
    const citations=rows.map(([invoice,g,d],i)=>{
      gross+=BigInt(g)
      discount+=BigInt(d)
      return {source:'/rows/'+i,invoice,gross:g,discount:d,net:Number(BigInt(g)-BigInt(d))}
    })
    const minor=gross-discount
    const amount=String(minor/100n)+'.'+String(minor%100n).padStart(2,'0')
    return isDeepStrictEqual(report,{
      language,date,inputDigest,mode:'deterministic',currency:'SAR',scale:2,
      net:citations.map(c=>c.net),total:Number(minor),
      display:language==='ar'?amount+' ر.س':'SAR '+amount,citations,
      restrictions:['local-only','synthetic-only','no-external-actions']
    })
  } catch {return false}
}

export function factory() {
  return {readSelected,calculateReport,verifyReport}
}
