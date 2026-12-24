import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createReportSession} from '../packages/report/durable.ts'
import {DecisionInbox} from '../apps/inbox/index.ts'
import {reportProposal,saveApproved} from '../apps/inbox/report.ts'

test('W08 handback binds one report save and independently verifies reopened receipt',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-handback-'))
  const session=createReportSession(root)
  const request={root,id:'summary',date:'2028-02-29',language:'en',input:resolve('fixtures/report-01.json')}
  session.run('prepare',request)
  const inbox=new DecisionInbox({file:join(root,'inbox.sqlite'),workspace:'report-workspace',
    owner:session.authority(),now:Date.now,authorize:client=>({principal:client,private:true})})
  t.after(()=>{inbox.close();session.close();rmSync(root,{recursive:true,force:true})})
  const view=inbox.view('report-operator')
  const ticket=view.propose(reportProposal(request,Date.now()+120000))
  const approved=view.decide(ticket,'approve')
  const paused=view.decide(approved,'pause')
  assert.throws(()=>saveApproved(session,view,approved,request))
  assert.throws(()=>saveApproved(session,inbox.view('other'),approved,request))
  const again=view.decide(view.decide(paused,'resume'),'approve')
  assert.throws(()=>saveApproved(session,view,again,{...request,language:'ar'}))
  assert.equal(view.history('summary').at(-1).state,'cancelled')
  assert.throws(()=>saveApproved(session,view,again,request))
  assert.deepEqual(readdirSync(join(root,'reports')),[])
  const stale={...request,id:'stale'}
  session.run('prepare',stale)
  const expiry=Date.now()+30000
  const short=view.decide(view.propose(reportProposal(stale,expiry)),'approve')
  const clock=Date.now
  const delayed={...session,run(action,bound){
    if(action!=='save')return session.run(action,bound)
    assert.equal(bound.approvalExpires,expiry)
    const fake=t.mock.method(Date,'now',()=>clock()+31000)
    try{return session.run(action,bound)}finally{fake.mock.restore()}
  }}
  assert.throws(()=>saveApproved(delayed,view,short,stale),/EXPIRED/)
  assert.deepEqual(readdirSync(join(root,'reports')),[])
  const next={...request,id:'final'}
  session.run('prepare',next)
  const accepted=view.decide(view.propose(reportProposal(next,Date.now()+120000)),'approve')
  const result=saveApproved(session,view,accepted,next)
  assert.equal(result.report.total,9500)
  assert.equal(result.receipt.attempt,1)
  assert.throws(()=>saveApproved(session,view,accepted,next))
  assert.deepEqual(readdirSync(join(root,'reports')),['report-final.json'])
  writeFileSync(join(root,'reports','report-final.json'),'{}')
  assert.throws(()=>session.run('open',next))
})
