// Adapted from Nod remote.ts by n8n GmbH, Apache-2.0. See README.md.
import {AsyncLocalStorage} from 'node:async_hooks'
import {randomUUID,hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {join,isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
export function sdk(unit,entry='index'){
  const stage=process.env.ZEBOT_MCP_STAGE
  if(!stage || !isAbsolute(stage)) throw Error('Missing isolated MCP stage')
  if(!['client','server'].includes(unit)||!['index','stdio'].includes(entry)) throw Error('Unknown SDK entry')
  return import(pathToFileURL(join(stage,'node_modules','@modelcontextprotocol',unit,entry+'.js')))
}

// Trusted owner API. Never bind peer configuration to model input.
export async function connectPeer(peer,permit,signal){
  peer=structuredClone(peer)
  signal?.throwIfAborted()
  const {Client,StreamableHTTPClientTransport}=await sdk('client')
  if(peer.profile!==undefined&&(peer.kind!=='http'||peer.profile!=='2026-07-28'))throw Error('Unsupported profile')
  const client=new Client({name:'zebot',version:'0.1.0'},{
    inputRequired:{autoFulfill:false},
    ...(peer.profile?{versionNegotiation:{mode:{pin:peer.profile}}}:{})
  })
  // C58 _callToolSteps may retry a mismatch. Guard both SDK sends and
  // HTTP re-posts. A separate context per call avoids shared retry state.
  const calls=new AsyncLocalStorage()
  function immutable(value){
    if(value&&typeof value==='object'){
      for(const child of Object.values(value))immutable(child)
      Object.freeze(value)
    }
    return value
  }
  function guard(message,layer){
    if(Array.isArray(message))throw Error('Batch unavailable')
    if(message?.method==='subscriptions/listen'){
      if(!watch||!isDeepStrictEqual(message.params.notifications,watch.filter)||
         (layer==='sdk'?watch.id!==undefined:watch.wire||watch.id!==message.id))throw Error('Denied')
      watch.stop.throwIfAborted()
      check(message.method,watch.uri,{})
      if(layer==='sdk')watch.id=message.id
      else watch.wire=true
      return
    }
    if(message?.method!=='tools/call')return
    const call=calls.getStore()
    if(!call||call[layer]||message.params?.name!==call.name||
       !isDeepStrictEqual(message.params.arguments??{},call.params))throw Error('Unapproved send')
    call[layer]=true
    call.signal.throwIfAborted()
    check('tools/call',call.name,call.params)
    if(layer==='wire'&&call.consume){
      const expires=call.consume()
      check('tools/call',call.name,call.params)
      call.signal.throwIfAborted()
      if(!Number.isSafeInteger(expires)||Date.now()>=expires)throw Error('Expired effect')
    }
  }
  let transport
  if(peer.kind==='http'){
    const url=new URL(peer.endpoint)
    if(url.origin!=='http://127.0.0.1:'+url.port || url.href!==url.origin+'/mcp' ||
       typeof peer.token!=='string' || !/^[A-Za-z0-9_-]{16,128}$/.test(peer.token)) throw Error('Invalid peer')
    const headers={authorization:'Bearer '+peer.token}
    const request=async(input,init)=>{
      if(new URL(input instanceof Request?input.url:input).href!==url.href) throw Error('Endpoint changed')
      if(init?.body!=null){
        if(typeof init.body!=='string')throw Error('Unsupported body')
        guard(JSON.parse(init.body),'wire')
      }else if(input instanceof Request&&input.body)throw Error('Unsupported body')
      const response=await fetch(input,{...init,redirect:'error'})
      if(!response.body)return response
      // Adapt W11 readReply's decoded byte budget before SDK parsing.
      // Explicit local sessions use bounded HTTP responses, including errors.
      let remaining=1048576
      if(Number(response.headers.get('content-length'))>remaining){
        await response.body.cancel()
        throw Error('Oversized MCP response')
      }
      const body=response.body.pipeThrough(new TransformStream({
        transform(chunk,controller){
          remaining-=chunk.byteLength
          if(remaining<0)throw Error('Oversized MCP response')
          controller.enqueue(chunk)
        }
      }))
      return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers})
    }
    transport=new StreamableHTTPClientTransport(url,{requestInit:{headers},fetch:request})
  } else if(peer.kind==='stdio'){
    if(peer.application!==undefined && peer.application!=='reports') throw Error('Unknown application')
    const {StdioClientTransport}=await sdk('client','stdio')
    transport=new StdioClientTransport({command:process.execPath,args:[join(import.meta.dirname,peer.application==='reports'?'report-peer.mjs':'peer.mjs')],
      env:{ZEBOT_MCP_STAGE:process.env.ZEBOT_MCP_STAGE}})
  } else throw Error('Unknown peer')
  let state='connecting',lastChecked=null,watch
  const catalog=new Map()
  const retire=reason=>{
    if(state==='ready'||state==='connecting')state=reason
    catalog.clear()
  }
  const close=async()=>{retire('closed');await client.close()}
  client.onclose=()=>retire('closed')
  const check=(method,name,params)=>{
    signal?.throwIfAborted()
    if(!['connecting','ready'].includes(state) || permit(method,name,structuredClone(params))!==true) throw Error('Denied')
  }
  try{
    const send=transport.send.bind(transport)
    transport.send=async(message,options)=>{
      guard(message,'sdk')
      if(peer.kind==='stdio')guard(message,'wire')
      return send(message,options)
    }
    check('connect')
    await client.connect(transport,{timeout:60000,signal})
    const caps=client.getServerCapabilities()
    async function scan(kinds,abort){
      const found=new Map()
      for(const kind of kinds){
        const templates=kind==='resourceTemplates'
        if(!caps?.[templates?'resources':kind]) continue
        const method=templates?'resources/templates/list':kind+'/list', cursors=new Set()
        let cursor
        for(let page=0;page<20;page++){
          check(method)
          abort?.throwIfAborted()
          const listed=await client.request({method,params:cursor?{cursor}:{}},{timeout:15000,signal:abort})
          for(const item of listed[kind]){
            const key=kind+'/'+(templates?item.uriTemplate:kind==='resources'?item.uri:item.name)
            if(found.has(key)||found.size>=512) throw Error('Ambiguous catalog')
            found.set(key,item)
          }
          cursor=listed.nextCursor
          if(cursor===undefined) break
          if(typeof cursor!=='string'||!cursor||cursor.length>4096||cursors.has(cursor) || page===19) throw Error('Invalid pagination')
          cursors.add(cursor)
        }
      }
      return found
    }
    const kinds=['tools','resources','prompts']
    for(const [key,value] of await scan(kinds,signal))catalog.set(key,value)
    check('ready')
    state='ready'
    lastChecked=Date.now()
    const health=()=>({state,lastChecked})
    async function refresh(requested,abort){
      const expected=new Map([...catalog].filter(([key])=>requested.includes(key.split('/')[0])))
      try{
        const found=await scan(requested,abort)
        abort?.throwIfAborted()
        if(!isDeepStrictEqual(found,expected)){
          retire('changed')
          throw Error('Schema changed')
        }
      }catch(error){
        if(!abort?.aborted){
          retire('unavailable')
          await close().catch(()=>{})
        }
        throw error
      }
    }
    // C58 modern listen() exposes a scoped filter and a cancellation handle.
    // An update is a hint only. Returning resource content still requires
    // an independent resources/read decision on the discovered URI.
    if(peer.profile==='2026-07-28'&&caps?.resources?.subscribe===true){
      client.setNotificationHandler('notifications/resources/updated',({params})=>{
        if(watch?.id!==undefined&&params.uri===watch.uri&&
          params._meta?.['io.modelcontextprotocol/subscriptionId']===watch.id)watch.changed.resolve(true)
      })
    }
    return {close,health,async resourceTemplates(abort){
      if(!caps?.resources)throw Error('Unsupported resources')
      const stop=AbortSignal.any([signal,abort].filter(Boolean))
      const items=await scan(['resourceTemplates'],stop)
      stop.throwIfAborted()
      check('resources/templates/list')
      // Metadata only. A template is never permission to read an expansion.
      return structuredClone([...items.values()])
    },async waitForResource(uri,abort){
      const method='subscriptions/listen'
      check(method,uri,{})
      if(client.getProtocolEra()!=='modern'||caps?.resources?.subscribe!==true)throw Error('Unsupported subscription')
      if(typeof uri!=='string'||!catalog.has('resources/'+uri))throw Error('Undiscovered resource')
      if(watch)throw Error('Subscription busy')
      const stop=AbortSignal.any([signal,abort,AbortSignal.timeout(15000)].filter(Boolean))
      const current={uri,stop,filter:{resourceSubscriptions:[uri]},changed:Promise.withResolvers()}
      watch=current
      let subscription
      try{
        await refresh(['resources'],stop)
        stop.throwIfAborted()
        check(method,uri,{})
        subscription=await client.listen(structuredClone(current.filter),{signal:stop,timeout:15000})
        if(!isDeepStrictEqual(subscription.honoredFilter,current.filter))throw Error('Unexpected subscription')
        check(method,uri,{})
        const changed=await Promise.race([current.changed.promise,subscription.closed.then(()=>false)])
        stop.throwIfAborted()
        if(!changed)throw Error('Subscription closed')
        await subscription.close()
        check(method,uri,{})
        await refresh(['resources'],stop)
        stop.throwIfAborted()
        check(method,uri,{})
        return {uri,changed:true}
      }finally{
        watch=undefined
        await subscription?.close()
      }
    },async probe(){
      check('ping')
      try{
        await client.ping({timeout:5000,signal})
        await refresh(kinds,signal)
        check('ping')
        lastChecked=Date.now()
        return health()
      }catch(error){
        retire('unavailable')
        await close().catch(()=>{})
        throw error
      }
    },discover(){
      check('discover')
      return structuredClone(Object.fromEntries(catalog))
    },async invoke(method,name,args={},abort,consume){
      const params=structuredClone(args)
      const kind=method.split('/')[0]
      const options={timeout:15000,signal:AbortSignal.any([signal,abort].filter(Boolean))}
      options.signal.throwIfAborted()
      check(method,name,params)
      if(!catalog.has(kind+'/'+name)) throw Error('Undiscovered operation')
      await refresh([kind],options.signal)
      check(method,name,params)
      if(!['tools/call','resources/read','prompts/get'].includes(method))throw Error('Unsupported method')
      let result
      try{
        if(method==='tools/call'){
          const toolDefinition=immutable(structuredClone(catalog.get('tools/'+name)))
          const call={name,params:structuredClone(params),signal:options.signal,consume}
          result=await calls.run(call,()=>client.callTool({name,arguments:params},{...options,toolDefinition,allowInputRequired:true}))
          if(result?.resultType==='input_required')throw Object.assign(Error('Manual review'),{review:true})
          if(!call.wire)throw Error('Missing dispatch')
        }
        else if(method==='resources/read'){
          // AV3-16. Keep C58 readResource output inert. A generic resource
          // approval cannot release a UI document. UI reads are single-item.
          const mime='text/html;profile=mcp-app'
          const descriptor=catalog.get('resources/'+name)
          const view=/^ui:/i.test(name)
          if(view!==(descriptor.mimeType===mime))throw Error('Unexpected UI descriptor')
          result=await client.readResource({uri:name},options)
          if(view){
            const [item]=result.contents
            if(result.contents.length!==1||item.uri!==name||item.mimeType!==mime||
               typeof item.text!=='string'||'blob' in item)throw Error('Unexpected UI content')
          }else if(result.contents.some(item=>/^ui:/i.test(item.uri)||item.mimeType?.split(';')[0].trim().toLowerCase()==='text/html')){
            throw Error('Unexpected UI content')
          }
        }
        else result=await client.getPrompt({name,arguments:params},options)
      }catch(error){
        // Reuse refresh's retirement boundary. A rejected transport cannot
        // establish whether the peer applied the request. Never replay it.
        if(options.signal.aborted)throw error
        // C58 HEADER_MISMATCH. Permit only an independent discovery
        // refresh, never re-authorize or repeat the attempted operation.
        if(method==='tools/call'&&error?.code===-32020)
          await scan(['tools'],options.signal).catch(()=>{})
        retire('unavailable')
        await close().catch(()=>{})
        const code=error?.review?'INPUT_REQUIRED':error?.code===-32020?'HEADER_MISMATCH':'UNKNOWN'
        throw Object.assign(Error('Unconfirmed operation'),{code})
      }
      options.signal.throwIfAborted()
      check(method,name,params)
      await refresh([kind],options.signal)
      check(method,name,params)
      if(result.isError) throw Error('Tool failed')
      return result
    }}
  } catch(error){
    await close().catch(()=>{})
    throw error
  }
}

