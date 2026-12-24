// A private fork channel from the authenticated Electron main process only.
import {createReportSession} from './durable.ts'
import {documents} from './documents.mjs'
import {readInvoice} from './reader.ts'
import {identifyInvoice} from './index.ts'
import {selectInvoice} from './select.ts'
import {DecisionInbox} from '../../apps/inbox/index.ts'
import {reportProposal,saveApproved} from '../../apps/inbox/report.ts'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {reportIntent} from './intent.cjs'
import {ConnectionRegistry} from '../policy/session.ts'
import {reportThread} from './thread.ts'

if(!process.send) throw Error('Owner channel required')
const registry=new ConnectionRegistry(()=>performance.now())
const root=process.argv[2]
const session=createReportSession(root)
const sample=join(import.meta.dirname,'../../fixtures/report-01.json')
let connection,reviewer,grant,preview,inbox,reviewKey
const thread=reportThread(root,session,()=>{
  const caller=registry.lookup(connection)
  return caller?.principal==='report-operator'&&caller.channel==='report-desktop'
})
function views(){
  inbox??=new DecisionInbox({file:join(root,'decisions.sqlite'),workspace:'report-workspace',
    now:Date.now,owner:session.authority(),authorize:handle=>{
      const actor=registry.lookup(handle)
      if(actor)return {principal:actor.principal,private:true}
    }})
  return [inbox.view(connection),inbox.view(reviewer)]
}
function display(ticket){
  const {effect,account,destination,revision,digest,expires,state}=ticket
  reviewKey=digest+':'+randomUUID()
  return {effect,account,destination,revision,digest,expires,state,reviewKey}
}
function receive({action,input,payload}){
  if(action==='bind'){
    registry.close(connection)
    registry.close(reviewer)
    reviewer=registry.issue('report-operator','report-inbox')
    connection=registry.issue('report-operator','report-desktop')
    grant={input:sample,fixture:'report-01'}
    preview=null
    return {fixture:grant.fixture}
  }
  if(!registry.lookup(connection)) throw Error('Expired')
  if(action==='documents'&&payload==='documents')return documents(input)
  if(action==='attach'||action==='example'){
    const bytes=readInvoice(action==='example'?sample:input)
    const {fixture}=identifyInvoice(bytes)
    const {currency,scale,rows}=JSON.parse(bytes.toString('utf8'))
    return {fixture,currency,scale,rows}
  }
  if(action==='history'){
    if(payload!=='history')throw Error('Invalid history request')
    return thread.history()
  }
  if(action==='choose'||action==='reset'){
    const path=action==='reset'?sample:input
    grant={input:path,...selectInvoice(path)}
    preview=null
    return {fixture:grant.fixture}
  }
  if(action==='pending'){
    if(!session.resume())return []
    // O08 private filter. Return only resumable metadata for the selected fixture.
    const rows=[]
    for(const ticket of views()[0].list('Ze')){
      const parts=/^desk-(en|ar)-(\d{4})(\d{2})(\d{2})-([1-9]\d{0,2})(?:-(report-0[23]))?$/.exec(ticket.id)
      if(!parts||(parts[6]??'report-01')!==grant.fixture||!['pending','paused'].includes(ticket.state))continue
      rows.push({language:parts[1],date:parts.slice(2,5).join('-'),slot:parts[5],state:ticket.state})
    }
    return rows.reverse()
  }
  const intent=reportIntent(payload)
  if(!grant.inputDigest)grant={input:sample,...selectInvoice(sample)}
  if(intent.action!==action)throw Error('Invalid action')
  const id=intent.id+(grant.fixture==='report-01'?'':'-'+grant.fixture)
  const request={...intent,root,id,input:grant.input,inputDigest:grant.inputDigest}
  if(action==='prepare'){
    preview=null
    const result=session.run('prepare',request)
    const [primary,review]=views()
    const previous=primary.history(id).at(-1)
    const proposal=reportProposal(request,previous?.expires??Date.now()+600000)
    const ticket=primary.propose(proposal)
    if(!['pending','paused'].includes(ticket.state))throw Error('Inactive')
    preview=review.list().find(item=>item.digest===ticket.digest)
    if(!preview)throw Error('Missing')
    return {...result,decision:display(preview)}
  }
  if(action==='open'||action==='recover'){
    preview=null
    return session.run(action,request)
  }
  if(preview?.id!==id || intent.review!==reviewKey)throw Error('Preview required')
  reviewKey=null
  const ticket=preview
  preview=null
  const [primary,review]=views()
  if(action==='cancel'){
    primary.decide(ticket,'cancel')
    return session.run('cancel',request)
  }
  if(action==='pause'||action==='resume'){
    const updated=review.decide(ticket,action)
    preview=primary.list().find(item=>item.digest===updated.digest)
    return {state:updated.state,decision:display(updated)}
  }
  if(action!=='save'&&action!=='approve')throw Error('Denied')
  const view=action==='save'?primary:review
  // Revalidate selected bytes before either controller can approve.
  if(selectInvoice(grant.input).inputDigest!==grant.inputDigest)throw Error('Changed')
  return saveApproved(session,view,view.decide(ticket,'approve'),request)
}
process.on('message',message=>{
  let result
  try{ result=receive(message) }catch{ result=null }
  if(result&&['prepare','pause','resume','approve','save','cancel'].includes(message.action)){
    // Record only after success. Never replay or replace an authoritative reply
    // if the independent projection cannot be persisted.
    try{
      const [action,language,date,slot]=message.payload
      thread.record({action,fixture:grant.fixture,language,date,slot,total:result.report?.total})
    }catch{ /* A projection miss is not an owner failure. */ }
  }
  process.send?.({result,rss:process.memoryUsage.rss()})
})
process.on('disconnect',()=>{thread.close();inbox?.close();session.close();process.exit(0)})
