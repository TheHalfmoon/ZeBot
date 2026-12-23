// Trusted synthetic owner only. Reuse W13 connectAuthorized (N02/C24/C58),
// W04 index.ts authorize and desktop.mjs report verification. See README.md.
import {hash,randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {join} from 'node:path'
import {isDecimal,isId} from '../policy/session.ts'
import {readInvoice} from '../report/reader.ts'
import {identifyInvoice,verifyReport} from '../report/index.ts'
import {fixtures,sourceUri,verifySource,review,verifyPrompt} from './sources.mjs'
import {connectAuthorized,sdk} from './session.mjs'

function deny(){throw Error('Denied')}

// No caller-provided peer, transport, file, credential or raw SDK method.
function selection(request){
  const {operation,name,input}=request??{}
  if(!isDeepStrictEqual(request,{operation,name,input}))deny()
  if(operation==='tools/call'&&name==='report_net'){
    const {fixture,date,language}=input??{}
    if(!isDeepStrictEqual(input,{fixture,date,language})||
      !['report-01','report-02','report-03'].includes(fixture)||!['en','ar'].includes(language)||
      typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
      new Date(date).toISOString().slice(0,10)!==date)deny()
    return {target:'reports',operation,name,input:{fixture,date,language}}
  }
  if(operation==='prompts/get'&&name===review){
    const {fixture,language}=input??{}
    if(!isDeepStrictEqual(input,{fixture,language})||!fixtures.includes(fixture)||!['ar','en'].includes(language))deny()
    return {target:'reports',operation,name,input:{fixture,language}}
  }
  if(!isDeepStrictEqual(input,{}))deny()
  if(operation==='resources/read'&&fixtures.some(id=>sourceUri(id)===name))return {target:'reports',operation,name,input:{}}
  if((operation==='tools/call'&&['echo','wait'].includes(name))||
    (operation==='resources/read'&&name==='synthetic://local/report')||
    (operation==='prompts/get'&&name==='summary'))return {target:'test',operation,name,input:{}}
  deny()
}

// Scope construction conveys no authority. The owner must separately issue
// the direct W04 grant under its native capability ceiling and approval policy.
export function localScope(session,request){
  if(!isId(session?.handle)||!isId(session.generation)||!isId(session.channel))deny()
  return 'mcp-local-'+hash('sha256',JSON.stringify([session.handle,session.generation,
    session.channel,selection(request)]))
}

function project({operation,target,name,input},reply){
  if(target==='reports'&&operation==='resources/read')return verifySource(name,reply)
  if(name===review)return verifyPrompt(input,reply)
  if(name==='report_net'){
    if(reply.content?.length!==1||reply.content[0].type!=='text')deny()
    const report=JSON.parse(reply.content[0].text)
    const bytes=readInvoice(join(import.meta.dirname,'../../fixtures',input.fixture+'.json'))
    if(identifyInvoice(bytes).fixture!==input.fixture||!verifyReport(bytes,report,input))deny()
    return {fixture:input.fixture,total:report.total,currency:report.currency,scale:report.scale}
  }
  const text=value=>({type:'text',text:value})
  const expected=name==='summary'?{messages:[{role:'user',content:text('Summarize')}]}:
    name==='synthetic://local/report'?{contents:[{uri:name,text:'SAR 95.00'}]}:{content:[text('verified')]}
  if(!isDeepStrictEqual(reply,expected))deny()
  return expected
}

// A reconnect shares the owner's clock history. The owner must persist
// revocation across process restarts when using a durable grant book.
const observed=new WeakMap()
function bindGrant(access,request,controller,scopeFor){
  const {connections,connection,sessions,currentEpoch,ring,grants,ceiling,grantId,permit,now=Date.now}=access
  const identity=structuredClone(access.identity)
  const {operation,name,input}=selection(request)
  const initial=structuredClone(grants.get(grantId))
  if(!initial||!isId(grantId)||initial.id!==grantId||!isDecimal(initial.version)||
    initial.parent!==undefined||initial.source!==undefined||initial.delegatedTo!==undefined||
    typeof permit!=='function')deny()
  let lastTime=-1
  function requireGrant(){
    if(controller.signal.aborted)deny()
    const time=now()
    if(!Number.isSafeInteger(time)||time<Math.max(lastTime,observed.get(grants)??0))deny()
    observed.set(grants,time)
    lastTime=time
    const resolved=sessions.resolve(identity,connections.lookup(connection),currentEpoch,ref=>ring.isUnlocked(ref))
    if(!resolved.ok)deny()
    const record=resolved.session
    if(!ring.lookup(record.applicationKeyRef,record.principal).ok)deny()
    const checked=grants.check({grantId,capability:'mcp',operation,scope:scopeFor(record,{operation,name,input}),
      subject:record.subject,targetPrincipal:record.principal},record,time,record.epoch,ceiling)
    if(!checked.ok&&checked.code==='EXPIRED'&&isDeepStrictEqual(grants.get(grantId),initial))
      grants.get(grantId).state='expired'
    if(!checked.ok||checked.grant.state!=='active'||!isDeepStrictEqual(initial,checked.grant))deny()
    return resolved.identity
  }
  function revokeGrant(){
    const live=grants.get(grantId)
    if(isDeepStrictEqual(live,initial))live.state='revoked'
  }
  return {requireGrant,revokeGrant}
}

export async function openLocalOperation(access,request){
  const {connections,connection,sessions,currentEpoch,ring,permit}=access
  const identity=structuredClone(access.identity)
  const approved=selection(request)
  const {target,operation,name,input}=approved
  const key=operation.split('/')[0]+'/'+name
  const controller=new AbortController()
  const {requireGrant,revokeGrant}=bindGrant(access,request,controller,localScope)
  let session,busy=false
  async function close(){
    controller.abort()
    await session?.close()
  }
  const peer=target==='reports'?{kind:'stdio',application:'reports'}:{kind:'stdio'}
  function authorize(actor,envelope){
    requireGrant()
    if(envelope.target!==target||envelope.capability!=='mcp')return false
    if(envelope.operation===operation){
      if(!isDeepStrictEqual(envelope.arguments,{name,input}))return false
    }else if(!['connect','ready','discover','ping','tools/list','resources/list','prompts/list'].includes(envelope.operation))return false
    if(permit(actor,envelope)!==true)return false
    requireGrant()
    return true
  }
  try{
    requireGrant()
    session=await connectAuthorized(peer,{connections,connection,sessions,currentEpoch,ring,identity,permit:authorize},controller.signal)
    const catalog=session.discover()
    if(!Object.hasOwn(catalog,key)||target==='reports'&&operation==='tools/call'&&catalog[key].annotations?.readOnlyHint!==true)deny()
    requireGrant()
  }catch{
    await close().catch(()=>{})
    deny()
  }
  async function perform(action){
    if(busy)deny()
    busy=true
    try{
      requireGrant()
      const value=await action()
      requireGrant()
      return value
    }catch{
      await close().catch(()=>{})
      deny()
    }finally{busy=false}
  }
  return Object.freeze({
    close,
    async revoke(){
      revokeGrant()
      await close()
    },
    discover:()=>perform(()=>{
      const catalog=session.discover()
      return {[key]:catalog[key]}
    }),
    probe:()=>perform(()=>session.probe()),
    invoke:command=>perform(async()=>{
      if(!isDeepStrictEqual(selection(command),approved))deny()
      return project(approved,await session.invoke(operation,name,input,controller.signal))
    })
  })
}

// Owner opt-in for a single read-only local tool. No listener, arbitrary
// peer, forwarding metadata, transport credentials or inherited grant.
export function invoiceGatewayScope(session,request){
  const approved=selection(request)
  if(approved.target!=='reports'||approved.name!=='report_net')deny()
  return 'mcp-inbound-'+hash('sha256',localScope(session,request))
}

export async function openInvoiceGateway(access,inboundId,request){
  if(!isId(inboundId)||inboundId===access.grantId)deny()
  const command=structuredClone(request)
  const identity=structuredClone(access.identity)
  const {permit}=access
  const controller=new AbortController()
  const pinned={...access,identity}
  const inbound=bindGrant({...pinned,grantId:inboundId},command,controller,invoiceGatewayScope)
  const forward=bindGrant(pinned,command,controller,localScope)
  function check(operation){
    forward.requireGrant()
    const actor=inbound.requireGrant()
    const envelope={version:1,request_id:randomUUID(),client_session_id:identity.handle,
      workspace_id:actor.workspace,capability:'mcp',operation,target:'invoice-gateway',
      arguments:{name:'preview_invoice',input:structuredClone(command.input)}}
    if(permit(actor,envelope)!==true)deny()
    inbound.requireGrant()
    forward.requireGrant()
  }
  check('connect')
  const {Server,InMemoryTransport}=await sdk('server')
  check('connect')
  const [transport,privateEnd]=InMemoryTransport.createLinkedPair()
  const server=new Server({name:'zebot-invoice-preview',version:'1.0.0'},{capabilities:{tools:{}}})
  let outbound,busy=false,closing
  function close(){
    if(!closing){
      closing=Promise.resolve().then(async()=>{
        await Promise.allSettled([outbound?.close(),server.close()])
      })
      controller.abort()
    }
    return closing
  }
  server.onclose=()=>{void close()}
  try{
    outbound=await openLocalOperation({...pinned,permit(actor,envelope){
      inbound.requireGrant()
      const allowed=permit(actor,envelope)
      inbound.requireGrant()
      return allowed===true
    }},command)
    // Register only this fixed projection. Never proxy the outbound catalog.
    function handle(method,action){
      server.setRequestHandler(method,async(...args)=>{
        try{return await action(...args)}catch{deny()}
      })
    }
    handle('tools/list',async({params})=>{
      check('tools/list')
      if(params?.cursor!==undefined)deny()
      await outbound.discover()
      check('tools/list')
      return {tools:[{name:'preview_invoice',description:'Read the approved sample invoice total.',
        inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true}}]}
    })
    handle('tools/call',async({params},extra)=>{
      if(busy||params.name!=='preview_invoice'||!isDeepStrictEqual(params.arguments??{},{})||
         Object.keys(params).some(k=>!['name','arguments'].includes(k)))deny()
      busy=true
      const signal=extra.mcpReq.signal
      const cancel=()=>{void close()}
      signal.addEventListener('abort',cancel,{once:true})
      try{
        check('tools/call')
        signal.throwIfAborted()
        const result=await outbound.invoke(command)
        signal.throwIfAborted()
        check('tools/call')
        return {content:[{type:'text',text:JSON.stringify(result)}]}
      }finally{
        signal.removeEventListener('abort',cancel)
        busy=false
      }
    })
    await server.connect(privateEnd)
    check('ready')
    return Object.freeze({transport,close,get closed(){return controller.signal.aborted},async revoke(){inbound.revokeGrant();await close()}})
  }catch{
    await close()
    deny()
  }
}
