// AUTH-1. Adapt W11 teams/providers.ts post and dialect validation, and
// Zain dac15f2 apps/server/src/modelGateway/CapabilityProbeRunner.ts
// (0ba86e0966608475c8065a2c402a8a93b62b763f) fixed capability request,
// timeout and explicit unsupported results. Preserve teams/T3-Code-LICENSE.txt.
// Owner-approved synthetic receivers only. Never accept a renderer target,
// history, credentials or user input. This is not a hosted provider client.
import {hideSecrets} from '../policy/keyring.ts'
import {request,type IncomingMessage} from 'node:http'
import {isDeepStrictEqual} from 'node:util'

type Profile={provider:string,model:string,bot:string,account:string,endpoint:string,dataClass:'synthetic'}
const chat='/v1/chat/completions'
const dialects=new Map<string,[string,string]>([
  ['openai',['responses','/v1/responses']],['anthropic',['messages','/v1/messages']],
  ['gemini',['generateContent','/v1beta/models/{model}:generateContent']],
  ['deepseek',['chat',chat]],['xai',['chat',chat]],['openrouter',['chat','/api/v1/chat/completions']],
  ['ollama',['ollama','/api/chat']],['lmstudio',['chat',chat]],['openai-compatible',['chat',chat]],
  ['llama.cpp',['chat',chat]]
])
function fail():never{throw Error('Unverified local probe')}

async function post(url:URL,headers:Record<string,string>,body:object,signal:AbortSignal){
  signal.throwIfAborted()
  const response=await new Promise<IncomingMessage>((resolve,reject)=>{
    const req=request(url,{method:'POST',headers,agent:false,signal},resolve)
    req.on('error',reject)
    req.end(JSON.stringify(body))
  })
  try{
    if(response.statusCode!==200||response.headers['content-type']?.split(';')[0]!=='application/json')fail()
    const chunks:Buffer[]=[]
    let size=0
    for await(const chunk of response){
      signal.throwIfAborted()
      size+=chunk.length
      if(size>1048576)fail()
      chunks.push(chunk)
    }
    if(!response.complete)fail()
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
  }finally{response.destroy()}
}

