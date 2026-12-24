// Shared loopback-only W13 test fixture. Keep tokens and paths out of timing reports.
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomUUID,randomInt} from 'node:crypto'
import {fixture} from '../packages/mcp/peer.mjs'

export async function httpPeer(t,mutate=()=>{},intercept){
  const {server,transport}=await fixture()
  mutate(server)
  const token=randomUUID()
  const web=createServer(async(req,res)=>{
    if(req.headers.authorization!=='Bearer '+token) return res.writeHead(403).end()
    try{
      const body=[]
      for await(const chunk of req) body.push(chunk)
      if(intercept&&body.length&&intercept(JSON.parse(Buffer.concat(body).toString()),res))return
      const response=await transport.handleRequest(new Request(endpoint,{
        method:req.method,headers:req.headers,...(body.length?{body:Buffer.concat(body)}:{})
      }))
      res.writeHead(response.status,Object.fromEntries(response.headers))
      if(response.body) for await(const chunk of response.body)res.write(chunk)
      res.end()
    }catch{res.destroy()}
  })
  // Windows can allocate a port that Fetch forbids (for example 10080).
  // Rebind before publishing the URL. Never retry an MCP request.
  for(let attempt=0;attempt<16;attempt++){
    const listening=once(web,'listening')
    web.listen(randomInt(49152,65536),'127.0.0.1')
    try{await listening;break}catch(error){
      if(attempt===15||!['EADDRINUSE','EACCES'].includes(error.code)){
        await server.close()
        throw error
      }
    }
  }
  const endpoint='http://127.0.0.1:'+web.address().port+'/mcp'
  t.after(async()=>{web.close();web.closeAllConnections();await server.close()})
  return {kind:'http',endpoint,token}
}
