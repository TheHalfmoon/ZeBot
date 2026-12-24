import test from 'node:test'
import assert from 'node:assert/strict'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {CapabilityCeiling,GrantBook} from '../packages/policy/grants.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {localScope,openLocalOperation} from '../packages/mcp/local-authority.mjs'

const staged={skip:!process.env.ZEBOT_MCP_STAGE}
const report={operation:'tools/call',name:'report_net',input:{fixture:'report-01',language:'en',date:'2028-02-29'}}
const echo={operation:'tools/call',name:'echo',input:{}}
const wait={...echo,name:'wait'}
function setup(request=report){
  const actor={principal:'alice',workspace:'office',account:'local',subject:'operator',bot:'ze',botRevision:'2',epoch:'7'}
  const identity={...actor,handle:'session',channel:'desktop',generation:'1',applicationKeyRef:'oskey:app',
    osAccount:'alice',profileUnlocked:true,displayName:'Alice'}
  const connections=new ConnectionRegistry(Date.now)
  const sessions=new SessionTable([identity])
  const ring=new Keyring([{ref:'oskey:app',owner:'alice',locked:false}])
  const rule={capability:'mcp',operation:request.operation}
  const grant={...actor,...rule,id:'read',version:'1',scope:localScope(identity,request),
    startsAt:new Date(0).toISOString(),expiresAt:new Date(10000).toISOString(),state:'active'}
  return {connections,connection:connections.issue('alice','desktop'),identity,sessions,ring,
    currentEpoch:()=> '7',grants:new GrantBook([grant]),grantId:'read',ceiling:new CapabilityCeiling([rule]),
    now:()=>1000,permit:()=>true}
}
test('W13 owner scope rejects unsupported operations, paths and changed arguments',()=>{
  const {identity}=setup()
  const scope=localScope(identity,report)
  assert.equal(scope,localScope(identity,{...report,input:{date:report.input.date,fixture:'report-01',language:'en'}}))
  for(const change of [{generation:'2'},{channel:'other'},{handle:'different'}])
    assert.notEqual(scope,localScope({...identity,...change},report))
  for(const change of [{date:'2028-03-01'},{language:'ar'},{fixture:'report-02'}])
    assert.notEqual(scope,localScope(identity,{...report,input:{...report.input,...change}}))
  for(const change of [{operation:'tools/list'},{name:'unknown'},{target:'http'},{endpoint:'http://127.0.0.1'},
    {input:{...report.input,file:'test'}},{input:{...report.input,fixture:'../secret'}},
    {input:{...report.input,date:'2025-02-29'}}])assert.throws(()=>localScope(identity,{...report,...change}),/Denied/)
})
test('W13 W04 rejects invalid authority before MCP connection or policy call',async()=>{
  const changes=[
    a=>a.connection={verified:true},a=>a.connection=a.connections.issue('bob','desktop'),
    a=>a.connection=a.connections.issue('alice','remote'),a=>a.identity.bot='other',
    a=>a.ring.lock('oskey:app'),a=>a.sessions.revokeNewGenerations(),
    a=>a.currentEpoch=()=> '8',a=>a.ceiling=new CapabilityCeiling(),
    a=>a.now=()=>NaN,a=>a.now=()=>10000,a=>a.grantId='other'
  ]
  for(const patch of [{principal:'bob'},{bot:'peer'},{botRevision:'3'},{workspace:'home'},{account:'other'},
    {subject:'other'},{epoch:'8'},{scope:'another'},{operation:'prompts/get'},{capability:'files'},
    {state:'proposed'},{state:'other'},{state:'revoked'},{state:'consumed'},{delegatedTo:'alice'}])
    changes.push(a=>Object.assign(a.grants.get('read'),patch))
  for(const change of changes){
    const access=setup()
    change(access)
    let checks=0
    access.permit=()=>{checks++;return true}
    await assert.rejects(openLocalOperation(access,report),/Denied/)
    assert.equal(checks,0)
  }
})
test('W13 approved report access is scoped to one fixture and rechecked on every use',staged,async t=>{
  const access=setup(),received=[]
  access.permit=(actor,envelope)=>{
    received.push(envelope)
    return actor.principal==='alice'&&envelope.target==='reports'&&envelope.client_session_id==='session'
  }
  const session=await openLocalOperation(access,report)
  t.after(()=>session.close())
  assert.equal((await session.probe()).state,'ready')
  assert.deepEqual(Object.keys(await session.discover()),['tools/report_net'])
  assert.deepEqual(await session.invoke(report),{fixture:'report-01',total:9500,currency:'SAR',scale:2})
  assert.ok(received.filter(r=>r.operation==='tools/call').length>=4)
  const count=received.length
  await assert.rejects(session.invoke({...report,input:{...report.input,fixture:'report-02'}}),/Denied/)
  assert.equal(received.length,count)
  await assert.rejects(session.invoke(report),/Denied/)
})
test('W13 isolates local tools, resources and prompts and refuses swapped names',staged,async t=>{
  for(const command of [echo,{operation:'resources/read',name:'synthetic://local/report',input:{}},
    {operation:'prompts/get',name:'summary',input:{}}]){
    const session=await openLocalOperation(setup(command),command)
    t.after(()=>session.close())
    assert.deepEqual(Object.keys(await session.discover()),[command.operation.split('/')[0]+'/'+command.name])
    assert.ok(await session.invoke(command))
    await assert.rejects(session.invoke(wait),/Denied/)
  }
})
test('W13 revocation after dispatch blocks release and reconnect without a new grant',staged,async t=>{
  const access=setup(wait)
  let checkpoints=0
  access.permit=(_,e)=>{
    if(e.operation==='tools/call'&&++checkpoints===3)access.grants.revokeForEpoch('office','8')
    return true
  }
  const session=await openLocalOperation(access,wait)
  t.after(()=>session.close())
  await assert.rejects(session.invoke(wait),/Denied/)
  assert.equal(checkpoints,3)
  await assert.rejects(session.discover(),/Denied/)
  await assert.rejects(openLocalOperation(access,wait),/Denied/)
})
test('W13 explicit revoke interrupts in-flight consent and invalidates sibling handles',staged,async t=>{
  const access=setup(wait)
  const reached=Promise.withResolvers()
  let calls=0
  access.permit=(_,e)=>{
    if(e.operation==='tools/call'&&++calls===2)reached.resolve()
    return true
  }
  const first=await openLocalOperation(access,wait)
  t.after(()=>first.close())
  const second=await openLocalOperation(access,wait)
  t.after(()=>second.close())
  const pending=assert.rejects(first.invoke(wait),/Denied/)
  await reached.promise
  await first.revoke()
  await pending
  assert.equal(access.grants.get('read').state,'revoked')
  await assert.rejects(second.invoke(wait),/Denied/)
  await assert.rejects(openLocalOperation(access,wait),/Denied/)
})
test('W13 locked, stale, expired and non-boolean policy results cannot release data',staged,async t=>{
  for(const change of [a=>a.ring.lock('oskey:app'),a=>a.connections.close(a.connection),
    a=>a.sessions.revokeNewGenerations(),a=>a.grants.get('read').version='2',
    (_,clock)=>clock.value=10000,(_,clock)=>clock.value=900,(_,clock)=>clock.allow=Promise.resolve(true)]){
    const access=setup(echo),clock={value:1000,allow:true}
    access.now=()=>clock.value
    access.permit=()=>clock.allow
    const session=await openLocalOperation(access,echo)
    t.after(()=>session.close())
    change(access,clock)
    await assert.rejects(session.invoke(echo),/Denied/)
    await assert.rejects(session.probe(),/Denied/)
  }
})

