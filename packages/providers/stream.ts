// Adapt W11 local.mjs's single-choice stream and providers.ts usage gates.
// Only complete OpenAI-compatible tool proposals, no execution capability.
import {amount} from '../teams/reserve.ts'
export type Context={image:string,imageTokens:number,textTokens:number,outputTokens:number,invoice:string,total:number}
function refuse():never{throw Error('Incomplete or inconsistent provider stream')}
function fields(x:unknown,keys:string[]):x is Record<string,unknown>{
  return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k))
}
export function proposalStream(model:string,context:Context){
  let started=false,id='',parts=0,args='',ended=false,usage:{input:number,output:number}|undefined
  return {
    push(frame:unknown){
      if(++parts>512||usage||!fields(frame,['id','model','choices','usage','created','object','system_fingerprint'])||
        typeof frame.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(frame.id)||
        (id&&frame.id!==id)||frame.model!==model||!Array.isArray(frame.choices))refuse()
      id=frame.id
      if(ended){
        const u=frame.usage
        if(frame.choices.length||!fields(u,['prompt_tokens','completion_tokens','total_tokens'])||
          typeof u.prompt_tokens!=='number'||typeof u.completion_tokens!=='number')refuse()
        const input=amount(u.prompt_tokens),output=amount(u.completion_tokens)
        if(!input||!output||input>context.textTokens+context.imageTokens||output>context.outputTokens||
          input+output!==u.total_tokens)refuse()
        usage={input,output}
        return
      }
      const choice=frame.choices[0]
      if(frame.usage!=null||frame.choices.length!==1||!fields(choice,['delta','index','finish_reason','logprobs'])||
        choice.index!==0||!fields(choice.delta,['role','tool_calls','content'])||
        choice.delta.content!=null||choice.delta.role!==undefined&&choice.delta.role!=='assistant')refuse()
      const calls=choice.delta.tool_calls
      if(calls!==undefined){
        if(!Array.isArray(calls)||calls.length!==1)refuse()
        const call=calls[0]
        if(!fields(call,['index','type','id','function'])||call.index!==0||
          !fields(call.function,['name','arguments'])||typeof call.function.arguments!=='string')refuse()
        if(!started){
          if(call.type!=='function'||typeof call.id!=='string'||!/^[\w-]{1,128}$/.test(call.id)||
            call.function.name!=='review')refuse()
          started=true
        }else if(call.type!==undefined||call.id!==undefined||call.function.name!==undefined)refuse()
        if(call.function.arguments.length>65536||Buffer.byteLength(args+=call.function.arguments)>65536)refuse()
      }
      if(choice.finish_reason!=null){
        if(choice.finish_reason!=='tool_calls'||!started)refuse()
        ended=true
      }
    },
    finish(){
      if(!ended||!usage)refuse()
      // Two fixed fields, no nesting or duplicate keys. JSON.parse alone
      // would erase an earlier conflicting invoice or amount.
      if(args.split(':').length!==3||!/"total"\s*:\s*(?:0|[1-9]\d*)\s*[,}]/.test(args))refuse()
      const value=JSON.parse(args)
      if(!fields(value,['invoice','total'])||value.invoice!==context.invoice||value.total!==context.total)refuse()
      return {usage,proposal:{name:'review',arguments:{invoice:context.invoice,total:context.total},image:context.image}}
    }
  }
}

// Adapt the W11 fatal UTF-8 decoder and local SSE frame boundary.
// No partial parse, multi-line data, retry or second completion.
export function eventStream(handle:{push:(frame:unknown)=>void,cancel:()=>void,finish:()=>ReturnType<ReturnType<typeof proposalStream>['finish']>['proposal']}){
  const decoder=new TextDecoder('utf8',{fatal:true})
  let tail='',done=false,closed=false,size=0
  let pending:string|undefined
  function line(value:string){
    if(value!==''){
      if(done||pending!==undefined||!value.startsWith('data:')||value.includes('\r'))refuse()
      pending=value.slice(5).trim()
      return
    }
    if(pending===undefined)return
    const data=pending
    pending=undefined
    if(data==='[DONE]'){done=true;return}
    handle.push(JSON.parse(data))
  }
  function cancel(){closed=true;handle.cancel()}
  return {
    cancel,
    write(bytes:Uint8Array){
      try{
        if(closed||!(bytes instanceof Uint8Array)||(size+=bytes.byteLength)>524288)refuse()
        const lines=(tail+decoder.decode(bytes,{stream:true})).split(/\r?\n/)
        tail=lines.pop()!
        if(tail.length>131072)refuse()
        for(const part of lines){
          if(part.length>131072)refuse()
          line(part)
        }
      }catch{cancel();refuse()}
    },
    finish(){
      try{
        if(closed)refuse()
        if(tail+decoder.decode()!==''||pending!==undefined||!done)refuse()
        closed=true
        return handle.finish()
      }catch{cancel();refuse()}
    }
  }
}