// A reconnect always closes the old channel and obtains a new owner decision.
// No failed invocation is resubmitted. The caller must reconcile uncertain effects.
export function connectionSlot(){
  // One slot represents one installed contract. Closing drops all grants
  // and descriptors, but reconnecting must not bless a changed contract.
  // A separately reviewed replacement gets its own slot. Ignore object
  // member order while preserving array order and the full descriptor set.
  let current, generation=0, installed
  function fingerprint(catalog){
    return hash('sha256',JSON.stringify(catalog,(_,value)=>
      value&&typeof value==='object'&&!Array.isArray(value)?
        Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value))
  }
  async function close(){
    generation++
    const entry=current
    current=undefined
    entry?.controller.abort()
    await entry?.session?.close()
  }
  return {close,async connect(peer,authorize){
    const config=structuredClone(peer)
    const closing=close()
    const attempt=generation
    await closing
    if(attempt!==generation) throw Error('Superseded')
    const entry={controller:new AbortController()}
    current=entry
    try{
      const permit=await authorize(attempt)
      if(current!==entry || typeof permit!=='function') throw Error('Denied')
      const session=await connectPeer(config,permit,entry.controller.signal)
      if(current!==entry){
        await session.close()
        throw Error('Superseded')
      }
      entry.session=session
      const observed=fingerprint(session.discover())
      if(current!==entry)throw Error('Superseded')
      if(installed!==undefined&&installed!==observed)throw Error('Schema changed')
      installed=observed
      return session
    } catch(error){
      if(current===entry) await close()
      throw error
    }
  }}
}

