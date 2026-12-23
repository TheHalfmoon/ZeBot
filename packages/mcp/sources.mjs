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
