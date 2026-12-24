import test from 'node:test'
import assert from 'node:assert/strict'
import {LeaseWindow} from '../packages/fencing/index.ts'

test('Lease expiry includes uncertainty and requires fresh admission',()=>{
  const w = new LeaseWindow()
  assert.equal(w.allowed(100),false)
  for(const args of [[1,100,30101,100,0],[1,103,150,100,2],[1,100,102,100,2],[1,100,150,100,NaN]]) {
    assert.throws(()=>w.accept(...args))
  }
  w.accept(1,102,150,100,2)
  assert.throws(()=>w.accept(1,104,155,104,1))
  assert.equal(w.allowed(147),true)
  assert.equal(w.allowed(148),false)
  assert.throws(()=>w.accept(2,148,156,148,0))
  assert.equal(w.allowed(101),false)
})
test('Revoke and clock regression permanently fence admitted sessions',()=>{
  for(const close of [w=>w.revoke(),w=>w.allowed(99),w=>w.allowed(NaN)]){
    const w = new LeaseWindow()
    w.accept(1,100,120,100,0)
    w.accept(2,101,125,101,0)
    close(w)
    assert.equal(w.allowed(110),false)
    assert.throws(()=>w.accept(3,111,130,111,0))
  }
})

import {generateKeyPairSync, sign, randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {Continuity,statement} from '../packages/fencing/witness.ts'

function setup(t) {
  const dir=mkdtempSync(join(tmpdir(),'zebot-w46-'))
  const path=join(dir,'authority.sqlite'), secret=randomBytes(32)
  let w=new Continuity(path,secret)
  const old=generateKeyPairSync('ed25519'), next=generateKeyPairSync('ed25519')
  const key=peer=>peer.publicKey.export({type:'spki',format:'der'}).toString('base64')
  const initial=w.create('space',key(old),'a'.repeat(64))
  t.after(()=>{w.close();rmSync(dir,{recursive:true,force:true})})
  return {initial,old,next,key,path,connect:()=>new Continuity(path,secret),get witness(){return w},reopen(){w.close();w=new Continuity(path,secret);return w.read('space')},
    move(current,command,actor=old) {
      const proof=sign(null,Buffer.from(statement(current,command)),actor.privateKey)
      return w.advance(current,command,proof)
    }}
}

test('AW46 freeze, irreversible release and lost replies fence old snapshots',t=>{
  const {initial,move,next,key,reopen}=setup(t)
  const freeze={op:'freeze',target:key(next)},release={op:'release'},accept={op:'accept'}
  const consume={op:'consume',receipt:1}
  move(initial,freeze)
  const frozen=reopen()
  assert.throws(()=>move(initial,consume))
  assert.throws(()=>move(frozen,consume))
  assert.throws(()=>move(frozen,accept,next))
  move(frozen,release)
  const released=reopen()
  assert.throws(()=>move(frozen,release))
  assert.throws(()=>move(released,consume))
  assert.throws(()=>move(released,accept))
  move(released,accept,next)
  const active=reopen()
  assert.equal(active.epoch,2)
  assert.throws(()=>move(active,consume))
  assert.throws(()=>move(initial,consume))
  move(active,consume,next)
  const pending=reopen()
  assert.throws(()=>move(active,consume,next))
  assert.throws(()=>move(pending,{op:'consume',receipt:2},next))
  assert.throws(()=>move(pending,{op:'freeze',target:initial.owner},next))
  const settled=move(pending,{op:'settle',digest:'b'.repeat(64)},next)
  assert.equal(settled.floor,1)
  assert.throws(()=>move(settled,consume,next))
})

test('A late correction supersedes frozen handoff and corrupt storage fails closed',t=>{
  const {initial,move,next,key,reopen,path,witness}=setup(t)
  const frozen=move(initial,{op:'freeze',target:key(next)})
  const revised=move(frozen,{op:'checkpoint',digest:'b'.repeat(64)})
  assert.equal(revised.phase,'frozen')
  assert.throws(()=>move(frozen,{op:'release'}))
  assert.throws(()=>move(revised,{op:'release'},next))
  assert.throws(()=>move(revised,{op:'consume',receipt:1}))
  assert.deepEqual(reopen(),revised)
  witness.close()
  const db=new DatabaseSync(path)
  db.exec("UPDATE continuity SET mac='invalid'")
  db.close()
  assert.throws(()=>reopen(),/witness/)
})

test('Shared witness serializes competing snapshots and isolates workspaces',t=>{
  const {initial,witness,connect,old,move}=setup(t)
  const other=witness.create('other',initial.owner,initial.digest)
  const command={op:'consume',receipt:1}
  const rival=connect()
  try {
    const competing=rival.read(initial.workspace)
    const signature=sign(null,Buffer.from(statement(competing,command)),old.privateKey)
    assert.throws(()=>rival.advance(other,command,signature),/proof/)
    move(initial,command)
    assert.throws(()=>rival.advance(competing,command,signature),/stale/)
    assert.equal(rival.read('other').floor,0)
    assert.equal(rival.read('space').phase,'pending')
    assert.throws(()=>witness.create('space',initial.owner,initial.digest))
    assert.throws(()=>rival.read('missing'),/witness/)
  } finally {rival.close()}
})

import {cpSync,mkdirSync} from 'node:fs'
import {openOwner} from '../apps/owner/index.ts'
import {reportHold,advanceMemory,advanceSnapshot,ownerSnapshot} from '../packages/fencing/snapshot.ts'

test('AW46 whole W05 rollback cannot sign over a newer image at any transfer cut',t=>{
  const f=setup(t)
  const root=join(f.path,'..')
  const image=name=>({database:join(root,name,'data','owner.sqlite'),witnessDirectory:join(root,name,'proof')})
  const source=image('source'), stale=image('stale'), target=image('target')
  const workspace='space'
  for(const part of ['data','proof']) mkdirSync(join(root,'source',part),{recursive:true})
  const open=()=>openOwner({...source,workspace,profile:'profile-synthetic',ownerKey:'owner-key-1',wallClock:()=>1000})
  const first=open()
  first.close()
  cpSync(join(root,'source'),join(root,'stale'),{recursive:true})
  const owner=open()
  try {
    assert.ok(owner.submit({principal:'alice',channel:'local',originalId:'job',commandId:'job',
      content:'synthetic',run:'run-1'}).ok)
  } finally {owner.close()}
  cpSync(join(root,'source'),join(root,'target'),{recursive:true})
  const digest=ownerSnapshot(source,workspace)
  assert.equal(ownerSnapshot(target,workspace),digest)
  assert.notEqual(ownerSnapshot(stale,workspace),digest)
  const initial=f.move(f.initial,{op:'checkpoint',digest})
  const step=(image,state,command,peer=f.old)=>advanceSnapshot(f.witness,image,state,command,
    sign(null,Buffer.from(statement(state,command)),peer.privateKey))
  const freeze={op:'freeze',target:f.key(f.next)}, release={op:'release'}, accept={op:'accept'}
  const consume={op:'consume',receipt:1}
  assert.throws(()=>step(stale,initial,freeze),/mismatch/)
  assert.throws(()=>step(target,initial,consume,f.next),/proof/)
  step(source,initial,freeze)
  const frozen=f.reopen()
  assert.throws(()=>step(stale,frozen,release),/mismatch/)
  assert.throws(()=>step(source,frozen,consume),/fenced/)
  assert.throws(()=>step(target,frozen,consume,f.next),/proof/)
  step(source,frozen,release)
  const released=f.reopen()
  assert.throws(()=>step(source,released,consume),/fenced/)
  assert.throws(()=>step(target,released,consume,f.next),/proof/)
  assert.throws(()=>step(stale,released,accept,f.next),/mismatch/)
  assert.throws(()=>step({...target,witnessDirectory:join(root,'missing')},released,accept,f.next),/invalid/)
  step(target,released,accept,f.next)
  const active=f.reopen()
  assert.throws(()=>step(source,initial,consume),/stale/)
  assert.throws(()=>step(source,active,consume),/proof/)
  assert.throws(()=>step(stale,active,consume,f.next),/mismatch/)
  assert.throws(()=>step(stale,active,{op:'checkpoint',digest:ownerSnapshot(stale,workspace)},f.next),/unsupported/)
  step(target,active,consume,f.next)
  assert.equal(f.reopen().phase,'pending')
  assert.throws(()=>step(target,active,consume,f.next),/stale/)
})

import {localAnchor} from '../packages/fencing/anchor.ts'
test('W46 independent anchor rejects a complete old witness, concurrent restoration and unanchored access',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-anchor-'))
  const secret=randomBytes(32),keys=generateKeyPairSync('ed25519')
  const owner=keys.publicKey.export({type:'spki',format:'der'}).toString('base64')
  const headPath=join(root,'outside.sqlite'),file=join(root,'witness.sqlite'),copy=join(root,'restored.sqlite')
  let anchor=localAnchor(headPath)
  t.after(()=>{anchor.close();rmSync(root,{recursive:true,force:true})})
  const original=new Continuity(file,secret,anchor)
  const start=original.create('workspace',owner,'a'.repeat(64))
  original.close()
  cpSync(file,copy)
  const before=new Continuity(copy,secret,anchor)
  const current=new Continuity(file,secret,anchor)
  const action={op:'consume',receipt:1}
  const signature=sign(null,Buffer.from(statement(start,action)),keys.privateKey)
  try{
    assert.deepEqual(before.read('workspace'),start)
    current.advance(start,action,signature)
    assert.throws(()=>before.advance(start,action,signature),/anchor mismatch/)
  }finally{current.close();before.close()}
  anchor.close()
  anchor=localAnchor(headPath)
  const stale=new Continuity(copy,secret,anchor)
  const live=new Continuity(file,secret,anchor)
  const noAnchor=new Continuity(file,secret)
  try{
    assert.throws(()=>stale.read('workspace'),/anchor mismatch/)
    assert.throws(()=>noAnchor.read('workspace'),/invalid witness/)
    assert.equal(live.read('workspace').phase,'pending')
    assert.throws(()=>live.advance(start,action,signature),/stale/)
  }finally{stale.close();live.close();noAnchor.close()}
})
test('W46 anchor loss, refusal and lost acknowledgement never silently re-provision',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-loss-'))
  const secret=randomBytes(32),keys=generateKeyPairSync('ed25519')
  const owner=keys.publicKey.export({type:'spki',format:'der'}).toString('base64')
  const backing=localAnchor(join(root,'outside.sqlite'))
  let mode='normal'
  const boundary={current:backing.current,replace(...args){
    if(mode==='refuse')return false
    const applied=backing.replace(...args)
    if(mode==='lost')throw Error('response lost')
    return applied
  }}
  const w=new Continuity(join(root,'state.sqlite'),secret,boundary)
  const duplicate=new Continuity(join(root,'new.sqlite'),secret,boundary)
  t.after(()=>{duplicate.close();w.close();backing.close();rmSync(root,{recursive:true,force:true})})
  const state=w.create('office',owner,'b'.repeat(64))
  assert.throws(()=>duplicate.create('office',owner,state.digest),/already/)
  const action={op:'consume',receipt:1}
  const advance=()=>w.advance(state,action,sign(null,Buffer.from(statement(state,action)),keys.privateKey))
  mode='refuse'
  assert.throws(advance,/stale anchor/)
  assert.deepEqual(w.read('office'),state)
  mode='lost'
  assert.throws(advance,/response lost/)
  assert.throws(advance,/anchor mismatch/)
})