test('W13 reconnect never revives a previously expired operation after clock rollback',staged,async()=>{
  const access=setup(echo)
  access.now=()=>10000
  await assert.rejects(openLocalOperation(access,echo),/Denied/)
  assert.equal(access.grants.get('read').state,'expired')
  access.now=()=>1000
  await assert.rejects(openLocalOperation(access,echo),/Denied/)
})

const source={operation:'resources/read',name:'zebot://reports/report-02',input:{}}
test('W13 invoice resources require exact identifiers and verified local bytes',async()=>{
  const {invoiceSource,verifySource}=await import('../packages/mcp/sources.mjs')
  const item=invoiceSource(source.name)
  assert.deepEqual(verifySource(source.name,{contents:[item]}).rows[0],['C',11010,1005])
  for(const value of [{...item,text:item.text+' '},{...item,uri:source.name+'#edit'},{...item,blob:'extra'}])
    assert.throws(()=>verifySource(source.name,{contents:[value]}))
  for(const name of [source.name+'/..',source.name+'?query','file:///report-02','zebot://reports/report-04'])
    assert.throws(()=>localScope(setup().identity,{...source,name}))
})
test('W13 owner resource access cannot switch invoices, use a tool or survive revocation',staged,async t=>{
  const operation=await openLocalOperation(setup(source),source)
  t.after(()=>operation.close())
  assert.deepEqual(Object.keys(await operation.discover()),['resources/'+source.name])
  assert.equal((await operation.invoke(source)).fixture,'report-02')
  await assert.rejects(operation.invoke({...source,name:'zebot://reports/report-01'}))
  const second=await openLocalOperation(setup(source),source)
  t.after(()=>second.close())
  await assert.rejects(second.invoke(report))
  const third=await openLocalOperation(setup(source),source)
  t.after(()=>third.close())
  await third.revoke()
  await assert.rejects(third.invoke(source))
})

test('W13 grant for a review prompt cannot select a different language or release a tool',staged,async t=>{
  const request={operation:'prompts/get',name:'review_invoice',input:{language:'en',fixture:'report-02'}}
  const access=setup(request)
  await assert.rejects(openLocalOperation(access,report))
  const op=await openLocalOperation(access,request)
  t.after(op.close)
  assert.deepEqual(Object.keys(await op.discover()),['prompts/review_invoice'])
  assert.match(await op.invoke(request),/C . 11010 . 1005/)
  await assert.rejects(op.invoke({...request,input:{...request.input,language:'ar'}}))
})

