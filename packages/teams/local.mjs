// AUTH-1, Zain dac15f2df131f5e6c1074fd84d999c76ee749e29, T3-Code-LICENSE.txt.
// apps/server/src/modelGateway/CapabilityReportHarness.ts (6788f4406776dd92c3c267debb159d5dd3ef6b6e)
// streamHasContent and postCancelledStream adapted for incremental SSE and stop.
// The probe scans a completed response. Add native Ollama discovery, NDJSON,
// bounded streaming (providers.ts readReply) and explicit loopback ports here.
// The owner must trust the local runtime. Port selection cannot verify its identity.
import http from 'node:http'
import {hideSecrets} from '../policy/keyring.ts'

const ports=new Map([['ollama',11434],['ollama-local',11435],['lmstudio',1234]])
function fail(code='INVALID_RESPONSE'){
  const e=new Error(code)
  e.code=code
  if(code==='ABORTED') e.name='AbortError'
  throw e
}

async function request(provider,path,body,signal,consume){
  const port=ports.get(provider)
  if(!port) fail('INVALID_REQUEST')
  const timeout=AbortSignal.timeout(consume?300000:15000)
  const combined=signal?AbortSignal.any([signal,timeout]):timeout
  const payload=body===undefined?undefined:JSON.stringify(body)
  if(payload && Buffer.byteLength(payload)>1048576) fail('INVALID_REQUEST')
  let req,res
  try {
    combined.throwIfAborted()
    res=await new Promise((resolve,reject)=>{
      // No global proxy agent, URL resolution, redirect following or credentials.
      req=http.request({hostname:'127.0.0.1',port,path,agent:false,signal:combined,
        method:payload?'POST':'GET',headers:payload?{'content-type':'application/json'}:{}},resolve)
      req.on('error',reject)
      req.end(payload)
    })
    if(res.statusCode!==200) fail('UNAVAILABLE')
    const decoder=new TextDecoder('utf-8',{fatal:true})
    let tail='',size=0
    for await(const chunk of res){
      combined.throwIfAborted()
      size+=chunk.length
      if(size>4194304) fail()
      const text=tail+decoder.decode(chunk,{stream:true})
      if(!consume){tail=text;continue}
      const lines=text.split(/\r?\n/)
      tail=lines.pop()
      for(const line of lines){
        combined.throwIfAborted()
        if(consume(line)) return
      }
    }
    tail+=decoder.decode()
    combined.throwIfAborted()
    if(!consume) return JSON.parse(tail)
    if(!tail || !consume(tail)) fail('TRUNCATED')
  }catch(e){
    if(signal?.aborted) fail('ABORTED')
    if(timeout.aborted) fail('TIMEOUT')
    if(['INVALID_RESPONSE','TRUNCATED','UNAVAILABLE','MODEL_UNAVAILABLE'].includes(e.code)) throw e
    fail(e instanceof SyntaxError || e.code==='ERR_ENCODING_INVALID_ENCODED_DATA'?'INVALID_RESPONSE':'UNAVAILABLE')
  }finally{
    res?.destroy()
    req?.destroy()
  }
}

function safeName(name){
  return typeof name==='string' && name.length<=256 && /^[a-z0-9_][a-z0-9_./:@+-]*$/i.test(name) &&
    hideSecrets(name)===name && !/oskey:|:\/\/|(?:^|[-.:/@_])cloud(?:$|[-.:/@_])|ollama\.com|\.\./i.test(name)
}
function remote(info){
  return !info || typeof info!=='object' || Array.isArray(info) ||
    !!(info.remote_host || info.remote_model || info.remote || info.cloud ||
       info.details?.remote_host || info.details?.remote_model || info.details?.format==='remote')
}

async function allowed(authorize,signal){
  if(signal?.aborted)fail('ABORTED')
  if(authorize){
    let ok
    try{ok=await authorize()}catch{fail('DENIED')}
    if(ok!==true)fail('DENIED')
    if(signal?.aborted)fail('ABORTED')
  }
}
async function discover(provider,signal,authorize){
  await allowed(authorize,signal)
  const lm=provider==='lmstudio'
  const result=await request(provider,lm?'/v1/models':'/api/tags',undefined,signal)
  const entries=lm?result?.data:result?.models
  if(!Array.isArray(entries) || result.error) fail()
  const ids=new Map(),blocked=new Set()
  for(const entry of entries){
    const id=lm?entry?.id:entry?.name
    if(!safeName(id)) continue
    if(remote(entry) || (!lm && entry.model && entry.model!==id) || ids.has(id)) blocked.add(id)
    // Ollama exposes a content digest for a mutable tag. Other compatible
    // servers may only supply a model name. Never substitute another tag.
    if(entry.digest!==undefined&&(typeof entry.digest!=='string'||!entry.digest.trim()||entry.digest.length>256))blocked.add(id)
    ids.set(id,entry.digest)
  }
  for(const id of blocked)ids.delete(id)
  return ids
}

