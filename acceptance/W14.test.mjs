// E08, Nod integrations.test.ts:5946. Adapt owned saved-account discovery
// to the W13.rollback modern loopback fixture and W13.authority W04 actors.
import test from 'node:test'
import assert from 'node:assert/strict'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {httpPeer} from './W13-peer.mjs'
import {connectionCenter} from '../apps/connections/index.mjs'

const staged={skip:!process.env.ZEBOT_MCP_STAGE,timeout:15000}
const uri='synthetic://local/report',profile='2026-07-28'
async function fixture(t,id){
  const wire=[],started=Promise.withResolvers(),resume=Promise.withResolvers()
  t.after(()=>resume.resolve())
  const state={wire,started,resume,wider:false,active:true,revocations:0}
  const peer=await httpPeer(t,undefined,({id:key,method,params},res)=>{
    wire.push(method)
    const send=data=>res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({
      jsonrpc:'2.0',id:key,result:{resultType:'complete',ttlMs:0,cacheScope:'private',
        _meta:{'io.modelcontextprotocol/serverInfo':{name:id,version:'1'}},...data}}))
    if(method==='server/discover')send({supportedVersions:[profile],capabilities:{resources:{}}})
    else if(method==='resources/list')send({resources:[{uri,name:'Report'},
      ...(state.wider?[{uri:uri+'/extra',name:'Extra'}]:[])]})
    else if(method==='resources/read'){
      started.resolve(params.uri)
      resume.promise.then(()=>send({contents:[{uri:params.uri,text:id}],nextCursor:id+'-private'}))
    }else return false
    return true
  })
  const identity={principal:'alice',workspace:'office',account:id,subject:id,bot:'ze',botRevision:'2',epoch:'7',
    handle:id,channel:'desktop',generation:'1',applicationKeyRef:'oskey:app',osAccount:'alice',
    profileUnlocked:true,displayName:'Sales'}
  const connections=new ConnectionRegistry(Date.now)
  const access={connections,connection:connections.issue('alice','desktop'),identity,sessions:new SessionTable([identity]),
    ring:new Keyring([{ref:'oskey:app',owner:'alice',locked:false}]),currentEpoch:()=> '7',
    permit:actor=>state.active&&actor.account===id}
  const selection={id,broker:'direct',endpoint:peer.endpoint}
  const entry={...selection,region:'SA',label:'Sales',destination:'local',version:'1.0.0',
    peer:{...peer,profile},access,revoke(){state.active=false;state.revocations++}}
  return {...state,state,selection,entry}
}

async function install(center,f){
  const review=await center.inspect(f.selection)
  assert.equal(review.id,f.selection.id)
  assert.equal(review.catalog['resources/'+uri].name,'Report')
  center.approve(f.selection,review.ticket,uri)
  return review
}