// W04 transport-bound subject with Orcel C24 RequestEnvelope scope. Owner-only
// callbacks decide policy independently on every checkpoint, including release.
export async function connectAuthorized(peer,access,signal){
  const config=structuredClone(peer)
  const identity=structuredClone(access.identity)
  const {connections,connection,sessions,currentEpoch,ring,permit}=access
  const target=config.kind==='http'?config.endpoint:(config.application??'test')
  const resolve=()=>{
    const result=sessions.resolve(identity,connections.lookup(connection),currentEpoch,
      ref=>ring.isUnlocked(ref))
    if(!result.ok||!ring.lookup(result.session.applicationKeyRef,result.identity.principal).ok)return
    return {...result.identity,generation:result.session.generation,channel:result.session.channel}
  }
  const original=resolve()
  if(!original)throw Error('Denied')
  return connectPeer(config,(operation,name,input)=>{
    const actor=resolve()
    if(!isDeepStrictEqual(original,actor))return false
    const envelope={version:1,request_id:randomUUID(),client_session_id:identity.handle,
      workspace_id:actor.workspace,capability:'mcp',operation,target,arguments:{name,input}}
    const {generation,channel,...principal}=actor
    return permit(principal,envelope)===true && isDeepStrictEqual(original,resolve())
  },signal)
}