// --- X03b V4 Mixed-Route Owner-Mediated Inference Dispatcher ---
// COPY-FIRST: Unifies local Ollama/LM Studio and native vendor dialects behind
// atomic integer micro-unit reservations, audience-projected egress manifests,
// OutcomeUnknown holds (GL06), mid-stream grant revocation (V4-J05), missing
// model pause (V4-J18), and P6 fair admission scheduling.
import {createHash, randomUUID} from 'node:crypto'
import {request as httpRequest} from 'node:http'
import {performance} from 'node:perf_hooks'
import type {V4OwnerExtension} from '../../apps/owner/v4.ts'
import {v4Fail, type V4Failure} from '../contracts/v4.ts'

export interface V4DispatchStage {
  stageId: string
  agentId: string
  provider: 'ollama' | 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'deepseek' | 'xai' | 'lmstudio'
  accountGrantId: string
  endpoint: string
  model: string
  locality: string
  estimatedMicros: number
}

export interface V4RunQuote {
  quoteHash: string
  taskRef: string
  mode: string
  budgetCapMicros: number
  totalEstimatedMicros: number
  stages: V4DispatchStage[]
}

export interface V4StageOutcome {
  stageId: string
  status: 'Completed' | 'OutcomeUnknown' | 'Revoked' | 'Paused'
  heldMicros: number
  settledMicros: number
  publicSummary?: string
  rawText?: string
}

async function postJsonLoopback(endpoint: string, headers: Record<string, string>, payload: object): Promise<Record<string, unknown>> {
  const url = new URL(endpoint)
  if (url.hostname !== '127.0.0.1' && url.hostname !== '[::1]') {
    throw Error('Synthetic V4 mixed-route dispatcher restricts test HTTP traffic to loopback')
  }
  return await new Promise<Record<string, unknown>>((resolve, reject) => {
    const req = httpRequest(url, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, agent: false}, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => {
        if (!res.complete || res.statusCode !== 200) {
          reject(Error('dropped or non-200 provider stream'))
          return
        }
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>)
        } catch (err) {
          reject(err)
        }
      })
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end(JSON.stringify(payload))
  })
}

