import test from 'node:test'
import assert from 'node:assert/strict'
import {connectionSlot,sdk} from '../packages/mcp/session.mjs'
import {invoiceGatewayScope,localScope,openInvoiceGateway,openLocalOperation} from '../packages/mcp/local-authority.mjs'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {CapabilityCeiling,GrantBook} from '../packages/policy/grants.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {httpPeer} from './W13-peer.mjs'

const staged={skip:!process.env.ZEBOT_MCP_STAGE}

// Reuse W13's modern loopback profile. Observe actual requests independently
// of the client's catalog and allow multiple connections at one fixed URL.
test('W13 rollback keeps changed descriptors quarantined across reconnect until the original is restored',staged,async t=>{
  const profile='2026-07-28',wire=[]
  let type='string'
  const peer=await httpPeer(t,undefined,({id,method,params},res)=>{
    const send=data=>{
      res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id,
        result:{resultType:'complete',ttlMs:0,cacheScope:'private',
          _meta:{'io.modelcontextprotocol/serverInfo':{name:'rollback',version:'1'}},...data}}))
      return true
    }
    if(method==='server/discover')return send({supportedVersions:[profile],capabilities:{tools:{}}})
    if(method==='tools/list')return send({tools:[{name:'echo',inputSchema:{type:'object',properties:{value:{type}}}}]})
    if(method==='tools/call'){
      wire.push([params.name,params.arguments])
      return send({content:[{type:'text',text:'verified'}]})
    }
    return false
  })
  const slot=connectionSlot()
  t.after(()=>slot.close())
  const reconnect=()=>slot.connect({...peer,profile},()=>()=>true)
  const first=await reconnect()
  const invoke=channel=>channel.invoke('tools/call','echo',{value:'approved'})
  await invoke(first)
  type='number'
  await assert.rejects(invoke(first),/Schema changed/)
  assert.equal(first.health().state,'changed')
  await slot.close()
  await assert.rejects(reconnect(),/Schema changed/)
  await assert.rejects(reconnect(),/Schema changed/)
  assert.deepEqual(wire,[['echo',{value:'approved'}]])
  type='string'
  await assert.rejects(slot.connect({...peer,profile},()=>null),/Denied/)
  const restored=await reconnect()
  await assert.rejects(invoke(first))
  await invoke(restored)
  assert.deepEqual(wire,[['echo',{value:'approved'}],['echo',{value:'approved'}]])
})

// Adapt W13.authority's separate W04 inbound and outbound grants. A
// transport close alone is insufficient to disable a second live client.
test('W13 disable inbound access across existing and new gateways while preserving the approved outbound read',staged,async t=>{
  const report={operation:'tools/call',name:'report_net',input:{fixture:'report-01',language:'en',date:'2028-02-29'}}
  const actor={principal:'alice',workspace:'office',account:'local',subject:'operator',bot:'ze',botRevision:'2',epoch:'7'}
  const identity={...actor,handle:'session',channel:'desktop',generation:'1',applicationKeyRef:'oskey:app',
    osAccount:'alice',profileUnlocked:true,displayName:'Alice'}
  const connections=new ConnectionRegistry(Date.now)
  const rule={capability:'mcp',operation:report.operation}
  const grant={...actor,...rule,version:'1',startsAt:new Date(0).toISOString(),expiresAt:new Date(10000).toISOString(),state:'active'}
  const grants=new GrantBook([{...grant,id:'read',scope:localScope(identity,report)},
    {...grant,id:'incoming',scope:invoiceGatewayScope(identity,report)}])
  let forwards=0
  const access={connections,connection:connections.issue('alice','desktop'),identity,sessions:new SessionTable([identity]),
    ring:new Keyring([{ref:'oskey:app',owner:'alice',locked:false}]),currentEpoch:()=>actor.epoch,
    grants,grantId:'read',ceiling:new CapabilityCeiling([rule]),now:()=>1000,
    permit:(_,e)=>{if(e.target==='reports'&&e.operation==='tools/call')forwards++;return true}}
  const {Client}=await sdk('client')
  async function attach(){
    const gateway=await openInvoiceGateway(access,'incoming',report)
    t.after(()=>gateway.close())
    const client=new Client({name:'rollback',version:'1'})
    await client.connect(gateway.transport)
    t.after(()=>client.close())
    return {gateway,client,call:()=>client.callTool({name:'preview_invoice',arguments:{}},{timeout:3000})}
  }
  const first=await attach(),other=await attach()
  assert.equal(JSON.parse((await other.call()).content[0].text).total,9500)
  assert.ok(forwards>0)
  await first.gateway.revoke()
  assert.equal(first.gateway.closed,true)
  assert.equal(grants.get('incoming').state,'revoked')
  const before=forwards
  await assert.rejects(first.call())
  await assert.rejects(other.client.listTools())
  await assert.rejects(other.call())
  await assert.rejects(openInvoiceGateway(access,'incoming',report))
  assert.equal(forwards,before)
  const direct=await openLocalOperation(access,report)
  t.after(()=>direct.close())
  assert.equal((await direct.invoke(report)).total,9500)
})
