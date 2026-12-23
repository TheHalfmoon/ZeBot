// Controlled test peer. Only inert text, no file, credential or device tools.
import {sdk} from './session.mjs'
import {randomUUID} from 'node:crypto'
export async function fixture(stdio=false){
  const {Server,WebStandardStreamableHTTPServerTransport}=await sdk('server')
  const server=new Server({name:'zebot-test',version:'1.0.0'},{capabilities:{tools:{},prompts:{},resources:{}}})
  const transport=stdio?new (await sdk('server','stdio')).StdioServerTransport():
    new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:randomUUID,enableJsonResponse:true})
  const uri='synthetic://local/report'
  const text=text=>({type:'text',text})
  const tool=name=>({name,inputSchema:{type:'object',properties:{}}})
  server.setRequestHandler('tools/list',async({params})=>params?.cursor==='second'?
    {tools:[tool('wait')]}:{tools:[tool('echo')],nextCursor:'second'})
  server.setRequestHandler('tools/call',async({params})=>{
    if(params.name==='wait') await new Promise(resolve=>setTimeout(resolve,500))
    if(!['wait','echo'].includes(params.name)) throw Error('Missing tool')
    return {content:[text('verified')]}
  })
  server.setRequestHandler('resources/list',async()=>({resources:[{uri,name:'report'}]}))
  server.setRequestHandler('resources/read',async()=>({contents:[{uri,text:'SAR 95.00'}]}))
  server.setRequestHandler('prompts/list',async()=>({prompts:[{name:'summary'}]}))
  server.setRequestHandler('prompts/get',async()=>({messages:[{role:'user',content:text('Summarize')}]}))
  await server.connect(transport)
  return {server,transport}
}
if(import.meta.main) await fixture(true)