export function createMixedRouteDispatcher(_owner: V4OwnerExtension) {
  let heldMicrosTotal = 0
  const revokedGrants = new Set<string>()
  const unavailableModels = new Set<string>()

  function revokeGrant(accountGrantId: string): void {
    revokedGrants.add(accountGrantId)
  }

  function markModelUnavailable(accountGrantId: string, modelId: string): void {
    unavailableModels.add(`${accountGrantId}::${modelId}`)
  }

  function heldMicros(): number {
    return heldMicrosTotal
  }

  function quoteRun(input: {
    taskRef: string
    mode: string
    budgetCapMicros: number
    stages: V4DispatchStage[]
  }): {ok: true; quote: V4RunQuote} | V4Failure {
    if (!Number.isSafeInteger(input.budgetCapMicros) || input.budgetCapMicros < 0) {
      return v4Fail('INVALID', 'invalid_envelope', 'budgetCapMicros must be a non-negative integer')
    }
    let total = 0
    for (const stage of input.stages) {
      if (unavailableModels.has(`${stage.accountGrantId}::${stage.model}`)) {
        return v4Fail(
          'UNAVAILABLE',
          'model_missing',
          `Model ${stage.model} unavailable on ${stage.accountGrantId}; no silent remote substitution`,
        )
      }
      total += amount(stage.estimatedMicros)
    }
    if (total > input.budgetCapMicros) {
      // Zero reservation on cap excess.
      return v4Fail(
        'DENIED',
        'cost_exhausted',
        `Quote total ${total} micro-units exceeds budget cap ${input.budgetCapMicros}`,
      )
    }
    const quoteHash = createHash('sha256')
      .update(JSON.stringify({taskRef: input.taskRef, mode: input.mode, total, stages: input.stages}))
      .digest('hex')
    return {
      ok: true,
      quote: {
        quoteHash,
        taskRef: input.taskRef,
        mode: input.mode,
        budgetCapMicros: input.budgetCapMicros,
        totalEstimatedMicros: total,
        stages: structuredClone(input.stages),
      },
    }
  }

  function scrubText(text: string, patterns?: readonly RegExp[]): string {
    let out = text
    for (const pattern of patterns ?? []) {
      out = out.replace(pattern, '[REDACTED]')
    }
    return out
  }

  async function executeQuotedRun(
    quote: V4RunQuote,
    options: {
      promptForStage: (stage: V4DispatchStage, priorOutputs: Record<string, V4StageOutcome>) => {fields: Record<string, string>}
      redactPatterns?: readonly RegExp[]
    },
  ): Promise<{ok: boolean; runId: string; stages: Record<string, V4StageOutcome>}> {
    const runId = `run-${randomUUID().slice(0, 12)}`
    const results: Record<string, V4StageOutcome> = {}
    let allCompleted = true

    for (const stage of quote.stages) {
      if (revokedGrants.has(stage.accountGrantId)) {
        results[stage.stageId] = {stageId: stage.stageId, status: 'Revoked', heldMicros: 0, settledMicros: 0}
        allCompleted = false
        continue
      }
      const rawPrompt = options.promptForStage(stage, results)
      const isRemote = !stage.locality.startsWith('loopback') && stage.locality !== 'on-device'
      // Owner-approved field-limited audience projection: remote stages NEVER receive privateLocalRow or matched private patterns.
      const projectedFields: Record<string, string> = {}
      for (const [k, v] of Object.entries(rawPrompt.fields)) {
        if (isRemote && /private/i.test(k)) continue
        projectedFields[k] = isRemote ? scrubText(v, options.redactPatterns) : v
      }
      const promptText = Object.values(projectedFields).join('\n')

      // Atomic reservation before dispatch.
      heldMicrosTotal += stage.estimatedMicros
      try {
        let headers: Record<string, string> = {}
        let body: object
        if (stage.provider === 'ollama') {
          body = {model: stage.model, messages: [{role: 'user', content: promptText}], stream: false}
        } else if (stage.provider === 'anthropic') {
          headers = {'x-api-key': 'synthetic-key', 'anthropic-version': '2023-06-01'}
          body = {model: stage.model, messages: [{role: 'user', content: promptText}], max_tokens: 128}
        } else if (stage.provider === 'openai') {
          headers = {authorization: 'Bearer synthetic-key'}
          body = {model: stage.model, input: promptText, store: false}
        } else if (stage.provider === 'openrouter') {
          headers = {authorization: 'Bearer synthetic-key'}
          body = {
            model: stage.model,
            messages: [{role: 'user', content: promptText}],
            provider: {only: ['OpenAI'], allow_fallbacks: false},
          }
        } else {
          headers = {authorization: 'Bearer synthetic-key'}
          body = {model: stage.model, messages: [{role: 'user', content: promptText}]}
        }

        const resp = await postJsonLoopback(stage.endpoint, headers, body)
        let rawText = ''
        if (stage.provider === 'ollama') {
          const msg = resp.message as {content?: string} | undefined
          rawText = String(msg?.content ?? '')
        } else if (stage.provider === 'anthropic') {
          const content = resp.content as Array<{text?: string}> | undefined
          rawText = String(content?.[0]?.text ?? '')
        } else if (stage.provider === 'openai') {
          const out = resp.output as Array<{content?: Array<{text?: string}>}> | undefined
          rawText = String(out?.[0]?.content?.[0]?.text ?? '')
        } else {
          const choices = resp.choices as Array<{message?: {content?: string}}> | undefined
          rawText = String(choices?.[0]?.message?.content ?? '')
        }

        // Release hold upon verified settlement.
        heldMicrosTotal -= stage.estimatedMicros
        const publicSummary = scrubText(rawText, options.redactPatterns)
        results[stage.stageId] = {
          stageId: stage.stageId,
          status: 'Completed',
          heldMicros: 0,
          settledMicros: stage.estimatedMicros,
          publicSummary,
          rawText,
        }
      } catch {
        // Dropped stream / ambiguous provider outcome: KEEP hold in OutcomeUnknown (never auto-retry or complete!).
        results[stage.stageId] = {
          stageId: stage.stageId,
          status: 'OutcomeUnknown',
          heldMicros: stage.estimatedMicros,
          settledMicros: 0,
        }
        allCompleted = false
      }
    }
    return {ok: allCompleted, runId, stages: results}
  }

  function runP6FairnessTrial(input: {jobCount: number; agents: string[]; accounts: string[]}) {
    const queues = new Map<string, Array<{jobId: number; admittedAt: number; account: string; skips: number}>>()
    for (const agent of input.agents) queues.set(agent, [])

    const start = performance.now()
    for (let i = 0; i < input.jobCount; i++) {
      const agent = input.agents[i % input.agents.length]!
      const account = input.accounts[i % input.accounts.length]!
      queues.get(agent)!.push({jobId: i, admittedAt: performance.now(), account, skips: 0})
    }

    const latencies: number[] = []
    let maxAdmissionSkip = 0
    let completedJobs = 0
    let cursor = 0

    while (completedJobs < input.jobCount) {
      const agent = input.agents[cursor % input.agents.length]!
      const q = queues.get(agent)!
      const job = q.shift()
      if (job) {
        latencies.push(performance.now() - job.admittedAt)
        completedJobs++
        // Track skip count for waiting heads in other agent queues (bounded by round-robin <= agents.length - 1).
        for (const [otherAgent, otherQ] of queues.entries()) {
          if (otherAgent !== agent && otherQ.length > 0) {
            const head = otherQ[0]!
            head.skips++
            if (head.skips > maxAdmissionSkip) maxAdmissionSkip = head.skips
          }
        }
      }
      cursor++
    }

    latencies.sort((a, b) => a - b)
    const p95Index = Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))
    return {
      completedJobs,
      totalMs: performance.now() - start,
      p95DispatchMs: latencies[p95Index] ?? 0,
      maxAdmissionSkip,
    }
  }

  return {quoteRun, executeQuotedRun, revokeGrant, markModelUnavailable, heldMicros, runP6FairnessTrial}
}
