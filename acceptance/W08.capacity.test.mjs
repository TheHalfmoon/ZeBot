import test from 'node:test'
import assert from 'node:assert/strict'
import {hash} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {MAX_READY_RUNS} from '../apps/owner/index.ts'
import {createReportSession} from '../packages/report/durable.ts'
import {DecisionInbox} from '../apps/inbox/index.ts'
import {reportProposal,saveApproved} from '../apps/inbox/report.ts'

test('W08 approved report can use the final runnable slot while ordinary commands stay bounded',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-capacity-'))
  const session=createReportSession(root)
  let inbox
  t.after(()=>{inbox?.close();session.close();rmSync(root,{recursive:true,force:true})})
  const request={root,id:'first',date:'2028-02-29',language:'en',input:resolve('fixtures/report-01.json')}
  const preview=session.run('prepare',request)
  const owner=session.authority()
  const principal='report-operator',workspace='report-workspace'
  const command=owner.lookupCommand(principal,request.id)
  const digest=hash('sha256',JSON.stringify(preview.report)+'\n')
  const content=JSON.stringify([preview.report.inputDigest,request.language,request.date,digest])
  assert.equal(owner.finalizeLocalReport(request.id,content,digest).ok,false)
  assert.equal(owner.run(command.run).state,'accepted')
  const add=id=>owner.submit({principal,channel:'test',originalId:id,commandId:id,run:id,content:id})
  for(let i=0;i<MAX_READY_RUNS-1;i++)assert.equal(add('live-'+i).ok,true)
  inbox=new DecisionInbox({file:join(root,'inbox.sqlite'),workspace,owner,now:Date.now,
    authorize:()=>({principal,private:true})})
  const view=inbox.view('private')
  const ticket=view.decide(view.propose(reportProposal(request,Date.now()+120000)),'approve')
  const decision='decision-'+hash('sha256',JSON.stringify([workspace,principal,ticket.id]))
  const receipt={principal,channel:'private-inbox',originalId:decision,commandId:decision,
    run:decision,content:ticket.digest}
  assert.equal(add('overflow').error.code,'BUSY')
  assert.equal(owner.submit(receipt).error.code,'BUSY')
  assert.equal(owner.submit({...receipt,decisionId:'wrong'}).error.code,'INVALID')
  assert.equal(owner.run(decision),undefined)
  const result=saveApproved(session,view,ticket,request)
  assert.equal(result.state,'verified')
  assert.deepEqual(owner.lookupCommand(principal,request.id),command)
  assert.equal(owner.submit({...receipt,decisionId:ticket.id}).duplicate,true)
  assert.throws(()=>view.consume(ticket))
  assert.equal(owner.addGrant({id:'extra',subject:principal,scopeRef:'extra',version:1,
    device:'local',expires:Date.now()+60000}).ok,true)
  for(const run of [command.run,decision]){
    assert.equal(owner.run(run).state,'completed')
    assert.equal(owner.stop(run,'late').ok,false)
    assert.equal(owner.reserveEffect({run,step:'extra',rev:2,businessKey:'extra',executor:'report-writer',
      actionHash:digest,grantRef:'extra'}).error.code,'DENIED')
  }
  const next={...request,id:'second'}
  session.run('prepare',next)
  assert.equal(add('overflow').error.code,'BUSY')
  assert.equal(session.run('save',next).state,'verified')
  assert.equal(add('overflow').ok,true)
  assert.equal(add('still-full').error.code,'BUSY')
  assert.deepEqual(session.run('open',request),result)
  assert.equal(owner.verifyJournal().ok,true)
})
