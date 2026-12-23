import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {connectPeer,connectionSlot} from '../packages/mcp/session.mjs'
import {fixture} from '../packages/mcp/peer.mjs'

async function httpPeer(t,mutate=()=>{},intercept){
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

test('W13 changed tool schema closes the session before dispatch',{skip:!process.env.ZEBOT_MCP_STAGE},async t=>{
  let changed=false,calls=0
  const peer=await httpPeer(t,server=>{
    server.setRequestHandler('tools/list',async()=>({tools:[{name:'local',inputSchema:{
      type:'object',properties:{value:{type:changed?'number':'string'}}
    }}]}))
    server.setRequestHandler('tools/call',async()=>{calls++;return {content:[]}})
  })
  const session=await connectPeer(peer,()=>true)
  t.after(()=>session.close())
  assert.equal((await session.probe()).state,'ready')
  changed=true
  await assert.rejects(session.invoke('tools/call','local',{value:'a'}),/Schema changed/)
  assert.equal(session.health().state,'changed')
  assert.throws(()=>session.discover())
  assert.equal(calls,0)
})

test('W13 session-bound stdio reports compute verified totals without granting file paths',{skip:!process.env.ZEBOT_MCP_STAGE},async t=>{
  const {ConnectionRegistry,SessionTable}=await import('../packages/policy/session.ts')
  const {Keyring}=await import('../packages/policy/keyring.ts')
  const {connectAuthorized}=await import('../packages/mcp/session.mjs')
  const connections=new ConnectionRegistry(Date.now)
  const connection=connections.issue('alice','desktop')
  const identity={handle:'session',principal:'alice',channel:'desktop',workspace:'office',
    bot:'ze',botRevision:'1',account:'acctze',subject:'local',epoch:'1',generation:'1',
    osAccount:'alice',applicationKeyRef:'oskey:app',profileUnlocked:true,displayName:'Alice'}
  const sessions=new SessionTable([identity])
  const ring=new Keyring([{ref:'oskey:app',owner:'alice',locked:false}])
  const peer={kind:'stdio',application:'reports'}
  const access={connections,connection,identity,sessions,ring,currentEpoch:()=> '1',
    permit:(actor,envelope)=>actor.principal==='alice'&&envelope.workspace_id==='office'&&
      envelope.target==='reports'&&envelope.client_session_id==='session'&&
      (envelope.operation!=='tools/call'||envelope.arguments.input.fixture!=='report-03')&&
      (envelope.operation!=='resources/read'||envelope.arguments.name!=='zebot://reports/report-03')}
  await assert.rejects(connectAuthorized(peer,{...access,connection:{verified:true}}),/Denied/)
  const session=await connectAuthorized(peer,access)
  t.after(()=>session.close())
  const invoke=(fixture,language='en')=>session.invoke('tools/call','report_net',{fixture,language,date:'2028-02-29'})
  const result=JSON.parse((await invoke('report-01')).content[0].text)
  assert.equal(result.total,9500)
  const next=JSON.parse((await invoke('report-02','ar')).content[0].text)
  assert.notEqual(next.inputDigest,result.inputDigest)
  assert.notEqual(next.total,result.total)
  assert.equal(next.language,'ar')
  await assert.rejects(invoke('report-03'),/Denied/)
  await assert.rejects(session.invoke('resources/read','zebot://reports/report-03',{}),/Denied/)
  await assert.rejects(invoke('../../arbitrary'))
  connections.close(connection)
  await assert.rejects(invoke('report-01'),/Denied/)
  assert.throws(()=>session.discover())
})

const staged={skip:!process.env.ZEBOT_MCP_STAGE}
for(const mode of ['expired','repeated','renamed'])test('W13 '+mode+' catalog stops before invocation',staged,async t=>{
  let changed=false,calls=0,pages=0
  const tool=name=>({name,inputSchema:{type:'object',properties:{}}})
  const peer=await httpPeer(t,server=>{
    server.setRequestHandler('tools/list',async({params})=>{
      if(changed)pages++
      if(!params?.cursor)return {tools:[tool('first')],nextCursor:'last'}
      if(changed&&mode==='expired')throw Error('Expired cursor')
      if(changed&&mode==='repeated')return {tools:[tool('last')],nextCursor:'last'}
      return {tools:[tool(changed?'replacement':'last')]}
    })
    server.setRequestHandler('tools/call',async()=>{calls++;return {content:[]}})
  })
  const session=await connectPeer(peer,()=>true)
  t.after(()=>session.close())
  changed=true
  await assert.rejects(session.invoke('tools/call','first'))
  assert.equal(pages,2)
  assert.equal(calls,0)
  assert.throws(()=>session.discover())
  await assert.rejects(session.invoke('tools/call','first'),/Denied/)
})

for(const [method,name] of [['tools/call','echo'],['resources/read','synthetic://local/report'],['prompts/get','summary']])
for(const mode of ['lost','malformed'])test('W13 '+mode+' '+method+' reply retires the channel without resubmission',staged,async t=>{
  let calls=0
  const peer=await httpPeer(t,undefined,(frame,res)=>{
    if(frame.method!==method)return false
    calls++
    if(mode==='lost')res.writeHead(404,{'content-type':'application/json'}).end('{}')
    else res.writeHead(200,{'content-type':'application/json'}).end('{')
    return true
  })
  const session=await connectPeer(peer,()=>true)
  t.after(()=>session.close())
  await assert.rejects(session.invoke(method,name),/Unconfirmed operation/)
  assert.equal(calls,1)
  assert.notEqual(session.health().state,'ready')
  assert.throws(()=>session.discover())
  await assert.rejects(session.invoke(method,name),/Denied/)
  assert.equal(calls,1)
})

test('W13 incompatible local protocol version fails initialization once',staged,async t=>{
  let attempts=0
  const peer=await httpPeer(t,undefined,(frame,res)=>{
    if(frame.method!=='initialize')return false
    attempts++
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({
      jsonrpc:'2.0',id:frame.id,result:{protocolVersion:'1900-01-01',capabilities:{},
        serverInfo:{name:'fixture',version:'1.0.0'}}
    }))
    return true
  })
  await assert.rejects(connectPeer(peer,()=>true))
  assert.equal(attempts,1)
})

for(const chunked of [true,false])test('W13 response budget before SDK parsing, chunked '+chunked,staged,async t=>{
  let calls=0
  const peer=await httpPeer(t,undefined,(frame,res)=>{
    if(frame.method!=='tools/call')return false
    calls++
    const body=JSON.stringify({jsonrpc:'2.0',id:frame.id,result:{content:[{type:'text',text:'z'.repeat(1048576)}]}})
    res.setHeader('content-type','application/json')
    if(chunked)res.write(body)
    else res.setHeader('content-length',Buffer.byteLength(body))
    res.end(chunked?undefined:body)
    return true
  })
  const session=await connectPeer(peer,()=>true)
  t.after(()=>session.close())
  await assert.rejects(session.invoke('tools/call','echo'),/Unconfirmed operation/)
  assert.equal(calls,1)
  assert.throws(()=>session.discover())
})
