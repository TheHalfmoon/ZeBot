// Disposable W10 worker. Invoked only by acceptance/W10.test.mjs.
// Adapted W06, W07, W08 and W09 fixtures. See README.md.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import dgram from 'node:dgram'
import {syncBuiltinESMExports} from 'node:module'
import {subscribe} from 'node:diagnostics_channel'
import {hash,randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createReportSession} from '../../packages/report/durable.ts'
import {reportThread} from '../../packages/report/thread.ts'
import {Teaching} from '../../packages/teach/index.ts'
import {ConnectionRegistry} from '../../packages/policy/session.ts'
import {DecisionInbox} from '../../apps/inbox/index.ts'
import {reportProposal,saveApproved} from '../../apps/inbox/report.ts'
import {localAnchor} from '../../packages/fencing/anchor.ts'
import {openSchedules} from '../../packages/schedules/index.ts'

async function trial(root:string,input:string,sibling:string,mode:string,language:'en'|'ar'){
  const emit=(data:unknown)=>fs.writeSync(1,JSON.stringify(data)+'\n')
  // The Node 26 permission model disables fsync. The parent also runs a
  // distinct permission-denied W06 reader. Keep real fsync in this child.
  let connections=0,reads=0,writes=0,deliveries=0
  const blocked=():never=>{connections++;throw Error('Network denied')}
  net.Socket.prototype.connect=blocked
  dgram.createSocket=blocked
  globalThis.fetch=blocked
  for(const channel of ['net.client.socket','undici:request:create','http.client.request.start'])
    subscribe(channel,()=>{connections++})
  const finish=(state:string)=>emit({mode,state,connections,reads,writes,deliveries})
  const cut=(point:string)=>{
    if(mode===point){finish(point);process.exit(86)}
  }
  const id='evt1',effect='effect-'+id,principal='report-operator',workspace='report-workspace'
  const request={root,input,id,language,date:'2028-02-29'}
  const path=join(root,'reports','report-'+id+'.json')
  const write=fs.writeFileSync,open=fs.openSync
  const read=fs.readFileSync
  fs.readFileSync=((file:fs.PathOrFileDescriptor,options:never)=>{
    assert.notEqual(String(file),sibling)
    return read(file,options)
  }) as typeof read
  fs.writeFileSync=(file,data,options)=>{
    write(file,data,options)
    if(String(file)===path){writes++;cut('written')}
  }
  fs.openSync=(file,flags,options)=>{
    assert.notEqual(String(file),sibling)
    if(String(file)===input)reads++
    return open(file,flags,options)
  }
  syncBuiltinESMExports()
  emit({guard:'local-io'})
  const session=createReportSession(root,(key,execute)=>{
    const owner=session.authority()
    assert.ok(reviewCurrent(),'Repair teaching before dispatch')
    cut('reserved')
    if(mode==='revoked')assert.ok(owner.revokeGrant('grant-'+id).ok)
    const sent=owner.dispatch(key,permit=>{
      cut('consumed')
      return execute(permit)
    })
    if(sent.sent)cut('receipt')
    return sent
  })
  const registry=new ConnectionRegistry(Date.now)
  const desktop=registry.issue(principal,'desktop'),inboxHandle=registry.issue(principal,'inbox')
  const thread=reportThread(root,session,()=>!!registry.lookup(desktop))
  const recovery=['recover','hold','resume','pending','forged','resume-revoked','resume-expired'].includes(mode)
  const fields=(['file','combobox','button','submit'] as const).map((role,i)=>({
    target:'control-'+(i+1),role,slot:i,revision:1}))
  const teachingFile=join(root,'teach.sqlite')
  // A later approval of identical text must not revive a previously blocked review.
  function generation(db:DatabaseSync,version:string){
    return db.prepare('SELECT generation FROM recipe_reviews WHERE workspace=? AND version=?')
      .get(workspace,version)?.generation??0
  }
  function reviewCurrent(){
    const db=new DatabaseSync(teachingFile)
    try{
      const pin=db.prepare('SELECT version,generation FROM report_reviews WHERE effect=?').get(effect)
      if(typeof pin?.version!=='string'||pin.generation!==generation(db,pin.version))return false
      const teach=new Teaching(db,workspace,()=>!!registry.lookup(desktop),()=>fields)
      return teach.inspect(pin.version).graph.reviewSubmission===true
    }catch{return false}
    finally{db.close()}
  }
  if(!recovery){
    const db=new DatabaseSync(teachingFile)
    const teach=new Teaching(db,workspace,()=>!!registry.lookup(desktop),()=>fields)
    const events=(['upload','select','click','submit'] as const).map((kind,at)=>({
      kind,target:fields[at]!.target,at,value:'DENY-SIBLING-87'}))
    const skill=teach.capture(events)
    teach.approve(skill.skillVersionId)
    assert.ok(!JSON.stringify(db.prepare('SELECT * FROM recipes').all()).includes('DENY-SIBLING-87'))
    if(mode==='drift'){
      fields[1]!.slot=5
      assert.throws(()=>teach.inspect(skill.skillVersionId),/review/)
      assert.equal(teach.status().skillVersionId,null)
      db.close()
      return finish('repair')
    }
    assert.equal(teach.inspect(skill.skillVersionId).graph.reviewSubmission,true)
    db.exec('CREATE TABLE report_reviews(effect TEXT PRIMARY KEY,version TEXT NOT NULL,generation INTEGER NOT NULL) STRICT')
    db.prepare('INSERT INTO report_reviews VALUES(?,?,?)').run(effect,skill.skillVersionId,generation(db,skill.skillVersionId))
    db.close()
    const fixture=JSON.parse(fs.readFileSync(input,'utf8'))
    assert.deepEqual(fixture.event,{workspace:'w1',principal:'p1',channel:'local',id,revision:3,epoch:7})
    const preview=session.run('prepare',{...request,command:fixture.commands[language]})
    assert.equal(preview.state,'prepared')
    if(preview.state!=='prepared')throw Error('Missing preview')
    thread.record({action:'prepare',fixture:'report-01',date:request.date,slot:'1',language,total:preview.report.total})
  }else assert.ok(session.resume())
  const owner=session.authority()
  const inbox=new DecisionInbox({file:join(root,'inbox.sqlite'),workspace,owner,now:Date.now,
    authorize:handle=>{
      const peer=registry.lookup(handle)
      if(peer?.principal===principal&&(peer.channel==='desktop'||peer.channel==='inbox'))
        return {principal,private:true}
    }})
  const first=inbox.view(desktop),second=inbox.view(inboxHandle)
  try{
    if(recovery){
      const last=first.history(id).at(-1)!
      if(mode==='pending'){
        assert.equal(last.state,'pending')
        for(;deliveries<100;deliveries++)assert.equal(first.propose(reportProposal(request,last.expires)).state,'pending')
        return finish('pending')
      }
      assert.equal(last.state,'consumed')
      if(mode==='resume-revoked'||mode==='resume-expired'){
        assert.equal(owner.effect(effect)?.state,'reserved')
        if(mode==='resume-revoked')assert.ok(owner.revokeGrant('grant-'+id).ok)
        else Date.now=()=>last.expires
        for(;deliveries<100;deliveries++)assert.throws(
          ()=>session.run('save',{...request,approvalExpires:last.expires}),/CANCELLED|RESTART|EXPIRED|UNCONFIRMED/)
        return finish('refused')
      }
      if(mode==='hold'||mode==='forged'){
        if(mode==='forged')assert.throws(()=>session.run('recover',request),/CHANGED|MISMATCH/)
        const outcome=owner.reconcile(effect,()=>mode==='forged'?
          {result:'present',digest:hash('sha256',fs.readFileSync(path))}:{result:'unknown'})
        assert.equal(outcome.outcome,'unknown')
        for(;deliveries<100;deliveries++){
          const retry=owner.dispatch(effect,()=>{throw Error('Unexpected dispatch')})
          assert.equal(retry.sent,false)
        }
        assert.equal(owner.effect(effect)?.state,mode==='hold'?'held':'received')
        assert.throws(()=>session.run('open',request),/CHANGED|MISMATCH|HOLD|UNCONFIRMED|ENOENT/)
        return finish(mode==='hold'?'unknown':'failed')
      }
      if(mode==='resume'){
        assert.equal(owner.effect(effect)?.state,'reserved')
        if(!reviewCurrent()){
          assert.ok(owner.revokeGrant('grant-'+id).ok)
          return finish('repair')
        }
        assert.ok(owner.grantUsable('grant-'+id)&&Date.now()<last.expires)
      }
      const result=session.run(mode==='resume'?'save':'recover',{...request,approvalExpires:last.expires})
      assert.equal(result.state,'verified')
      for(;deliveries<100;deliveries++)assert.deepEqual(session.run('save',request),result)
      assert.equal(writes,Number(mode==='resume'))
    }else{
      let now=Date.parse('2028-02-29T10:00Z')
      const anchor=localAnchor(join(root,'head.sqlite'))
      const secretForEpoch=randomBytes(32)
      const scheduler=openSchedules({file:join(root,'schedule.sqlite'),workspace,device:'report-local',
        epoch:7,secret:secretForEpoch,anchor,now:()=>now,owner,authorize:()=>!!registry.lookup(desktop),
        preflight:()=>({heartbeat:now,power:true,permissions:true,credentials:true,notifications:true,cost:0})})
      try{
        const proof=scheduler.prepare({id,revision:1,date:request.date,time:'10:00',zone:'UTC',repeat:'once',
          epoch:7,device:'report-local',kind:'read',windowMs:60000,title:'Local report'})
        if(mode==='offline'){
          assert.ok(scheduler.list()[0]?.warning)
          assert.deepEqual(scheduler.poll(),[])
          return finish('deferred')
        }
        scheduler.commit(proof,'local-arm')
        scheduler.status(id)
        if(mode==='expired')now+=60000
        const offers=scheduler.poll()
        if(mode==='expired'){
          assert.deepEqual(offers,[])
          assert.equal(scheduler.status(id).slots[0]?.state,'missed')
          return finish('expired')
        }
        assert.equal(offers[0]?.id,id)
        if(mode==='old'){
          scheduler.close()
          assert.throws(()=>openSchedules({file:join(root,'schedule.sqlite'),workspace,device:'report-local',
            epoch:6,secret:secretForEpoch,anchor,now:()=>now,owner,authorize:()=>true,
            preflight:()=>({heartbeat:now,power:true,permissions:true,credentials:true,notifications:true,cost:0})}))
          return finish('refused')
        }
      }finally{scheduler.close();anchor.close()}
      const proposal=reportProposal(request,Date.now()+120000)
      const draft=first.propose({...proposal,effect:'Draft'})
      const ticket=second.correct(first.correct(draft,{...proposal,effect:'Review'}),proposal)
      assert.equal(ticket.revision,3)
      assert.deepEqual(first.list()[0],second.list()[0])
      cut('before-decision')
      const decisions=await Promise.allSettled([first,second].map(async view=>view.decide(ticket,'approve')))
      const accepted=decisions.filter(d=>d.status==='fulfilled')
      assert.equal(accepted.length,1)
      const approval=accepted[0]!.value
      assert.throws(()=>second.propose({...proposal,destination:'other-recipient'}))
      if(mode==='stop'){
        second.decide(approval,'cancel')
        session.run('cancel',request)
        assert.throws(()=>saveApproved(session,first,approval,request))
        return finish('stopped')
      }
      if(mode==='revoked'){
        assert.throws(()=>saveApproved(session,first,approval,request),/HOLD/)
        return finish('refused')
      }
      const result=saveApproved(session,first,approval,request)
      cut('verified')
      assert.equal(result.report.total,9500)
      assert.throws(()=>session.run('save',{...request,date:'2028-03-01'}),/CONFLICT/)
      const consumed=first.history(id).at(-1)!
      assert.equal(second.correct(consumed,{...proposal,destination:'other-recipient'}).state,'held')
      assert.throws(()=>saveApproved(session,first,approval,request))
    }
    const reopened=session.run('open',request)
    assert.equal(reopened.state,'verified')
    thread.record({action:'save',fixture:'report-01',date:request.date,slot:'1',language,total:9500})
    assert.equal(thread.history().events.at(-1)?.total,9500)
    finish('verified')
  }finally{inbox.close();thread.close();session.close()}
}
if(import.meta.main){
  const [root,input,sibling,mode,language]=process.argv.slice(2)
  assert.ok(root&&input&&sibling&&mode&&(language==='en'||language==='ar'))
  await trial(root,input,sibling,mode,language)
}
