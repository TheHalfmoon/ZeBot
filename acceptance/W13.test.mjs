import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {connectPeer,connectionSlot} from '../packages/mcp/session.mjs'
import {fixture} from '../packages/mcp/peer.mjs'

async function httpPeer(t,mutate=()=>{}){
  const {server,transport}=await fixture()
  mutate(server)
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
