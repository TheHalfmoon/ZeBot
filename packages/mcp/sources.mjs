// W13 fixed MCP resource names, following peer.mjs. W06 reader.ts and
// identifyInvoice pin the exact bytes. Only the local copy supplies UI data.
import {join} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {readInvoice} from '../report/reader.ts'
import {identifyInvoice} from '../report/index.ts'

export const fixtures=Object.freeze(['report-01','report-02','report-03'])
export function sourceUri(fixture){
  if(!fixtures.includes(fixture))throw Error('Unknown invoice')
  return 'zebot://reports/'+fixture
}
export function sourceId(uri){
  const id=fixtures.find(f=>sourceUri(f)===uri)
  if(!id)throw Error('Unknown resource')
  return id
}
export function invoiceSource(uri){
  const fixture=sourceId(uri)
  const bytes=readInvoice(join(import.meta.dirname,'../../fixtures',fixture+'.json'))
  if(identifyInvoice(bytes).fixture!==fixture)throw Error('Changed input')
  return {uri,mimeType:'application/json',text:bytes.toString('utf8')}
}
export function verifySource(uri,response){
  const source=invoiceSource(uri)
  if(!isDeepStrictEqual(response,{contents:[source]}))throw Error('Unverified source')
  const {fixture,currency,scale,rows}=JSON.parse(source.text)
  return {fixture,currency,scale,rows}
}

export const review='review_invoice'
export function invoicePrompt(input){
  const {fixture,language}=input??{}
  if(!isDeepStrictEqual(input,{fixture,language})||!['en','ar'].includes(language))throw Error('Invalid selection')
  const {rows}=JSON.parse(invoiceSource(sourceUri(fixture)).text)
  const instruction=language==='ar'?
    'راجع الفاتورة. اطرح الخصم من الإجمالي لكل بند، ثم اجمع الصافي واذكر أي بند صافي قيمته صفر. المبالغ بالهللات. اعرض النتيجة بالريال السعودي.':
    'Subtract each discount from its gross amount. Sum the net amounts and flag any zero-net rows. Inputs are in halalas. Report the result in SAR.'
  const columns=language==='ar'?'البند | الإجمالي | الخصم':'Item | Gross | Discount'
  const text=[instruction,fixture,columns,...rows.map(row=>row.join(' | '))].join('\n')
  return {messages:[{role:'user',content:{type:'text',text}}]}
}
export function verifyPrompt(input,response){
  const expected=invoicePrompt(input)
  if(!isDeepStrictEqual(response,expected))throw Error('Unverified prompt')
  return expected.messages[0].content.text
}
