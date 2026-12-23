import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {connectPeer,connectionSlot} from '../packages/mcp/session.mjs'
import {fixture} from '../packages/mcp/peer.mjs'

async function httpPeer(t){
  const {server,transport}=await fixture()
  const token=randomUUID()
  const web=createServer(async(req,res)=>{
    if(req.headers.authorization!=='Bearer '+token) return res.writeHead(403).end()
    try{
      const body=[]
      for await(const chunk of req) body.push(chunk)
      const response=await transport.handleRequest(new Request(endpoint,{
        method:req.method,headers:req.headers,...(body.length?{body:Buffer.concat(body)}:{})
      }))
      res.writeHead(response.status,Object.fromEntries(response.headers))
      if(response.body) for await(const chunk of response.body)res.write(chunk)
      res.end()
    }catch{res.destroy()}
  })
  web.listen(0,'127.0.0.1')
  await once(web,'listening')
  const endpoint='http://127.0.0.1:'+web.address().port+'/mcp'
  t.after(async()=>{web.close();web.closeAllConnections();await server.close()})
  return {kind:'http',endpoint,token}
}

for(const kind of ['stdio','http']) test('W13 pinned SDK '+kind,{skip:!process.env.ZEBOT_MCP_STAGE},async t=>{
  const peer=kind==='stdio'?{kind}:await httpPeer(t)
  if(kind==='http') await assert.rejects(connectPeer({...peer,token:randomUUID()},()=>true))
  let allowed=true
  const session=await connectPeer(peer,()=>allowed)
  t.after(()=>session.close())
  assert.equal(Object.keys(session.discover()).length,4)
  assert.equal((await session.invoke('tools/call','echo')).content[0].text,'verified')
  assert.equal((await session.invoke('resources/read','synthetic://local/report')).contents[0].text,'SAR 95.00')
  assert.equal((await session.invoke('prompts/get','summary')).messages[0].content.text,'Summarize')
  await assert.rejects(session.invoke('tools/call','missing'),/Undiscovered/)
  const abort=new AbortController()
  const waiting=session.invoke('tools/call','wait',{},abort.signal)
  setTimeout(()=>abort.abort(),20)
  await assert.rejects(waiting)
  allowed=false
  await assert.rejects(session.invoke('tools/call','echo'),/Denied/)
  await session.close()
  allowed=true
  await assert.rejects(session.invoke('tools/call','echo'),/Denied/)
})

test('W13 replacement requires fresh authority and never retries in-flight operations',{skip:!process.env.ZEBOT_MCP_STAGE},async t=>{
  const slot=connectionSlot()
  t.after(()=>slot.close())
  const old=await slot.connect(await httpPeer(t),()=>()=>true)
  const pending=assert.rejects(old.invoke('tools/call','wait'))
  await assert.rejects(slot.connect({kind:'stdio'},()=>null),/Denied/)
  await pending
  assert.throws(()=>old.discover())
  const next=await slot.connect(await httpPeer(t),()=>method=>method!=='tools/call')
  assert.ok(next.discover()['tools/echo'])
  await assert.rejects(next.invoke('tools/call','echo'),/Denied/)
  await assert.rejects(old.invoke('tools/call','echo'))
})
