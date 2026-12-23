// Owner-side handback for one previously prepared W06 report. No renderer paths.
import {hash} from 'node:crypto'
import type {createReportSession} from '../../packages/report/durable.ts'
import {selectInvoice} from '../../packages/report/select.ts'
import type {DecisionInbox,Proposal,Ticket} from './index.ts'
import {isDeepStrictEqual} from 'node:util'

type Session=ReturnType<typeof createReportSession>
type Request=Parameters<Session['run']>[1]
type View=ReturnType<DecisionInbox['view']>
export function reportProposal(request:Request,expires:number):Proposal{
  const {id,input,date,language}=request
  const {fixture,inputDigest}=selectInvoice(input)
  if(request.inputDigest!==undefined&&inputDigest!==request.inputDigest)throw Error('Input changed')
  return {id,account:'report-operator',agent:'Ze',effect:`Save ${fixture} · ${date} · ${language}`,
    destination:`reports/report-${id}.json`,expires,
    inputs:hash('sha256',JSON.stringify([id,inputDigest,date,language]))}
}
export function saveApproved(session:Session,view:View,ticket:Ticket,request:Request){
  if(!view.belongsTo(session.authority(),'report-workspace','report-operator'))throw Error('Denied')
  const {root,id,input,date,language,inputDigest,signal}=request
  const bound={root,id,input,date,language,inputDigest,signal}
  const {state,digest,revision,...current}=ticket
  if(state!=='approved')throw Error('Not approved')
  function validate(){
    try{
      if(isDeepStrictEqual(current,reportProposal(bound,ticket.expires)))return
    }catch{ /* Missing or changed source invalidates the same revision. */ }
    view.decide(ticket,'cancel')
    throw Error('Changed proposal')
  }
  validate()
  const before=session.run('prepare',bound)
  if(before.state!=='prepared')throw Error('Report unavailable')
  bound.inputDigest=before.report.inputDigest
  validate()
  view.consume(ticket)
  const saved=session.run('save',{...bound,approvalExpires:ticket.expires})
  const reopened=session.run('open',bound)
  if(saved.state!=='verified'||!isDeepStrictEqual(saved,reopened))throw Error('Unconfirmed')
  return saved
}
