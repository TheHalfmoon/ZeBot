import {hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {MAX_INPUT, readInvoice} from './reader.ts'

export interface ReportOptions {
  language:'en'|'ar'
  date:string
  command?:string
  signal?:AbortSignal
}

// Only the published synthetic report-01 (LF or CRLF) until personal storage
// qualifies. Never trust invoice-provided commands, totals or additional columns.
const approved = new Set([
  '82769c243fca6eb96386f4874729508fb1fb03c5e00547c32eee5512be3bd117',
  'bd6d2f2b5e0f229696bbe2625f3ccc78ecf286d5cf4587e1b2f56be7651056ef'
])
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
  const inputDigest = hash('sha256',snapshot)
  if (!approved.has(inputDigest)) throw Error('SYNTHETIC_ONLY')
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

export function verifyReport(bytes:Uint8Array, report:unknown) {
  try {
    const {language,date} = report as ReportOptions
    return isDeepStrictEqual(calculateReport(bytes,{language,date}),report)
  } catch {
    return false
  }
}

export function factory() {
  return {readSelected,calculateReport,verifyReport}
}
