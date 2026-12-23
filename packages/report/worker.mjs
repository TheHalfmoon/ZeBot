// A private fork channel from the authenticated Electron main process only.
import {createReportSession} from './durable.ts'
import {selectInvoice} from './select.ts'
import {join} from 'node:path'
import {reportIntent} from './intent.cjs'
import {ConnectionRegistry} from '../policy/session.ts'

if(!process.send) throw Error('Owner channel required')
const registry=new ConnectionRegistry(()=>performance.now())
const root=process.argv[2]
const session=createReportSession(root)
const sample=join(import.meta.dirname,'../../fixtures/report-01.json')
let connection,grant,preview
function receive({action,input,payload}){
  if(action==='bind'){
    registry.close(connection)
    connection=registry.issue('report-operator','report-desktop')
    grant={input:sample,fixture:'report-01'}
    preview=null
    return {fixture:grant.fixture}
  }
  if(!registry.lookup(connection)) throw Error('Expired')
  if(action==='choose'||action==='reset'){
    const path=action==='reset'?sample:input
    grant={input:path,...selectInvoice(path)}
    preview=null
    return {fixture:grant.fixture}
  }
  const intent=reportIntent(payload)
  if(!grant.inputDigest)grant={input:sample,...selectInvoice(sample)}
  if(intent.action!==action)throw Error('Invalid action')
  const id=intent.id+(grant.fixture==='report-01'?'':'-'+grant.fixture)
  if(['save','cancel'].includes(action)&&preview!==id) throw Error('Preview required')
  preview=null
  const result=session.run(action,{...intent,root,id,input:grant.input,inputDigest:grant.inputDigest})
  if(result.state==='prepared')preview=id
  return result
}
process.on('message',message=>{
  let result
  try{ result=receive(message) }catch{ result=null }
  process.send?.({result,rss:process.memoryUsage.rss()})
})
process.on('disconnect',()=>{session.close();process.exit(0)})
