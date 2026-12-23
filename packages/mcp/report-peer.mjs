// Local, read-only W06 adapter. Only the three checked-in synthetic inputs.
import {join} from 'node:path'
import {sdk} from './session.mjs'
import {readInvoice} from '../report/reader.ts'
import {calculateReport,identifyInvoice,verifyReport} from '../report/index.ts'

import {fixtures,sourceUri,invoiceSource,review,invoicePrompt} from './sources.mjs'

const {Server}=await sdk('server')
const {StdioServerTransport}=await sdk('server','stdio')
const server=new Server({name:'zebot-reports',version:'1.0.0'},{capabilities:{tools:{},resources:{},prompts:{}}})
server.setRequestHandler('prompts/list',async()=>({prompts:[{name:review,
  arguments:[{name:'fixture',required:true},{name:'language',required:true}]}]}))
server.setRequestHandler('prompts/get',async({params})=>{
  if(params.name!==review)throw Error('Unknown prompt')
  return invoicePrompt(params.arguments)
})
server.setRequestHandler('resources/list',async()=>({resources:fixtures.map(name=>({
  name,uri:sourceUri(name),mimeType:'application/json'
}))}))
server.setRequestHandler('resources/read',async({params})=>({contents:[invoiceSource(params.uri)]}))
server.setRequestHandler('tools/list',async()=>({tools:[{
  name:'report_net',description:'Calculate and verify net amounts for a bundled invoice set.',
  inputSchema:{type:'object',additionalProperties:false,required:['fixture','language','date'],
    properties:{fixture:{type:'string',enum:fixtures},language:{type:'string',enum:['en','ar']},
      date:{type:'string'}}},
  annotations:{readOnlyHint:true}
}]}))
server.setRequestHandler('tools/call',async({params})=>{
  const input=params.arguments
  if(params.name!=='report_net'||!input||Object.keys(input).length!==3||
    !fixtures.includes(input.fixture)||typeof input.date!=='string'||!['en','ar'].includes(input.language))
    throw Error('Invalid report selection')
  const bytes=readInvoice(join(import.meta.dirname,'../../fixtures',input.fixture+'.json'))
  const {fixture,inputDigest}=identifyInvoice(bytes)
  if(fixture!==input.fixture)throw Error('Changed input')
  const options={language:input.language,date:input.date,inputDigest}
  const report=calculateReport(bytes,options)
  if(!verifyReport(bytes,report,options))throw Error('Unverified report')
  return {content:[{type:'text',text:JSON.stringify(report)}]}
})
await server.connect(new StdioServerTransport())
