// Adapted from Nod remote.ts by n8n GmbH, Apache-2.0. See README.md.
import {randomUUID} from 'node:crypto'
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
  signal?.throwIfAborted()
  const {Client,StreamableHTTPClientTransport}=await sdk('client')
  const client=new Client({name:'zebot',version:'0.1.0'})
  let transport
  if(peer.kind==='http'){
    const url=new URL(peer.endpoint)
    if(url.origin!=='http://127.0.0.1:'+url.port || url.href!==url.origin+'/mcp' ||
       typeof peer.token!=='string' || !/^[A-Za-z0-9_-]{16,128}$/.test(peer.token)) throw Error('Invalid peer')
    const headers={authorization:'Bearer '+peer.token}
    const request=async(input,init)=>{
      if(new URL(input instanceof Request?input.url:input).href!==url.href) throw Error('Endpoint changed')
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
  let state='connecting',lastChecked=null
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
    check('connect')
    await client.connect(transport,{timeout:60000,signal})
    const caps=client.getServerCapabilities()
    async function scan(kinds,abort){
      const found=new Map()
      for(const kind of kinds){
        if(!caps?.[kind]) continue
        const method=kind+'/list', cursors=new Set()
        let cursor
        for(let page=0;page<20;page++){
          check(method)
          abort?.throwIfAborted()
          const listed=await client.request({method,params:cursor?{cursor}:{}},{timeout:15000,signal:abort})
          for(const item of listed[kind]){
            const key=kind+'/'+(kind==='resources'?item.uri:item.name)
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
    return {close,health,async probe(){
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
    },async invoke(method,name,args={},abort){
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
        if(method==='tools/call')result=await client.callTool({name,arguments:params},options)
        else if(method==='resources/read')result=await client.readResource({uri:name},options)
        else result=await client.getPrompt({name,arguments:params},options)
      }catch(error){
        // Reuse refresh's retirement boundary. A rejected transport cannot
        // establish whether the peer applied the request. Never replay it.
        if(options.signal.aborted)throw error
        retire('unavailable')
        await close().catch(()=>{})
        throw Error('Unconfirmed operation')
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
  let current, generation=0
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
    return result.identity
  }
  const original=resolve()
  if(!original)throw Error('Denied')
  return connectPeer(config,(operation,name,input)=>{
    const actor=resolve()
    if(!isDeepStrictEqual(original,actor))return false
    const envelope={version:1,request_id:randomUUID(),client_session_id:identity.handle,
      workspace_id:actor.workspace,capability:'mcp',operation,target,arguments:{name,input}}
    return permit(actor,envelope)===true && isDeepStrictEqual(original,resolve())
  },signal)
}
