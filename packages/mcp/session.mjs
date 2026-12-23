// Adapted from Nod remote.ts by n8n GmbH, Apache-2.0. See README.md.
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
    const request=(input,init)=>{
      if(new URL(input instanceof Request?input.url:input).href!==url.href) throw Error('Endpoint changed')
      return fetch(input,{...init,redirect:'error'})
    }
    transport=new StreamableHTTPClientTransport(url,{requestInit:{headers},fetch:request})
  } else if(peer.kind==='stdio'){
    const {StdioClientTransport}=await sdk('client','stdio')
    transport=new StdioClientTransport({command:process.execPath,args:[join(import.meta.dirname,'peer.mjs')],
      env:{ZEBOT_MCP_STAGE:process.env.ZEBOT_MCP_STAGE}})
  } else throw Error('Unknown peer')
  let closed=false
  const catalog=new Map()
  const close=async()=>{closed=true;catalog.clear();await client.close()}
  client.onclose=()=>{closed=true;catalog.clear()}
  const check=(method,name,params)=>{
    signal?.throwIfAborted()
    if(closed || permit(method,name,structuredClone(params))!==true) throw Error('Denied')
  }
  try{
    check('connect')
    await client.connect(transport,{timeout:60000,signal})
    const caps=client.getServerCapabilities()
    for(const kind of ['tools','resources','prompts']){
      if(!caps?.[kind]) continue
      const method=kind+'/list', cursors=new Set()
      let cursor
      for(let page=0;page<20;page++){
        check(method)
        const listed=await client.request({method,params:cursor?{cursor}:{}},{timeout:15000,signal})
        for(const item of listed[kind]){
          const key=kind+'/'+(kind==='resources'?item.uri:item.name)
          if(catalog.has(key)||catalog.size>=512) throw Error('Ambiguous catalog')
          catalog.set(key,item)
        }
        cursor=listed.nextCursor
        if(cursor===undefined) break
        if(!cursor || cursors.has(cursor) || page===19) throw Error('Invalid pagination')
        cursors.add(cursor)
      }
    }
    check('ready')
    return {close,discover(){
      check('discover')
      return structuredClone(Object.fromEntries(catalog))
    },async invoke(method,name,args={},abort){
      const params=structuredClone(args)
      const kind=method.split('/')[0]
      const options={timeout:15000,signal:AbortSignal.any([signal,abort].filter(Boolean))}
      options.signal.throwIfAborted()
      check(method,name,params)
      if(!catalog.has(kind+'/'+name)) throw Error('Undiscovered operation')
      let result
      if(method==='tools/call') result=await client.callTool({name,arguments:params},options)
      else if(method==='resources/read') result=await client.readResource({uri:name},options)
      else if(method==='prompts/get') result=await client.getPrompt({name,arguments:params},options)
      else throw Error('Unsupported method')
      options.signal.throwIfAborted()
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