test('AW14 PF17–PF27 Q09 same labels, revoke in flight, inspect changed scopes and reprobe',staged,async t=>{
  const a=await fixture(t,'east'),b=await fixture(t,'west')
  const center=connectionCenter('alice',[a.entry,b.entry])
  t.after(()=>center.close())
  assert.deepEqual(center.search('sales','SA').map(x=>x.id),['east','west'])
  assert.deepEqual(center.search('sales','GB'),[])
  assert.ok(!JSON.stringify(center.search('','SA')).includes(a.entry.peer.token))
  for(const change of [{id:'Sales'},{endpoint:b.selection.endpoint},{broker:'hosted'}])
    await assert.rejects(center.inspect({...a.selection,...change}))
  assert.deepEqual(a.wire,[])
  const ar=await install(center,a)
  const br=await install(center,b)
  assert.throws(()=>center.approve(b.selection,ar.ticket,uri))
  const rejected=assert.rejects(center.read(a.selection))
  const other=center.read(b.selection)
  assert.deepEqual(await Promise.all([a.started.promise,b.started.promise]),[uri,uri])
  await center.revoke(a.selection)
  a.resume.resolve()
  b.resume.resolve()
  await rejected
  assert.equal(await other,'west')
  assert.equal(a.state.revocations,1)
  assert.equal(b.state.revocations,0)
  assert.deepEqual(center.search('','SA').map(x=>x.status),['revoked','ready'])
  await assert.rejects(center.inspect(a.selection))
  await assert.rejects(center.read(a.selection))
  assert.equal(await center.read(b.selection),'west')
  b.state.wider=true
  await assert.rejects(center.read(b.selection))
  assert.equal(b.wire.filter(x=>x==='resources/read').length,2)
  assert.equal(center.search('west','SA')[0].status,'review')
  const changed=await center.inspect(b.selection)
  assert.ok(changed.catalog['resources/'+uri+'/extra'])
  assert.throws(()=>center.approve(b.selection,br.ticket,uri))
  await assert.rejects(center.read(b.selection))
  center.approve(b.selection,changed.ticket,uri)
  assert.equal(await center.probe(b.selection),'ready')
  assert.equal(await center.read(b.selection),'west')
  b.state.wider=false
  await assert.rejects(center.probe(b.selection))
  await assert.rejects(center.read(b.selection))
  assert.equal(b.wire.filter(x=>x==='resources/read').length,3)
  await center.revoke(b.selection)
  await center.revoke(a.selection)
  assert.deepEqual([a.state.revocations,b.state.revocations],[1,1])
})

test('W14 inspect requires the owned account and revocation outside the center invalidates consent',staged,async t=>{
  const a=await fixture(t,'east')
  assert.throws(()=>connectionCenter('bob',[a.entry]))
  assert.throws(()=>connectionCenter('alice',[a.entry,a.entry]))
  assert.throws(()=>connectionCenter('alice',[{...a.entry,id:'west'}]))
  const center=connectionCenter('alice',[a.entry])
  t.after(()=>center.close())
  const first=await center.inspect(a.selection)
  await assert.rejects(center.read(a.selection))
  assert.throws(()=>center.approve(a.selection,first.ticket,uri+'/extra'))
  center.approve(a.selection,first.ticket,uri)
  a.state.active=false
  await assert.rejects(center.read(a.selection))
  a.state.active=true
  await assert.rejects(center.read(a.selection))
  assert.ok(!a.wire.includes('resources/read'))
})

test('W14 restoring authority after denied approval requires a fresh inspection',staged,async t=>{
  const a=await fixture(t,'east')
  const center=connectionCenter('alice',[a.entry])
  t.after(()=>center.close())
  const first=await center.inspect(a.selection)
  a.state.active=false
  assert.throws(()=>center.approve(a.selection,first.ticket,uri))
  a.state.active=true
  assert.throws(()=>center.approve(a.selection,first.ticket,uri))
  await assert.rejects(center.read(a.selection))
  assert.ok(!a.wire.includes('resources/read'))
  const next=await install(center,a)
  assert.notEqual(next.ticket,first.ticket)
  a.resume.resolve()
  assert.equal(await center.read(a.selection),'east')
})

test('W14 local account inspection through successful re-probe', {...staged,timeout:120000},async t=>{
  const accounts=[await fixture(t,'east'),await fixture(t,'west')]
  const center=connectionCenter('alice',accounts.map(a=>a.entry))
  t.after(()=>center.close())
  const samples=[]
  let seed=712
  for(let i=0;i<100;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const account=accounts[seed>>>31]
    const before=performance.now()
    await install(center,account)
    assert.equal(await center.probe(account.selection),'ready')
    samples.push(Number((performance.now()-before).toFixed(3)))
  }
  const p95=samples.toSorted((a,b)=>a-b)[94]
  t.diagnostic(JSON.stringify({scope:'P4 local modern HTTP, two prestarted peers, synthetic consent',samples,p95}))
  assert.ok(p95<=2000)
})
