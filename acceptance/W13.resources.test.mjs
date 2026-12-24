import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {connectPeer} from '../packages/mcp/session.mjs'

// W13.test.mjs httpPeer/retryPeer, with a finite modern SDK event stream.
const uri='synthetic://local/report'
const staged={skip:!process.env.ZEBOT_MCP_STAGE}
async function resources(t,{subscribe=true,duplicate=false,mismatch=false}={}){
  const token=randomUUID(),profile='2026-07-28',methods=[]
  const opened=Promise.withResolvers()
  const web=createServer(async(req,res)=>{
    if(req.headers.authorization!=='Bearer '+token)return res.writeHead(403).end()
    try{
      const body=[]
      for await(const chunk of req)body.push(chunk)
      if(!body.length)return res.writeHead(405).end()
      const {method,id,params}=JSON.parse(Buffer.concat(body))
      methods.push(method)
      if(id===undefined)return res.writeHead(202).end()
      const send=data=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({
        jsonrpc:'2.0',id,result:{resultType:'complete',ttlMs:0,cacheScope:'private',
          _meta:{'io.modelcontextprotocol/serverInfo':{name:'resources',version:'1'}},...data}}))
      if(method==='server/discover')return send({supportedVersions:[profile],capabilities:{resources:{subscribe}}})
      if(method==='resources/list')return send({resources:[{uri,name:'Report'}]})
      if(method==='resources/templates/list'){
        const first=!params.cursor
        const name=first||duplicate?'reports':'notes'
        return send({resourceTemplates:[{name,uriTemplate:'synthetic://local/'+name+'/{id}'}],nextCursor:first?'last':undefined})
      }
      if(method!=='subscriptions/listen')return res.writeHead(400).end()
      res.writeHead(200,{'content-type':'text/event-stream'})
      const event=(method,data,key=id)=>res.write('data: '+JSON.stringify({jsonrpc:'2.0',method,
        params:{_meta:{'io.modelcontextprotocol/subscriptionId':key},...data}})+'\n\n')
      event('notifications/subscriptions/acknowledged',{notifications:mismatch?{}:params.notifications})
      opened.resolve({filter:params.notifications,notify:(uri,key)=>event('notifications/resources/updated',{uri},key)})
    }catch{res.destroy()}
  })
  web.listen(0,'127.0.0.1')
  await once(web,'listening')
  t.after(()=>{web.close();web.closeAllConnections()})
  return {peer:{kind:'http',profile,endpoint:'http://127.0.0.1:'+web.address().port+'/mcp',token},methods,opened:opened.promise}
}

test('W13 paginated template metadata does not confer access to expanded URIs',staged,async t=>{
  const {peer,methods}=await resources(t,{subscribe:false})
  let allow=false
  const session=await connectPeer(peer,op=>op!=='resources/templates/list'||allow)
  t.after(()=>session.close())
  await assert.rejects(session.resourceTemplates(),/Denied/)
  allow=true
  assert.deepEqual((await session.resourceTemplates()).map(x=>x.name),['reports','notes'])
  assert.equal(methods.filter(m=>m==='resources/templates/list').length,2)
  await assert.rejects(session.invoke('resources/read','synthetic://local/reports/1'),/Undiscovered/)
  await assert.rejects(session.waitForResource(uri),/Unsupported/)
  assert.ok(!methods.includes('subscriptions/listen')&&!methods.includes('resources/read'))
})

test('W13 duplicate templates and mismatched acknowledgements fail closed',staged,async t=>{
  const {peer}=await resources(t,{duplicate:true,mismatch:true})
  const session=await connectPeer(peer,()=>true)
  t.after(()=>session.close())
  await assert.rejects(session.resourceTemplates(),/Ambiguous/)
  await assert.rejects(session.waitForResource(uri),/Unexpected subscription/)
})

for(const mode of ['change','revoke','cancel'])test('W13 one scoped SDK subscription '+mode,staged,async t=>{
  const {peer,methods,opened}=await resources(t)
  let allow=false
  const session=await connectPeer(peer,(op,name)=>op!=='subscriptions/listen'||allow&&name===uri)
  t.after(()=>session.close())
  await assert.rejects(session.waitForResource(uri),/Denied/)
  allow=true
  const stop=new AbortController()
  const pending=session.waitForResource(uri,stop.signal)
  const {filter,notify}=await Promise.race([opened,pending])
  assert.deepEqual(filter,{resourceSubscriptions:[uri]})
  notify(uri,'other')
  notify(uri+'/other')
  await assert.rejects(session.waitForResource(uri),/busy/)
  if(mode==='cancel')stop.abort()
  if(mode==='revoke')allow=false
  if(mode!=='cancel')notify(uri)
  if(mode==='change')assert.deepEqual(await pending,{uri,changed:true})
  else await assert.rejects(pending)
  assert.equal(methods.filter(m=>m==='subscriptions/listen').length,1)
  assert.ok(!methods.includes('resources/read'))
})
