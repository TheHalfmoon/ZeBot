// Synthetic desktop owner only. Reuse W13 connectionSlot (Nod adaptation,
// see README.md) and W06 verification. Renderer supplies no transport or path.
import {join} from 'node:path'
import {connectionSlot} from './session.mjs'
import {readInvoice} from '../report/reader.ts'
import {identifyInvoice,verifyReport} from '../report/index.ts'

import {fixtures,sourceUri,verifySource,review,verifyPrompt} from './sources.mjs'
const date='2028-02-29'
const tool='report_net'
const peer={kind:'stdio',application:'reports'}
const result=state=>({state,tools:[]})
const permissions=['source','preview','calculate']

export function desktopConnection(){
  const slot=connectionSlot()
  let state='disconnected',current,closed=false
  function status(){
    if(state!=='connected')return result(state)
    if(current?.session?.health().state!=='ready')return result('unavailable')
    return {state,tools:current.allow.includes('calculate')?[tool]:[],allow:[...current.allow],
      ...(current.file?{scope:'single',authorizedFixture:current.file}:{})}
  }
  async function retire(reason){
    const previous=current
    current=undefined
    state=reason
    if(previous){
      previous.ended=reason
      previous.job?.controller.abort()
    }
    await slot.close().catch(()=>{})
    return result(reason)
  }
  async function connect(allow,file){
    if(current){
      current.ended='cancelled'
      current.job?.controller.abort()
    }
    const grant={allow,file}
    current=grant
    state='disconnected'
    try{
      const permit=(method,name,args)=>{
        if(current!==grant || closed)return false
        const job=grant.job
        if(file&&job&&job.op!=='probe'&&job.fixture!==file)return false
        if(method==='prompts/get')return allow.includes('preview')&&job?.op==='preview'&&!job.controller.signal.aborted&&
          name===review&&args?.fixture===job.fixture&&args.language===job.language&&Object.keys(args).length===2
        if(method==='resources/read')return allow.includes('source')&&
          (job?.op==='source'||(job?.op==='evidence'&&allow.includes('calculate')))&&!job.controller.signal.aborted&&
          name===sourceUri(job.fixture)&&args&&Object.keys(args).length===0
        if(method!=='tools/call')return ['connect','ready','discover','tools/list','resources/list','prompts/list','ping'].includes(method)
        return allow.includes('calculate')&&(job?.op==='invoke'||job?.op==='evidence') && !job.controller.signal.aborted && name===tool &&
          args?.fixture===job.fixture && args.language===job.language && args.date===date &&
          Object.keys(args).length===3
      }
      const session=await slot.connect(peer,()=>permit)
      if(current!==grant)return result(grant.ended)
      const catalog=session.discover()
      if(Object.keys(catalog).length!==2+fixtures.length || !catalog['prompts/'+review] ||
        !fixtures.every(id=>catalog['resources/'+sourceUri(id)]?.mimeType==='application/json') || catalog['tools/'+tool]?.annotations?.readOnlyHint!==true)
        throw Error('Unexpected report catalog')
      grant.session=session
      state='connected'
      return status()
    }catch{
      return current===grant?retire('unavailable'):result(grant.ended)
    }
  }
  async function run(command){
    if(closed)return result('disconnected')
    const invalid=async()=>{
      if(command?.op==='connect'&&current)await retire('revoked')
      return result('unavailable')
    }
    if(!command || typeof command!=='object'||Array.isArray(command)||
       Object.keys(command).some(key=>!['op','fixture','language'].includes(key)&&
         !(['allow','scope'].includes(key)&&command.op==='connect')))return invalid()
    const {op,fixture,language}=command
    if(op==='status')return status()
    if(op==='connect'){
      const {allow}=command
      const scope=Object.hasOwn(command,'scope')?command.scope:'all'
      if(!['all','single'].includes(scope)||(scope==='single'&&!fixtures.includes(fixture)))return invalid()
      if(!Object.hasOwn(command,'allow')||!Array.isArray(allow)||!allow.length||
        allow.length>permissions.length)return invalid()
      // Take an immutable copy before discovery. A response or the original
      // request must never mutate the permissions of an active connection.
      const approved=Object.freeze([...allow])
      if(!approved.includes('source')||new Set(approved).size!==approved.length||
        approved.some(item=>!permissions.includes(item)))return invalid()
      return connect(approved,scope==='single'?fixture:undefined)
    }
    if(op==='revoke')return retire('revoked')
    const grant=current
    if(op==='cancel'){
      if(!grant)return status()
      if(!grant.session || grant.job?.op==='probe')return retire('cancelled')
      if(!grant.job)return status()
      grant.job.controller.abort()
      return result('cancelled')
    }
    if(!grant?.session || state!=='connected')return status()
    if(grant.job || !['invoke','source','preview','probe','evidence'].includes(op) ||
       (op==='preview'&&!grant.allow.includes('preview'))||
       ((op==='invoke'||op==='evidence')&&!grant.allow.includes('calculate'))||
       (op!=='probe' && ((grant.file&&grant.file!==fixture)||!fixtures.includes(fixture)||!['en','ar'].includes(language))))return result('unavailable')
    const job={op,fixture,language,controller:new AbortController()}
    grant.job=job
    const {signal}=job.controller
    try{
      if(op==='probe'){
        await grant.session.probe()
        return current===grant?status():result(grant.ended)
      }
      if(op==='preview'){
        const args={fixture,language}
        const reply=await grant.session.invoke('prompts/get',review,args,signal)
        if(current!==grant)return result(grant.ended)
        signal.throwIfAborted()
        if(grant.session.health().state!=='ready')throw Error('Unavailable')
        return {...status(),fixture,preview:verifyPrompt(args,reply)}
      }
      // Keep both SDK reads on the same cancellable grant. Neither partial
      // results nor arbitrary peer-provided text can enter the chat draft.
      let source
      if(op==='source'||op==='evidence'){
        const uri=sourceUri(fixture)
        const reply=await grant.session.invoke('resources/read',uri,{},signal)
        if(current!==grant)return result(grant.ended)
        signal.throwIfAborted()
        if(grant.session.health().state!=='ready')throw Error('Unavailable')
        source=verifySource(uri,reply)
        if(op==='source')return {...status(),source}
      }
      const args={fixture,language,date}
      const reply=await grant.session.invoke('tools/call',tool,args,signal)
      if(current!==grant)return result(grant.ended)
      signal.throwIfAborted()
      if(grant.session.health().state!=='ready' || reply.content?.length!==1 ||
         reply.content[0].type!=='text')throw Error('Invalid response')
      const report=JSON.parse(reply.content[0].text)
      const bytes=readInvoice(join(import.meta.dirname,'../../fixtures',fixture+'.json'))
      if(identifyInvoice(bytes).fixture!==fixture || !verifyReport(bytes,report,args))throw Error('Invalid report')
      if(source){
        const sum=source.rows.reduce((acc,[,gross,discount])=>acc+(gross-discount),0)
        if(source.fixture!==fixture||source.currency!=='SAR'||source.scale!==2||
           !Number.isSafeInteger(sum)||sum!==report.total)throw Error('Inconsistent source')
      }
      return {...status(),fixture,total:report.total,...(source?{source}:{})}
    }catch{
      if(current!==grant)return result(grant.ended)
      if(signal.aborted)return result('cancelled')
      return retire('unavailable')
    }finally{grant.job=undefined}
  }
  return {run,close(){closed=true;return retire('disconnected')}}
}