export async function probeLocal(profile:Profile,permit:(profile:Profile)=>boolean,signal?:AbortSignal){
  try{
    const pin=structuredClone(profile)
    const {provider,model,bot,account,endpoint,dataClass}=pin
    const spec=dialects.get(provider)
    if(!spec||dataClass!=='synthetic'||Object.keys(pin).sort().join(',')!=='account,bot,dataClass,endpoint,model,provider'||
       ![bot,account,model].every(s=>typeof s==='string'&&hideSecrets(s)===s&&!/oskey:/i.test(s)&&/^[a-zA-Z0-9_][a-zA-Z0-9_:.@-]{0,127}$/.test(s))||
       /(?:^|[-.:@_])cloud(?:$|[-.:@_])|\.\./i.test(model))fail()
    const [dialect,path]=spec
    const url=new URL(endpoint)
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||Number(url.port)<1024||
       endpoint!==url.origin+path.replace('{model}',model))fail()
    const stop=AbortSignal.any([AbortSignal.timeout(2500),...(signal?[signal]:[])])
    const authorize=()=>{
      if(permit(structuredClone(pin))!==true)fail()
      stop.throwIfAborted()
    }
    const prompt='Return only {"verified":true}.'
    const messages=[{role:'user',content:prompt}]
    const headers:Record<string,string>={'content-type':'application/json'}
    let body:object
    if(dialect==='messages'){
      headers['x-api-key']='synthetic-key'
      headers['anthropic-version']='2023-06-01'
      body={model,messages,max_tokens:32}
    }else if(dialect==='generateContent'){
      headers['x-goog-api-key']='synthetic-key'
      body={contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:32}}
    }else if(dialect==='ollama'){
      body={model,messages,stream:false,options:{num_predict:32}}
    }else{
      if(!['lmstudio','llama.cpp'].includes(provider))headers.authorization='Bearer synthetic-key'
      body=dialect==='responses'?{model,input:prompt,max_output_tokens:32,store:false}:
        {model,messages,max_tokens:32,...(provider==='openrouter'?{provider:{only:['openai'],allow_fallbacks:false}}:{})}
    }
    authorize()
    const r=await post(url,headers,body,stop)
    if(!r||r.error!=null||(dialect==='generateContent'?r.modelVersion:r.model)!==model)fail()
    let input:number,output:number,total:number,text:string
    if(dialect==='responses'){
      const part=r.output[0]
      if(r.status!=='completed'||!Array.isArray(r.output)||r.output.length!==1||
        part.status!=='completed'||part.role!=='assistant'||part.type!=='message'||
        !Array.isArray(part.content)||part.content.length!==1||part.content[0].type!=='output_text')fail()
      text=part.content[0].text
      input=r.usage.input_tokens;output=r.usage.output_tokens;total=r.usage.total_tokens
    }else if(dialect==='messages'){
      if(r.type!=='message'||r.role!=='assistant'||r.stop_reason!=='end_turn'||!Array.isArray(r.content)||
        r.content.length!==1||r.content[0].type!=='text'||r.usage.cache_creation_input_tokens||r.usage.cache_read_input_tokens)fail()
      text=r.content[0].text
      input=r.usage.input_tokens;output=r.usage.output_tokens;total=input+output
    }else if(dialect==='generateContent'){
      const candidate=r.candidates[0],parts=candidate.content.parts
      if(!Array.isArray(r.candidates)||r.candidates.length!==1||candidate.finishReason!=='STOP'||
        candidate.content.role!=='model'||!Array.isArray(parts)||parts.length!==1||
        !isDeepStrictEqual(parts[0],{text:parts[0].text}))fail()
      text=parts[0].text
      input=r.usageMetadata.promptTokenCount;output=r.usageMetadata.candidatesTokenCount;total=r.usageMetadata.totalTokenCount
    }else{
      const native=dialect==='ollama'
      if(native){
        if(r.done!==true||r.done_reason!=='stop')fail()
        input=r.prompt_eval_count;output=r.eval_count;total=input+output
      }else{
        if(!Array.isArray(r.choices)||r.choices.length!==1||r.choices[0].finish_reason!=='stop'||
          provider==='openrouter'&&r.provider!=='OpenAI')fail()
        input=r.usage.prompt_tokens;output=r.usage.completion_tokens;total=r.usage.total_tokens
      }
      const message=native?r.message:r.choices[0].message
      if(message.role!=='assistant'||message.tool_calls!=null||message.function_call!=null||message.refusal!=null)fail()
      text=message.content
    }
    if(![input,output,total].every(n=>Number.isSafeInteger(n)&&n>0)||input+output!==total||output>32||
      typeof text!=='string'||!/^\s*\{\s*"verified"\s*:\s*true\s*\}\s*$/.test(text))fail()
    authorize()
    return {provider,responder:provider==='openrouter'?'OpenAI':provider,model,dialect,privacy:'synthetic-loopback',result:{verified:true},usage:{input,output,total},
      supports:{text:true,tools:false,stream:false,media:false,hosted:false}}
  }catch{fail()}
}

// --- X02 V4 Model Discovery, Capabilities, Locality & Entitlement Evidence ---
// COPY-FIRST: Adapts Gomri F17 (list_available_ollama_models) and Golam GL05
// (route_profile locality/hardware/privacy precedence).

export type V4ModelCapability = 'text' | 'tools' | 'structured' | 'streaming' | 'vision' | 'audio' | 'reasoning'
export type V4CapabilityProof = 'supported' | 'unsupported' | 'unknown'
export type V4PricingStatus = 'zero-local' | 'reviewed-rate' | 'unknown-unpriced'

const ALL_V4_CAPABILITIES: readonly V4ModelCapability[] = [
  'text',
  'tools',
  'structured',
  'streaming',
  'vision',
  'audio',
  'reasoning',
]

export interface V4ProbeFixtureItem {
  providerModelId: string
  modelRevision?: string
  installedDigest?: string
  remoteAlias?: string
  contextLimit: number
  pricingStatus: V4PricingStatus
  verifiedCapabilities: V4ModelCapability[]
  unsupportedCapabilities?: V4ModelCapability[]
}

export interface V4ModelDescriptor {
  connectionId: string
  accountGrantId: string
  endpoint: string
  endpointVersion: string
  providerModelId: string
  modelRevision: string
  installedDigest?: string
  remoteAlias?: string
  contextLimit: number
  locality: string
  pricingStatus: V4PricingStatus
  observedAt: number
  expiresAt: number
  capabilities: Record<V4ModelCapability, V4CapabilityProof>
  unknowns: V4ModelCapability[]
}

