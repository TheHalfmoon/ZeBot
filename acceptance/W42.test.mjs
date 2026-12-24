// W20 handoff fixture adapted to the W19 synthetic counter. No host input.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {hash} from 'node:crypto'
import {verifyReport} from '../packages/report/index.ts'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {CapabilityCeiling,GrantBook} from '../packages/policy/grants.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {LeaseWindow} from '../packages/fencing/index.ts'
import {openExecutor} from '../apps/executor/index.ts'

function fixture(t,platform='windows',seat='north'){
  const clock={now:1000,epoch:'7'}
  const actor={principal:'alice',workspace:'office',account:'local',subject:'operator',bot:'ze',botRevision:'2',epoch:'7'}
  const identity={...actor,handle:seat,channel:'desktop',generation:'1',applicationKeyRef:'oskey:app',
    osAccount:'alice',profileUnlocked:true,displayName:'Alice'}
  const connections=new ConnectionRegistry(()=>clock.now),sessions=new SessionTable([identity])
  const ring=new Keyring([{ref:'oskey:app',owner:'alice',locked:false}])
  const connection=connections.issue('alice','desktop')
  const grants=new GrantBook(),lease=new LeaseWindow()
  lease.accept(1,1000,20000,1000,0)
  const rules=['bell','status'].map(operation=>({capability:'simulation',operation}))
  const view={seat,platform,session:'fixture',account:'local',app:'report',window:'invoice',tab:'one',
    origin:'https://report.invalid',generation:1,foreground:true,visible:true,protected:false,
    isolated:true,online:true,consent:true,portal:true,official:true,fileRevision:1,
    get content(){throw Error('Protected content accessed')}}
  const api=openExecutor({...actor,identity,connections,connection,sessions,ring,grants,lease,
    generation:'1',currentEpoch:()=>clock.epoch,ceiling:new CapabilityCeiling(rules),now:()=>clock.now,
    owner:{privateViewAllowed:(w,p)=>w===actor.workspace&&p===actor.principal}},
    {seat,platform,observe:()=>{clock.onObserve?.();return view}})
  t.after(()=>api.close())
  grants.importState({...grants.exportState(),grants:rules.map(rule=>({...actor,...rule,id:rule.operation,
    version:'1',scope:api.scope,startsAt:new Date(0).toISOString(),expiresAt:new Date(19000).toISOString(),state:'active'}))})
  api.consent(true)
  return {api,view,clock,ring}
}
for(const [platform,action] of [['windows','open-app'],['macos','observe'],['wayland','file-preview'],
  ['x11','pointer'],['browser','browser-review']]){
  test('PD01 PD02 PD03 PD06 PD13–18 synthetic matrix '+platform,t=>{
    const {api,view}=fixture(t,platform)
    assert.equal(api.preview('shell').mode,'guide')
    assert.equal(api.preview('pay').mode,'guide')
    const p=api.preview(action)
    assert.equal(p.mode,'preview')
    const receipt=api.commit(p)
    assert.equal(receipt.count,1)
    assert.equal(receipt.target.seat,view.seat)
    assert.equal(receipt.action,action)
    assert.equal(receipt.state,'simulated')
    assert.equal(api.observe(),1)
    assert.throws(()=>api.commit(p))
    const stale=api.preview(action)
    view.consent=false
    assert.throws(()=>api.commit(stale))
    assert.equal(api.observe(),1)
    view.consent=true
    assert.throws(()=>api.commit(stale))
  })
}
test('AW42 exact foreground and origin rechecked at use, protected fields never requested',t=>{
  for(const patch of [{seat:'east'},{account:'other'},{origin:'https://other.invalid'},{tab:'other'},
    {window:'other'},{app:'other'},{session:'other'},{foreground:false},{protected:true},
    {visible:false},{isolated:false},{generation:2},{online:false}]){
    const {api,view}=fixture(t,'browser')
    const preview=api.preview('browser-review')
    Object.assign(view,patch)
    assert.throws(()=>api.commit(preview))
    assert.equal(api.observe(),0)
  }
})
test('PD16 PD17 PD18 Guide on stale files, unavailable portals and unsupported fallback',t=>{
  const {api,view}=fixture(t,'wayland')
  assert.equal(api.preview('keyboard').mode,'guide')
  const file=api.preview('file-preview')
  view.fileRevision++
  assert.throws(()=>api.commit(file))
  view.portal=false
  assert.equal(api.preview('observe').mode,'guide')
  assert.equal(api.observe(),0)
})
test('AW42 pointer motion inside grant recheck inhibits outstanding dispatch before the counter changes',t=>{
  const {api,clock}=fixture(t)
  const p=api.preview('keyboard')
  let checks=0
  clock.onObserve=()=>{
    if(++checks===2){
      clock.onObserve=undefined
      const start=performance.now()
      api.interrupt('pointer')
      t.diagnostic('synthetic veto ms '+(performance.now()-start).toFixed(3))
    }
  }
  assert.throws(()=>api.commit(p))
  assert.equal(checks,2)
  assert.equal(api.observe(),0)
  assert.equal(api.preview('keyboard').mode,'guide')
  // W19 withdraws permissions after an interrupted membership check.
  assert.throws(()=>api.readback())
  api.consent(true)
  const old=api.readback()
  api.interrupt('keyboard')
  clock.now+=3000
  assert.throws(()=>api.handback(old))
  api.handback(api.readback())
  assert.throws(()=>api.commit(p))
  assert.equal(api.observe(),0)
})
test('PA13 PD23 PD24 pointer veto, lost response and independent handback without stale input',t=>{
  const a=fixture(t),b=fixture(t,'windows','east')
  const first=a.api.preview('pointer')
  a.api.commit(first) // discard acknowledgement
  const pending=a.api.preview('keyboard')
  const other=b.api.preview('keyboard')
  a.view.online=false
  a.api.interrupt('pointer')
  assert.throws(()=>a.api.commit(pending))
  assert.throws(()=>a.api.readback())
  assert.equal(b.api.commit(other).count,1)
  a.view.online=true
  const proof=a.api.readback()
  assert.equal(proof.count,1)
  assert.throws(()=>a.api.handback(proof))
  a.clock.now+=3000
  assert.throws(()=>a.api.handback({...proof}))
  a.api.handback(proof)
  assert.throws(()=>a.api.commit(pending))
  assert.equal(a.api.observe(),1)
  assert.equal(a.api.commit(a.api.preview('keyboard')).count,2)
  assert.equal(b.api.observe(),1)
})
test('AW42 expired preview, key loss, epoch change, revocation and copied proof fail closed',t=>{
  for(const change of ['expiry','key','epoch','revoke','clone']){
    const {api,clock,ring}=fixture(t)
    const p=api.preview('open-app')
    if(change==='expiry')clock.now+=2000
    if(change==='key')ring.lock('oskey:app')
    if(change==='epoch')clock.epoch='8'
    if(change==='revoke')api.consent(false)
    assert.throws(()=>api.commit(change==='clone'?{...p}:p))
    assert.throws(()=>api.commit(p))
  }
})
for(const deadline of ['preview','grant']){
  test('AW42 final foreground observation crosses '+deadline+' deadline before input',t=>{
    const {api,clock}=fixture(t)
    if(deadline==='grant')clock.now=18000
    const p=api.preview('keyboard')
    assert.equal(p.mode,'preview')
    let checks=0
    // In this W19 fixture the tenth commit observation is the final
    // post-consumption check before send. Later checks read the result.
    clock.onObserve=()=>{
      if(++checks===10)clock.now=deadline==='grant'?19000:p.expires
    }
    assert.throws(()=>api.commit(p))
    assert.equal(checks,10)
    assert.equal(api.observe(),0)
    assert.throws(()=>api.commit(p))
  })
}
test('PA13 takeover cancels pending report and stale approval cannot recreate it',t=>{
  const {api,clock}=fixture(t)
  const preview=api.preview('report')
  assert.equal(preview.mode,'preview')
  api.interrupt('stop')
  const proof=api.readback()
  clock.now+=3000
  api.handback(proof)
  assert.throws(()=>api.commit(preview))
  assert.equal(api.observe(),0)
  assert.throws(()=>api.finishReport())
})
test('PD23 PD24 lost acknowledgement holds report dependency through reconnect and independent background verification',t=>{
  const a=fixture(t),b=fixture(t,'windows','east')
  const ticket=a.api.preview('report')
  a.api.commit(ticket) // target write succeeded; discard its acknowledgement
  a.view.online=false
  a.api.interrupt('disconnect')
  assert.throws(()=>a.api.finishReport())
  assert.throws(()=>a.api.readback())
  assert.equal(b.api.commit(b.api.preview('open-app')).count,1)
  assert.throws(()=>b.api.finishReport())
  a.view.online=true
  assert.throws(()=>a.api.finishReport())
  const proof=a.api.readback()
  assert.throws(()=>a.api.finishReport())
  a.clock.now+=3000
  assert.throws(()=>a.api.handback({...proof}))
  a.api.handback(proof)
  assert.throws(()=>a.api.commit(ticket))
  a.view.foreground=false
  a.view.visible=false
  assert.equal(a.api.preview('keyboard').mode,'guide')
  assert.equal(a.api.preview('report').mode,'guide')
  const result=a.api.finishReport()
  assert.equal(result.state,'verified')
  assert.equal(result.digest,proof.reportDigest)
  const bytes=readFileSync('fixtures/report-01.json')
  const report=JSON.parse(result.bytes)
  assert.equal(result.digest,hash('sha256',result.bytes))
  assert.equal(report.inputDigest,hash('sha256',bytes))
  const total=JSON.parse(bytes).rows.reduce((sum,[,g,d])=>sum+g-d,0)
  assert.equal(report.total,total)
  assert.equal(verifyReport(bytes,{...report,total:total+1}),false)
  assert.throws(()=>a.api.finishReport())
  assert.equal(a.api.observe(),1)
  assert.equal(b.api.observe(),1)
})
test('PD24 background report refuses lost consent, target replacement and stale grant',t=>{
  for(const patch of [{consent:false},{official:false},{account:'other'},{seat:'east'},{fileRevision:2},{protected:true}]){
    const {api,view}=fixture(t)
    api.commit(api.preview('report'))
    Object.assign(view,patch)
    assert.throws(()=>api.finishReport())
  }
  const {api}=fixture(t)
  api.commit(api.preview('report'))
  api.consent(false)
  api.consent(true)
  assert.throws(()=>api.finishReport())
})

test('W42 local measurement · two simulated seats to observed local action',async t=>{
  const a=fixture(t,'windows','north'),b=fixture(t,'windows','south')
  const ms=[]
  for(let i=0;i<100;i++){
    const {api}=i%2?a:b
    const start=performance.now()
    assert.equal(api.commit(api.preview('open-app')).count,Math.floor(i/2)+1)
    ms.push(+(performance.now()-start).toFixed(4))
  }
  const sorted=ms.toSorted((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W42',cost:0,p50:sorted[49],p95:sorted[94],ms}))
})