import {sdk} from '../packages/mcp/session.mjs'
import {invoiceGatewayScope,openInvoiceGateway} from '../packages/mcp/local-authority.mjs'

function gatewayAccess(){
  const access=setup()
  const grant=access.grants.get('read')
  access.grants=new GrantBook([grant,{...grant,id:'incoming',scope:invoiceGatewayScope(access.identity,report)}])
  return access
}
async function gatewayClient(t,access){
  const gateway=await openInvoiceGateway(access,'incoming',report)
  t.after(()=>gateway.close())
  const {Client}=await sdk('client')
  const client=new Client({name:'local-fixture',version:'1.0.0'})
  await client.connect(gateway.transport)
  t.after(()=>client.close())
  return {gateway,client,call:()=>client.callTool({name:'preview_invoice',arguments:{}})}
}
test('W13 local gateway exposes one fixed invoice projection and accepts no alternate target or forwarded input',staged,async t=>{
  const access=gatewayAccess()
  const {client,call,gateway}=await gatewayClient(t,access)
  const tools=await client.listTools()
  assert.deepEqual(tools.tools.map(row=>row.name),['preview_invoice'])
  assert.deepEqual(JSON.parse((await call()).content[0].text),{fixture:'report-01',total:9500,currency:'SAR',scale:2})
  for(const request of [{name:'report_net',arguments:{}},{name:'preview_invoice',arguments:{fixture:'report-02'}},
    {name:'preview_invoice',arguments:{target:'invoice-gateway'}}])await assert.rejects(client.callTool(request))
  await gateway.revoke()
  assert.equal(access.grants.get('incoming').state,'revoked')
  assert.equal(access.grants.get('read').state,'active')
  await assert.rejects(openInvoiceGateway(access,'incoming',report))
})
test('W13 one outbound approval cannot grant inbound access or support recursive forwarding',staged,async()=>{
  const access=setup()
  await assert.rejects(openInvoiceGateway(access,'read',report))
  await assert.rejects(openInvoiceGateway(access,'missing',report))
  assert.throws(()=>invoiceGatewayScope(access.identity,echo))
  const inherited=gatewayAccess()
  inherited.grants.get('incoming').parent='read'
  await assert.rejects(openInvoiceGateway(inherited,'incoming',report))
  await assert.rejects(openInvoiceGateway(gatewayAccess(),'incoming',{...report,input:{...report.input,language:'ar'}}))
})
for(const grant of ['incoming','read'])test('W13 local gateway withholds result when '+grant+' grant changes',staged,async t=>{
  const access=gatewayAccess()
  let checked=0
  access.permit=(_,e)=>{
    if(e.target==='reports'&&e.operation==='tools/call'&&++checked===3)access.grants.get(grant).state='revoked'
    return true
  }
  const {call}=await gatewayClient(t,access)
  await assert.rejects(call())
  assert.equal(checked,3)
  await assert.rejects(call())
  assert.equal(checked,3)
})

test('W13 gateway policy cannot revoke forwarding during final release and still receive a total',staged,async t=>{
  const access=gatewayAccess()
  let checked=0
  access.permit=(_,e)=>{
    if(e.target==='invoice-gateway'&&e.operation==='tools/call'&&++checked===2)access.grants.get('read').state='revoked'
    return true
  }
  const {call}=await gatewayClient(t,access)
  await assert.rejects(call())
  assert.equal(checked,2)
})

test('W13 closing the inbound SDK client retires its gateway but preserves independent grants',staged,async t=>{
  const access=gatewayAccess()
  const {gateway,client}=await gatewayClient(t,access)
  await client.close()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(gateway.closed,true)
  await gateway.close()
  assert.equal(access.grants.get('incoming').state,'active')
  assert.equal(access.grants.get('read').state,'active')
})

test('W13 gateway error projections omit private owner diagnostics',staged,async t=>{
  const access=gatewayAccess()
  access.permit=(_,e)=>{
    if(e.target==='invoice-gateway'&&e.operation==='tools/call')throw Error('private diagnostic')
    return true
  }
  const {call}=await gatewayClient(t,access)
  await assert.rejects(call(),error=>!String(error).includes('private diagnostic'))
})
test('W13 inbound cancellation during forwarding retires the private pair',staged,async t=>{
  const access=gatewayAccess()
  const stop=new AbortController()
  access.permit=(_,e)=>{
    if(e.target==='reports'&&e.operation==='tools/call')stop.abort()
    return true
  }
  const {client,gateway}=await gatewayClient(t,access)
  await assert.rejects(client.callTool({name:'preview_invoice',arguments:{}},{signal:stop.signal,timeout:3000}))
  assert.equal(stop.signal.aborted,true)
  for(let i=0;!gateway.closed&&i<50;i++)await new Promise(resolve=>setTimeout(resolve,20))
  assert.equal(gateway.closed,true)
})