export interface V4DiscoveryResult {
  cacheKey: string
  fromCache: boolean
  observedAt: number
  expiresAt: number
  descriptors: V4ModelDescriptor[]
}

export function createProfileDiscoveryService(options?: {now?: () => number; ttlMs?: number}) {
  const clock = options?.now ?? (() => Date.now())
  const ttlMs = options?.ttlMs ?? 60_000
  const cache = new Map<string, V4DiscoveryResult>()

  async function discover(request: {
    connectionId: string
    accountGrantId: string
    endpoint: string
    endpointVersion: string
    locality: string
    forceRefresh?: boolean
    probeFixture: V4ProbeFixtureItem[]
  }): Promise<V4DiscoveryResult> {
    const cacheKey = `${request.endpoint}::${request.accountGrantId}::${request.endpointVersion}`
    const now = clock()
    const cached = cache.get(cacheKey)
    if (!request.forceRefresh && cached && now < cached.expiresAt) {
      return {...cached, fromCache: true, descriptors: structuredClone(cached.descriptors)}
    }

    const descriptors: V4ModelDescriptor[] = request.probeFixture.map((item) => {
      const capabilities = {} as Record<V4ModelCapability, V4CapabilityProof>
      const unknowns: V4ModelCapability[] = []
      const verified = new Set(item.verifiedCapabilities)
      const unsupported = new Set(item.unsupportedCapabilities ?? [])
      for (const cap of ALL_V4_CAPABILITIES) {
        // Each capability requires its own explicit proof; never infer tools from text.
        if (verified.has(cap)) capabilities[cap] = 'supported'
        else if (unsupported.has(cap)) capabilities[cap] = 'unsupported'
        else {
          capabilities[cap] = 'unknown'
          unknowns.push(cap)
        }
      }
      return {
        connectionId: request.connectionId,
        accountGrantId: request.accountGrantId,
        endpoint: request.endpoint,
        endpointVersion: request.endpointVersion,
        providerModelId: item.providerModelId,
        modelRevision: item.modelRevision ?? item.installedDigest ?? 'unversioned',
        ...(item.installedDigest ? {installedDigest: item.installedDigest} : {}),
        ...(item.remoteAlias ? {remoteAlias: item.remoteAlias} : {}),
        contextLimit: item.contextLimit,
        locality: request.locality,
        pricingStatus: item.pricingStatus,
        observedAt: now,
        expiresAt: now + ttlMs,
        capabilities,
        unknowns,
      }
    })

    const result: V4DiscoveryResult = {
      cacheKey,
      fromCache: false,
      observedAt: now,
      expiresAt: now + ttlMs,
      descriptors,
    }
    cache.set(cacheKey, result)
    return structuredClone(result)
  }

  function checkRequiredCapabilities(
    descriptor: V4ModelDescriptor,
    required: readonly V4ModelCapability[],
  ): {ok: boolean; missingOrUnknown: V4ModelCapability[]} {
    const missingOrUnknown = required.filter((cap) => descriptor.capabilities[cap] !== 'supported')
    return {ok: missingOrUnknown.length === 0, missingOrUnknown}
  }

  function evaluateBoundAgents(
    bindings: ReadonlyArray<{agentId: string; accountGrantId: string; modelId: string; installedDigest?: string}>,
    discovery: V4DiscoveryResult,
  ): Array<{agentId: string; status: 'ready' | 'model_missing'; autoFallbackAllowed: false; reason?: string}> {
    return bindings.map((binding) => {
      const found = discovery.descriptors.find(
        (d) =>
          d.accountGrantId === binding.accountGrantId &&
          d.providerModelId === binding.modelId &&
          (!binding.installedDigest || d.installedDigest === binding.installedDigest),
      )
      if (!found) {
        return {
          agentId: binding.agentId,
          status: 'model_missing',
          autoFallbackAllowed: false,
          reason: `Bound model ${binding.modelId} is missing or changed digest on ${binding.accountGrantId}`,
        }
      }
      return {agentId: binding.agentId, status: 'ready', autoFallbackAllowed: false}
    })
  }

  return {discover, checkRequiredCapabilities, evaluateBoundAgents}
}
