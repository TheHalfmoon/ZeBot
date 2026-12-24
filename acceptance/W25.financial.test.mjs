// PB07. Adapt W25's offline issuer and W23.protected's W11 fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openWallet} from '../labs/wallet/index.ts'
import {financialAssistant} from '../labs/wallet/financial.ts'

const actor={workspace:'office',profile:'alice',bot:'planner',task:'purchase'}
const terms={...actor,intent:'booking',event:'show',date:'2028-09-01',zone:'east',merchant:'seller',
  alias:'ticket',card:'demo-ticket',quantity:1,currency:'SAR',start:1000,expiry:5000,cap:20000,taskCap:20000}
const quote={...terms,price:19000,fees:1000,allIn:20000,validUntil:4500,available:true,
  primarySale:true,extras:false,recurring:false,challenge:false}

function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'w25-finance-'))
  const db=new DatabaseSync(':memory:')
  const control={allowed:true,grant:true,generation:1,now:1000}
  const wallet={file:join(dir,'issuer.sqlite'),now:()=>control.now,
    issuer:generateKeyPairSync('ed25519').publicKey,seller:generateKeyPairSync('ed25519').publicKey,
    totalCap:100000,transactionCap:35000,bots:[{bot:'planner',cap:35000}],
    cards:[{card:'demo-ticket',aliases:['ticket'],balance:50000,cap:35000},
      {card:'demo-travel',aliases:['travel'],balance:90000,cap:90000}],
    permit:a=>{control.onPermit?.();return control.grant&&a.profile==='alice'}}
  const owner=openWallet(wallet)
  const bots=['ze','planner','sibling'].map((id,i)=>({
    id,name:id,role:['main','finance','travel'][i],persona:id,language:'en',voice:'default',
    instructions:i===2?'Sibling-only itinerary':'Review assigned task',tools:[],connections:[],permissions:[],
    revision:1,fallback:'off',delegates:i?[]:['planner','sibling'],maxTokensPerSession:100,maxCost:0,
    selection:{instanceId:id,account:'account-'+id,provider:'local',model:'model-'+id,
      endpoint:'http://127.0.0.1/',credential:'oskey:'+id,context:32,version:'v1',enabled:true,microUnitsPerToken:0}
  }))
  const routes=structuredClone(bots.map(p=>p.selection))
  const handles=[]
  function open(extra={}){
    const handle=financialAssistant({db,wallet,actor,intent:terms.intent,profiles:()=>bots,available:()=>routes,
      generation:()=>control.generation,authorize:(a,intent)=>control.allowed&&a.profile==='alice'&&intent==='booking',
      ...extra})
    handles.push(handle)
    return handle
  }
  t.after(()=>{
    for(const handle of handles)handle.close()
    owner.close();db.close();rmSync(dir,{recursive:true,force:true,maxRetries:4})
  })
  return {open,owner,control,db,bots,routes}
}

test('PB07 one scoped W11 finance handoff pins the quote and reserves once without submitting',async t=>{
  const f=setup(t)
  f.owner.arm(terms)
  const assistant=f.open()
  const input={...quote}
  const pending=assistant.handoff('review',input)
  input.card='demo-travel'
  const ticket=await pending
  assert.deepEqual(ticket,{request:'review',role:'finance',actor,intent:'booking'})
  assert.deepEqual(f.db.prepare('SELECT bot FROM team_scopes WHERE request=? ORDER BY bot').all('review')
    .map(r=>r.bot),['planner','ze'])
  assert.equal(f.db.prepare("SELECT count(*) n FROM team_holds WHERE status='settled'").get().n,1)
  assert.doesNotMatch(JSON.stringify(ticket),/itinerary|sibling|credential|seller/)
  await assert.rejects(assistant.handoff('review',quote))
  assert.throws(()=>assistant.reserve({...ticket}))
  assert.throws(()=>f.open().reserve(ticket))
  assert.equal(f.owner.balance(terms.card).held,0)
  assert.deepEqual(assistant.reserve(ticket),{reserved:true,state:'reserved'})
  assert.throws(()=>assistant.reserve(ticket))
  assert.equal(f.owner.status('booking').state,'reserved')
  assert.deepEqual(f.owner.balance(terms.card),{available:30000,held:20000,spent:0})
  assert.deepEqual(f.owner.balance('demo-travel'),{available:90000,held:0,spent:0})
})

test('PB07 template, wrong profile, sibling, unarmed mandate and withdrawn spending grant give no authority',async t=>{
  const f=setup(t)
  assert.throws(()=>f.open({actor:{...actor,bot:'sibling'}}))
  assert.throws(()=>f.open({actor:{...actor,profile:'other'}}))
  f.control.allowed=false
  assert.throws(()=>f.open())
  f.control.allowed=true
  const assistant=f.open()
  for(const patch of [{bot:'sibling'},{workspace:'private'},{task:'other'},{intent:'other'},{profile:'other'}])
    await assert.rejects(assistant.handoff('invalid',{...quote,...patch}))
  assert.equal(assistant.reserve(await assistant.handoff('unarmed',quote)).reserved,false)
  f.owner.arm(terms)
  const ticket=await assistant.handoff('withdrawn',quote)
  f.control.grant=false
  assert.equal(assistant.reserve(ticket).reserved,false)
  f.control.grant=true
  assert.throws(()=>assistant.reserve(ticket))
  assert.equal(f.owner.balance(terms.card).held,0)
  for(const bot of f.bots.slice(0,2))bot.permissions.push('spend')
  await assert.rejects(f.open().handoff('template',quote))
  assert.equal(f.owner.status('booking').state,'watching')
})

test('PB07 profile, generation, route, expiry and late revocation invalidate the handoff',async t=>{
  const f=setup(t)
  f.owner.arm(terms)
  const pending=f.open().handoff('inflight',quote)
  f.control.generation++
  await assert.rejects(pending)
  for(const [name,change] of [
    ['revision',()=>f.bots[1].revision++],
    ['route',()=>f.routes[1].account='other'],
    ['generation',()=>f.control.generation++],
    ['close',assistant=>assistant.close()]
  ]){
    const assistant=f.open()
    const ticket=await assistant.handoff(name,quote)
    change(assistant)
    assert.throws(()=>assistant.reserve(ticket))
    f.routes[1].account='account-planner'
  }
  const assistant=f.open()
  for(const [name,change] of [
    ['revoked',()=>f.control.allowed=false],
    ['expired',()=>f.control.now=quote.validUntil]
  ]){
    f.control.allowed=true
    const ticket=await assistant.handoff(name,quote)
    f.control.onPermit=change
    assert.equal(assistant.reserve(ticket).reserved,false)
  }
  assert.equal(f.owner.balance(terms.card).held,0)
  assert.equal(f.owner.status('booking').state,'watching')
})

test('PB07 the W11 handoff can expire during a wallet authority lookup while the quote remains fresh',async t=>{
  const f=setup(t)
  f.owner.arm(terms)
  const assistant=f.open()
  const ticket=await assistant.handoff('deadline',quote)
  const late=Date.now()+30000
  f.control.onPermit=()=>t.mock.method(Date,'now',()=>late)
  assert.equal(assistant.reserve(ticket).reserved,false)
  assert.equal(f.owner.balance(terms.card).held,0)
  assert.equal(f.owner.status('booking').state,'watching')
})