export async function models(provider,authorize){
  return [...(await discover(provider,undefined,authorize)).keys()]
}

export async function generate({provider,model,messages,signal,onToken,beforeDispatch,authorize,onValidating}={}){
  if(!Array.isArray(messages) || !messages.length || messages.length>512 ||
     typeof onToken!=='function' || (signal!==undefined && !(signal instanceof AbortSignal))) fail('INVALID_REQUEST')
  const conversation=Array.from(messages,item=>{
    const {role,content}=item??{}
    if(!['system','user','assistant'].includes(role) || typeof content!=='string' ||
       !content.trim() || content.length>262144) fail('INVALID_REQUEST')
    return {role,content}
  })
  if(!safeName(model))fail('MODEL_UNAVAILABLE')
  const selected=await discover(provider,signal,authorize)
  if(!selected.has(model))fail('MODEL_UNAVAILABLE')
  const lm=provider==='lmstudio'
  async function checkLocalMetadata(){
    if(lm)return
    await allowed(authorize,signal)
    const info=await request(provider,'/api/show',{model},signal)
    if(remote(info) || info.error || !info.model_info ||
       (Array.isArray(info.capabilities) && !info.capabilities.includes('completion'))) fail('MODEL_UNAVAILABLE')
  }
  await checkLocalMetadata()
  let text='',stopped=false
  const body={model,messages:conversation,stream:true,...(lm?{max_tokens:2048}:{options:{num_predict:2048}})}
  if(signal?.aborted)fail('ABORTED')
  await allowed(authorize,signal)
  beforeDispatch?.()
  await request(provider,lm?'/v1/chat/completions':'/api/chat',body,signal,line=>{
    const trimmed=line.trim()
    if(!trimmed || (lm && trimmed.startsWith(':'))) return false
    if(lm && !trimmed.startsWith('data:')) fail()
    const data=lm?trimmed.slice(5).trim():trimmed
    if(lm && data==='[DONE]'){
      if(!stopped) fail('TRUNCATED')
      return true
    }
    const parsed=JSON.parse(data)
    if(!parsed || parsed.error || parsed.model!==model) fail()
    // Some OpenAI-compatible runtimes append a usage-only event before [DONE].
    if(lm && stopped && Array.isArray(parsed.choices) && parsed.choices.length===0 &&
       parsed.usage && typeof parsed.usage==='object') return false
    if(lm && (!Array.isArray(parsed.choices) || parsed.choices.length!==1 || stopped)) fail()
    const choice=lm?parsed.choices[0]:undefined
    const delta=lm?choice?.delta:parsed.message
    if(!delta || (delta.role && delta.role!=='assistant') || delta.tool_calls || delta.function_call ||
       (delta.content!=null && typeof delta.content!=='string')) fail()
    // Mark the end before emitting any final text. An explicit Stop during
    // release checks must not turn an unverified answer into saved history.
    if(lm?choice.finish_reason!=null:parsed.done===true)onValidating?.()
    if(delta.content){
      text+=delta.content
      onToken(delta.content)
      if(signal?.aborted)fail('ABORTED')
    }
    if(lm){
      if(choice.finish_reason!=null){
        if(choice.finish_reason!=='stop') fail('TRUNCATED')
        stopped=true
      }
      return false
    }
    if(typeof parsed.done!=='boolean') fail()
    if(parsed.done && parsed.done_reason && parsed.done_reason!=='stop') fail('TRUNCATED')
    return parsed.done
  })
  if(signal?.aborted) fail('ABORTED')
  if(!text.trim()) fail()
  // Match authenticatedTeam's final registry check. Disappearance, a new
  // remote alias, or a replaced tag during generation prevents publication.
  // This is a metadata read only. Never resubmit an uncertain generation.
  const current=await discover(provider,signal,authorize)
  if(!current.has(model)||current.get(model)!==selected.get(model))fail('MODEL_UNAVAILABLE')
  // Some Ollama aliases expose their remote origin only through /api/show.
  await checkLocalMetadata()
  await allowed(authorize,signal)
  return text
}