import {readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {hash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {createReportSession} from '../packages/report/durable.ts'
import {dispatchSnapshot,settleSnapshot,openReportFence} from '../packages/fencing/snapshot.ts'

function dispatchFixture(t,expire=false){
  const f=JSON.parse(readFileSync('fixtures/W05.json','utf8'))
  const root=mkdtempSync(join(tmpdir(),'ze-live-fence-'))
  const folder=join(root,'profile')
  const backup=join(root,'backup')
  mkdirSync(join(folder,'data'),{recursive:true})
  let late=false, offset=0
  const options={database:join(folder,'data','owner.sqlite'),witnessDirectory:join(folder,'proof'),
    workspace:f.workspace,ownerKey:f.ownerKey,profile:f.profile,wallClock:()=>late?(expire==='rollback'?f.clock.wall-1:f.grant.expires):f.clock.wall+offset}
  mkdirSync(options.witnessDirectory,{recursive:true})
  const owner=openOwner(options)
  try{
    assert.ok(owner.addGrant(f.grant).ok)
    assert.ok(owner.addBudget({id:f.budget.id,cap:f.budget.cap}).ok)
    assert.ok(owner.submit({principal:f.principal,channel:f.channel,originalId:f.command.originalId,
      commandId:f.command.id,content:f.command.text,run:f.command.run}).ok)
    assert.ok(owner.reserveEffect({...f.effect,budget:f.budget.id}).ok)
  }finally{owner.close()}
  cpSync(folder,backup,{recursive:true})
  const pair=generateKeyPairSync('ed25519')
  const key=pair.publicKey.export({format:'der',type:'spki'}).toString('base64')
  const anchor=localAnchor(join(root,'head.sqlite'))
  const secret=randomBytes(32)
  const database=join(root,'witness.sqlite')
  let authority=new Continuity(database,secret,anchor)
  t.after(()=>{authority.close();anchor.close();rmSync(root,{recursive:true,force:true,maxRetries:5})})
  const initial=authority.create(f.workspace,key,ownerSnapshot(options,f.workspace))
  const current=anchor.current
  let reads=0
  anchor.current=workspace=>{
    if(expire&&++reads===2)late=true
    return current(workspace)
  }
  const action={op:'consume',receipt:1,effect:f.effect.id}
  const signature=sign(null,Buffer.from(statement(initial,action)),pair.privateKey)
  const sends=[]
  const dispatch=(request=action,proof=signature)=>dispatchSnapshot(authority,options,initial,request,proof,effect=>{sends.push(effect.id)})
  const approve=request=>sign(null,Buffer.from(statement(initial,request)),pair.privateKey)
  const observation={businessKey:f.effect.businessKey,attempt:1,digest:f.effect.actionHash}
  const reconcile=result=>{
    const gate=openOwner(options)
    try{return gate.reconcile(action.effect,()=>result)}finally{gate.close()}
  }
  const settle=(state,seen=observation,proof)=>{
    const command={op:'settle',digest:ownerSnapshot(options,f.workspace)}
    return settleSnapshot(authority,options,state,seen,proof??sign(null,Buffer.from(statement(state,command)),pair.privateKey))
  }
  return {dispatch,sends,action,initial,authority,approve,observation,reconcile,settle,
    retryCurrent(){
      const current=authority.read(f.workspace)
      const proof=sign(null,Buffer.from(statement(current,action)),pair.privateKey)
      return dispatchSnapshot(authority,options,current,action,proof,effect=>sends.push(effect.id))
    },
    narrow(kind){
      let command
      if(kind==='freeze'){
        const target=generateKeyPairSync('ed25519').publicKey.export({format:'der',type:'spki'}).toString('base64')
        command={op:'freeze',target}
      }else{
        const gate=openOwner(options)
        try{
          if(kind==='disable')assert.ok(gate.revokeGrant(f.grant.id).ok)
          else {
            assert.ok(gate.stop(f.command.run,kind).ok)
            if(kind==='correction')assert.ok(gate.submit({principal:f.principal,channel:f.channel,
              originalId:'replacement',commandId:'corrected',content:'review only',run:'updated'}).ok)
          }
        }finally{gate.close()}
        command={op:'checkpoint',digest:ownerSnapshot(options,f.workspace)}
        assert.notEqual(command.digest,initial.digest)
      }
      return authority.advance(initial,command,approve(command))
    },elapse(ms){offset=ms},restore(){
    authority.close()
    authority=new Continuity(database,secret,anchor)
    rmSync(folder,{recursive:true,force:true})
    cpSync(backup,folder,{recursive:true})
    return authority.read(f.workspace)
  }}
}

test('W46 anchored W05 dispatch holds an uncertain send across complete local restoration',t=>{
  const {dispatch,sends,action,restore}=dispatchFixture(t)
  assert.throws(()=>dispatch({...action,receipt:2}),/proof/)
  const {pending,result,invoked}=dispatch()
  assert.equal(invoked,true)
  assert.equal(pending.pendingEffect,action.effect)
  assert.equal(pending.phase,'pending')
  assert.equal(result.outcome,'unknown')
  assert.deepEqual(sends,[action.effect])
  assert.deepEqual(restore(),pending)
  assert.throws(()=>dispatch(),/stale/)
  assert.deepEqual(sends,[action.effect])
})

test('W46 an approved but missing reservation cannot consume a receipt',t=>{
  const {dispatch,action,approve,authority,initial,sends}=dispatchFixture(t)
  const absent={...action,effect:'missing'}
  assert.throws(()=>dispatch(absent,approve(absent)),/ineligible/)
  assert.deepEqual(authority.read(initial.workspace),initial)
  assert.deepEqual(sends,[])
})

test('W46 late external head check cannot extend the W05 executor permit',t=>{
  const {dispatch,sends,action}=dispatchFixture(t,true)
  const {pending,result,invoked}=dispatch()
  assert.equal(pending.pendingEffect,action.effect)
  assert.equal(result.outcome,'unknown')
  assert.equal(invoked,false)
  assert.deepEqual(sends,[])
})

test('W46 clock rollback during final authority read refuses executor entry',t=>{
  const {dispatch,sends}=dispatchFixture(t,'rollback')
  const {pending,invoked}=dispatch()
  assert.equal(pending.phase,'pending')
  assert.equal(invoked,false)
  assert.deepEqual(sends,[])
})

test('W46 signed image survives normal elapsed time but refuses pre-entry clock rollback',t=>{
  const {dispatch,elapse,authority,initial,action,sends}=dispatchFixture(t)
  elapse(-1)
  assert.throws(()=>dispatch(),/clock/)
  assert.deepEqual(authority.read(initial.workspace),initial)
  elapse(1)
  assert.throws(()=>dispatch({...action,receipt:2}),/proof/)
  assert.equal(dispatch().invoked,true)
  assert.deepEqual(sends,[action.effect])
})

test('W46 only independently reconciled W05 state can clear the signed effect hold',t=>{
  const {dispatch,observation,authority,reconcile,settle,sends,action}=dispatchFixture(t)
  const {pending}=dispatch()
  reconcile({result:'unknown'})
  assert.throws(()=>settle(pending),/unreconciled/)
  assert.equal(reconcile({result:'present',digest:observation.digest}).outcome,'verified')
  for(const patch of [{attempt:2},{businessKey:'other'},{digest:'0'.repeat(64)}])
    assert.throws(()=>settle(pending,{...observation,...patch}),/unverified/)
  assert.throws(()=>settle(pending,observation,Buffer.alloc(64)),/proof/)
  assert.deepEqual(authority.read(pending.workspace),pending)
  const active=settle(pending)
  assert.equal(active.phase,'active')
  assert.equal(active.floor,1)
  assert.equal(Object.hasOwn(active,'pendingEffect'),false)
  assert.throws(()=>settle(pending),/stale/)
  assert.deepEqual(sends,[action.effect])
})

test('W46 admitted report session reuses its W05 locks and requires signed recovery before a single write',async t=>{
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'ze-report-fence-')))
  const root=join(dir,'profile'),backup=join(dir,'backup'),workspace='report-workspace'
  const image={database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness')}
  const anchor=localAnchor(join(dir,'anchor.sqlite'))
  const authority=new Continuity(join(dir,'coord.sqlite'),randomBytes(32),anchor)
  let live
  t.after(()=>{live?.close();authority.close();anchor.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  const pair=generateKeyPairSync('ed25519')
  const key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64')
  const approve=(state,action)=>sign(null,Buffer.from(statement(state,action)),pair.privateKey)
  const id='desk-en-20261223-1',ref='report-'+id,effect='effect-'+id
  const request={root,id,language:'en',date:'2026-12-23',input:join(process.cwd(),'fixtures','report-01.json')}
  const prepare=createReportSession(root)
  mkdirSync(root)
  let encoded,digest
  try{
    const prepared=prepare.run('prepare',request)
    assert.equal(prepared.state,'prepared')
    encoded=JSON.stringify(prepared.report)+'\n'
    digest=hash('sha256',encoded)
    const owner=prepare.authority()
    assert.ok(owner.addGrant({id:'grant-'+id,subject:'report-operator',scopeRef:ref,version:1,
      device:'local',expires:Date.now()+60000}).ok)
    assert.ok(owner.reserveEffect({run:'run-'+id,id:effect,step:'write',rev:1,businessKey:ref,
      executor:'report-writer',actionHash:digest,grantRef:'grant-'+id}).ok)
  }finally{prepare.close()}
  cpSync(root,backup,{recursive:true})
  const initial=authority.create(workspace,key,ownerSnapshot(image,workspace))
  const action={op:'consume',receipt:1,effect}
  const sends=[]
  const write=entry=>{
    sends.push(entry.businessKey)
    writeFileSync(join(root,'reports',ref+'.json'),encoded,{flag:'wx',flush:true})
    // Simulate the loss of the write acknowledgment.
  }
  assert.throws(()=>openReportFence(authority,join(dir,'missing'),initial))
  assert.throws(()=>openReportFence(authority,root,{...initial,sequence:2}),/admission/)
  await delay(40)
  live=openReportFence(authority,root,initial)
  const checkExclusive=()=>{
    const rival=createReportSession(root)
    try{assert.throws(()=>rival.resume(),/another owner/)}finally{rival.close()}
  }
  checkExclusive()
  assert.throws(()=>live.dispatch(initial,action,approve(initial,action),write),/unapproved/)
  assert.deepEqual(authority.read(workspace),initial)
  const update={op:'checkpoint',digest:ownerSnapshot(image,workspace)}
  const current=authority.advance(initial,update,approve(initial,update))
  assert.throws(()=>live.dispatch(current,action,approve(initial,action),write),/proof/)
  const proof=approve(current,action)
  const {pending,invoked,result}=live.dispatch(current,action,proof,write)
  assert.equal(invoked,true)
  assert.equal(result.outcome,'unknown')
  assert.deepEqual(sends,[ref])
  checkExclusive()
  live.close()
  assert.throws(()=>live.dispatch(current,action,proof,write),/PROFILE/)
  const recover=createReportSession(root)
  try{assert.equal(recover.run('recover',request).state,'verified')}finally{recover.close()}
  const settle={op:'settle',digest:ownerSnapshot(image,workspace)}
  const active=settleSnapshot(authority,image,pending,{businessKey:ref,attempt:1,digest},approve(pending,settle))
  assert.equal(active.floor,1)
  rmSync(root,{recursive:true,force:true})
  cpSync(backup,root,{recursive:true})
  assert.throws(()=>openReportFence(authority,root,initial),/stale admission/)
  assert.throws(()=>openReportFence(authority,root,active),/snapshot mismatch/)
  assert.deepEqual(sends,[ref])
})

import {openApprovedReport} from '../packages/fencing/snapshot.ts'
import {ConnectionRegistry} from '../packages/policy/session.ts'
import {existsSync} from 'node:fs'

for(const scenario of ['approved','revoke','cancel','abort','bad signature']){
  test('W46 private inbox through the admitted report owner · '+scenario,t=>{
    const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'ze-inbox-fence-')))
    const root=join(dir,'profile'),workspace='report-workspace'
    const image={database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness')}
    const anchor=localAnchor(join(dir,'anchor.sqlite'))
    const authority=new Continuity(join(dir,'coord.sqlite'),randomBytes(32),anchor)
    let live
    t.after(()=>{live?.close();authority.close();anchor.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
    const pair=generateKeyPairSync('ed25519')
    const key=pair.publicKey.export({type:'spki',format:'der'}).toString('base64')
    const approve=(state,action)=>sign(null,Buffer.from(statement(state,action)),pair.privateKey)
    const id='desk-en-approved-1',ref='report-'+id
    const request={root,id,language:'en',date:'2026-12-23',input:join(process.cwd(),'fixtures','report-01.json')}
    mkdirSync(root)
    const prepare=createReportSession(root)
    try{assert.equal(prepare.run('prepare',request).state,'prepared')}finally{prepare.close()}
    const abort=new AbortController()
    request.signal=abort.signal
    const backup=join(dir,'backup')
    cpSync(root,backup,{recursive:true})
    const path=join(root,'reports',ref+'.json')
    const initial=authority.create(workspace,key,ownerSnapshot(image,workspace))
    const registry=new ConnectionRegistry(()=>performance.now())
    const reviewer=registry.issue('report-operator','report-inbox'),desktop=registry.issue('report-operator','report-desktop')
    const signs=[]
    const access={registry,desktop,reviewer,authorize(state,action){
      signs.push(action.op)
      if(action.op==='consume'&&scenario==='abort')abort.abort()
      if(action.op==='consume'&&scenario==='revoke')registry.close(desktop)
      if(scenario==='bad signature')return Buffer.alloc(64)
      return approve(state,action)
    }}
    const expires=Date.now()+60000
    assert.throws(()=>openApprovedReport(authority,initial,{...access,desktop:reviewer},request,expires),/Expired/)
    assert.throws(()=>openApprovedReport(authority,initial,access,{...request,signal:AbortSignal.abort()},expires),{name:'AbortError'})
    live=openApprovedReport(authority,initial,access,request,expires)
    const {ticket}=live
    assert.throws(()=>live.approveAndSave({...ticket,revision:ticket.revision+1}),/Invalid approval/)
    assert.deepEqual(signs,[])
    if(scenario==='cancel'){
      assert.equal(live.cancel().state,'cancelled')
      assert.throws(()=>live.approveAndSave(ticket))
      assert.deepEqual(signs,['checkpoint'])
      assert.equal(existsSync(path),false)
      live.close()
      const successor=authority.read(workspace)
      rmSync(root,{recursive:true,force:true})
      cpSync(backup,root,{recursive:true})
      assert.throws(()=>openApprovedReport(authority,initial,access,request,expires),/stale admission/)
      assert.throws(()=>openApprovedReport(authority,successor,access,request,expires),/snapshot mismatch/)
      return
    }
    if(scenario==='approved'){
      const saved=live.approveAndSave(ticket)
      assert.equal(saved.state,'verified')
      assert.equal(hash('sha256',readFileSync(path)),saved.receipt.digest)
    }else{
      assert.throws(()=>live.approveAndSave(ticket))
      assert.equal(existsSync(path),false)
    }
    assert.throws(()=>live.approveAndSave(ticket),/Invalid approval/)
    live.close()
    const pending=authority.read(workspace)
    if(scenario==='bad signature'){
      assert.deepEqual(pending,initial)
      assert.deepEqual(signs,['checkpoint'])
      return
    }
    assert.deepEqual(signs,['checkpoint','consume'])
    assert.equal(pending.phase,'pending')
    assert.equal(pending.pendingEffect,'effect-'+id)
    assert.throws(()=>reportHold(authority,{...access,desktop:reviewer},'en'),/Expired/)
    if(scenario==='approved'){
      assert.deepEqual(reportHold(authority,access,'en'),{state:'held',message:'Save result unconfirmed. Verify the report before trying again.'})
      assert.match(reportHold(authority,access,'ar').message,/الحفظ/)
    }
    assert.throws(()=>openReportFence(authority,root,initial),/stale admission/)
    if(scenario==='approved'){
      const observation={businessKey:ref,attempt:1,digest:hash('sha256',readFileSync(path))}
      const settle={op:'settle',digest:ownerSnapshot(image,workspace)}
      assert.equal(settleSnapshot(authority,image,pending,observation,approve(pending,settle)).floor,1)
      assert.equal(reportHold(authority,access,'en'),null)
    }else assert.deepEqual(authority.read(workspace),pending)
  })
}

for(const kind of ['stop','correction','disable','freeze']){
  test('Q27 W46 same-epoch rollback after '+kind+' cannot revive queued effect',t=>{
    const x=dispatchFixture(t)
    x.elapse(5)
    const acknowledged=x.narrow(kind)
    assert.equal(acknowledged.epoch,x.initial.epoch)
    x.elapse(0)
    assert.deepEqual(x.restore(),acknowledged)
    assert.throws(()=>x.dispatch(),/stale|mismatch|fenced/)
    assert.deepEqual(x.sends,[])
    assert.deepEqual(x.restore(),acknowledged)
    assert.throws(()=>x.dispatch(),/stale|mismatch|fenced/)
    assert.throws(()=>x.retryCurrent(),/mismatch|fenced/)
    assert.deepEqual(x.sends,[])
  })
}

// Adapt W12 AW12 with the Nod E06 synthetic report and surviving
// erasure ledger. See packages/memory/NOD-LICENSE.txt and NOD-NOTICE.txt.
import {Memory} from '../packages/memory/index.ts'
test('Q01 W46 erasing a fact invalidates the passive copy before release',t=>{
  const f=setup(t)
  const {report,owner}=JSON.parse(readFileSync('fixtures/W12.json','utf8'))
  const store=new Memory({profile:'synthetic',file:f.path+'.facts',ledger:f.path+'.ledger',now:()=>1,
    active:({subject})=>subject==='alice',source:(_,ref,page)=>ref==='report'?report[page-1]:undefined})
  try{
    const note={source:'report',page:1,text:report[0],expires:50,consent:true,kind:'project'}
    const gone=store.save(owner,note)
    const kept=store.save(owner,{...note,page:2,text:report[1]})
    const capture=()=>store.export(owner)
    const checkpoint=(state,copy)=>f.move(state,{op:'checkpoint',digest:hash('sha256',JSON.stringify(copy))})
    const passive=capture()
    const frozen=f.move(checkpoint(f.initial,passive),{op:'freeze',target:f.key(f.next)})
    store.erase(owner,gone,1)
    const updated=capture()
    assert.deepEqual(updated.map(x=>x.id),[kept])
    const transfer=(state,command,pair)=>advanceMemory(f.witness,state,command,
      sign(null,Buffer.from(statement(state,{op:command.op})),pair.privateKey))
    assert.throws(()=>transfer(frozen,{op:'release',capture},f.old),/memory snapshot mismatch/)
    const revised=checkpoint(frozen,updated)
    assert.throws(()=>f.move(frozen,{op:'release'}),/stale/)
    const released=transfer(revised,{op:'release',capture},f.old)
    assert.throws(()=>transfer(released,{op:'accept',incoming:passive},f.next),/memory snapshot mismatch/)
    const active=transfer(released,{op:'accept',incoming:updated},f.next)
    assert.notEqual(active.digest,hash('sha256',JSON.stringify(passive)))
    assert.equal(active.digest,hash('sha256',JSON.stringify(updated)))
    assert.equal(store.notify(owner,gone),undefined)
  }finally{store.close()}
})