// W05 trusted synthetic coordinator only. Return a closed-over approval
// tied to one W04 session, actor, definition and exact argument snapshot.
// No renderer receives a transport, an owner or a generic invocation API.
export async function prepareToolEffect(peer,access,signal,name,args,operationId){
  if(typeof operationId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(operationId))throw Error('Missing operation')
  const target=structuredClone(peer),params=structuredClone(args)
  if(typeof name!=='string'||!name||!params||Array.isArray(params)||typeof params!=='object'||
     !isDeepStrictEqual(params,JSON.parse(JSON.stringify(params))))throw Error('Invalid tool input')
  const identity=structuredClone(access.identity)
  const signed=access.sessions.resolve(identity,access.connections.lookup(access.connection),access.currentEpoch,
    ref=>access.ring.isUnlocked(ref))
  if(!signed.ok)throw Error('Denied')
  const channel=await connectAuthorized(target,{...access,identity},signal)
  try{
    const definition=channel.discover()['tools/'+name]
    if(!definition)throw Error('Undiscovered operation')
    // Keep the owner-supplied logical operation stable across reconnects.
    // A new approval cannot sidestep an unresolved business key.
    const businessKey='mcp-'+hash('sha256',operationId)
    const {workspace,principal,account,bot,epoch,generation,subject,botRevision,handle,channel:origin}=signed.session
    const id='approval-'+hash('sha256',JSON.stringify(['ZeBot.W13.v1',businessKey,
      workspace,principal,account,bot,epoch,generation,subject,botRevision,handle,origin,target.kind,
      target.endpoint??target.application,target.profile,definition,params]))
    const actionHash=hash('sha256',JSON.stringify([name,params]))
    let used=false
    return {businessKey,id,actionHash,close:channel.close,async send(owner){
      const effect=id
      if(used)throw Error('Consumed approval')
      used=true
      try{
        const reserved=owner.effect(effect)
        if(reserved?.kind!=='action'||reserved.state!=='reserved'||reserved.businessKey!==businessKey)
          throw Error('Missing reservation')
        // Deliberately return no W05 acknowledgment. Only offline readback
        // may settle an attempted write, even after a positive SDK reply.
        await channel.invoke('tools/call',name,params,signal,()=>{
          let permit
          const result=owner.dispatch(effect,entry=>{
            if(entry.businessKey===businessKey&&entry.id===effect)permit=entry.permitUntil
          })
          if(!result.sent||result.outcome!=='unknown'||owner.effect(effect)?.state!=='held')
            throw Error('Missing hold')
          return permit
        })
        return {state:'held'}
      }finally{await channel.close().catch(()=>{})}
    }}
  }catch(error){await channel.close().catch(()=>{});throw error}
}
