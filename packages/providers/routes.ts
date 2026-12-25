// W31 owner-only. Reuse W11 authenticatedPreferences and adapt providerEditor.
// Zain C02/C11/C12 at dac15f2df131f5e6c1074fd84d999c76ee749e29.
// Registry, privacy classification, bot and request policy are trusted inputs.
import {hash,randomUUID} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'
import {authenticatedPreferences} from '../teams/providers.ts'
import type {Route} from '../teams/index.ts'
import {amount,costByCategory} from '../teams/reserve.ts'
import {hideSecrets,isKeyReference} from '../policy/keyring.ts'

type Capability='text'|'structured'|'tools'|'image'|'stream'
export type ProfileRoute=Route & {local:boolean,capabilities:readonly Capability[]}
type Access=Omit<Parameters<typeof authenticatedPreferences>[2],'available'> & {available:()=>readonly ProfileRoute[]}
type Profile={id:string,revision:number,persona:string,restricted:boolean}
type Demand={input:number,output:number,capabilities:readonly Capability[],restricted:boolean}
type History='none'|'selected'
const slug=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
function deny():never{throw Error('Provider selection unavailable')}
function features(values:readonly Capability[]){
  return Array.isArray(values)&&values.length>0&&values.length<=5&&new Set(values).size===values.length&&
    Array.from(values).every(c=>['text','structured','tools','image','stream'].includes(c))
}
// Restrict previews to the W11 compatibility and W31 probe paths. Do not
// render arbitrary registry URLs, which may embed credentials in the path.
function dialect(r:ProfileRoute,path:string){
  if(r.version!=='v1')return false
  if(r.provider==='anthropic')return path==='/v1/messages'
  if(r.provider==='openrouter')return path==='/api/v1/chat/completions'
  if(r.provider==='gemini')return path==='/v1beta/openai/chat/completions'||
    path==='/v1beta/models/'+r.model+':generateContent'
  if(r.provider==='ollama'&&path==='/api/chat')return true
  if(r.provider==='openai'&&path==='/v1/responses')return true
  return ['openai','ollama','lmstudio','openai-compatible','llama.cpp','deepseek','xai'].includes(r.provider)&&
    path==='/v1/chat/completions'
}
function eligible(r:ProfileRoute,profile:Profile,d:Demand){
  try{
    if(r.enabled!==true||typeof r.local!=='boolean'||((profile.restricted||d.restricted)&&!r.local)||
      !features(r.capabilities)||!d.capabilities.every(c=>r.capabilities.includes(c))||
      !Number.isSafeInteger(r.context)||r.context<d.input+d.output||!isKeyReference(r.credential)||
      ![r.provider,r.instanceId,r.version,r.account].every(s=>typeof s==='string'&&slug.test(s)&&hideSecrets(s)===s)||
      typeof r.model!=='string'||!/^[a-z0-9_][a-z0-9_./:@+-]{0,255}$/i.test(r.model)||
      /oskey:|:\/\/|\.\./i.test(r.model)||hideSecrets(r.model)!==r.model)return false
    const url=new URL(r.endpoint)
    const loopback=['127.0.0.1','[::1]'].includes(url.hostname)
    if(url.href!==r.endpoint||url.username||url.password||url.search||url.hash||
      hideSecrets(r.endpoint)!==r.endpoint||!dialect(r,url.pathname)||
      (url.protocol!=='https:'&&!(loopback&&url.protocol==='http:')))return false
    if(r.local&&(!loopback||!['ollama','lmstudio','llama.cpp'].includes(r.provider)||
      /(?:^|[-.:/@_])cloud(?:$|[-.:/@_])|ollama\.com/i.test(r.model)))return false
    costByCategory(r,d.input,d.output)
    return true
  }catch{return false}
}

export function providerRoutes(db:DatabaseSync,workspace:string,access:Access,profile:()=>Profile){
  const choices=authenticatedPreferences(db,workspace,access)
  const bot=profile().id
  const identity=structuredClone(access.identity)
  const options=new Map<string,{route:ProfileRoute,demand:Demand,profile:Profile,revision:number}>()
  db.exec(`CREATE TABLE IF NOT EXISTS provider_policies(
    workspace TEXT,bot TEXT,revision INTEGER,history TEXT,digest TEXT,PRIMARY KEY(workspace,bot)
  ) STRICT`)
  function live(){
    const actor=access.sessions.resolve(identity,access.connections.lookup(access.connection),
      access.currentEpoch,ref=>access.ring.isUnlocked(ref))
    const current=structuredClone(profile())
    if(!actor.ok||actor.identity.workspace!==workspace||typeof bot!=='string'||!slug.test(bot)||
      current.id!==bot||typeof current.persona!=='string'||typeof current.restricted!=='boolean'||
      !Number.isSafeInteger(current.revision)||current.revision<1)deny()
    return {current,actor:actor.identity,binding:choices.binding(bot),
      session:JSON.stringify([actor.session.principal,actor.session.epoch,actor.session.generation])}
  }
  function visible(d:Demand){
    if(!features(d.capabilities)||typeof d.restricted!=='boolean'||!amount(d.output))deny()
    amount(amount(d.input)+d.output)
    const before=live()
    const {actor,current}=before
    const registry:readonly ProfileRoute[]=structuredClone(access.available())
    if(registry.length>256)deny()
    const routes=registry.filter(r=>eligible(r,current,d)&&
      registry.filter(other=>other.instanceId===r.instanceId&&other.model===r.model).length===1&&
      (actor.bot!==bot||r.account===actor.account)&&access.configure(actor.principal,bot,structuredClone(r))===true&&
      access.ring.lookup(r.credential,actor.principal).ok)
    if(!isDeepStrictEqual(before,live()))deny()
    return {...before,routes}
  }
  function digest(p:Profile,r:ProfileRoute,history:History,principal:string){
    // W11 also binds the complete endpoint, model, credential, context and prices.
    return hash('sha256',JSON.stringify([workspace,principal,bot,p.revision,p.persona,p.restricted,
      r.local,r.capabilities,history]))
  }
  function resolve(d:Demand){
    const snapshot=visible(d)
    const {current,actor,routes,binding}=snapshot
    const saved=choices.read(bot)
    const policy=db.prepare('SELECT * FROM provider_policies WHERE workspace=? AND bot=?').get(workspace,bot)
    const route=routes.find(r=>isDeepStrictEqual(saved?.selection,r))
    if(!route||!policy||!saved||saved.revision!==binding.revision||policy.revision!==saved.revision||
      (policy.history!=='none'&&policy.history!=='selected')||
      policy.digest!==digest(current,route,policy.history,actor.principal)||
      !isDeepStrictEqual(snapshot,visible(d)))deny()
    return {workspace,bot,session:snapshot.session,route,persona:current.persona,revision:saved.revision,history:policy.history}
  }
  return {
    review(requirements:Demand){
      options.clear()
      const demand=structuredClone(requirements)
      const snapshot=visible(demand)
      const {binding,current,routes}=snapshot
      let selected:ReturnType<typeof resolve>|undefined
      try{selected=resolve(demand)}catch{ /* Allow explicit replacement of an unavailable pin. */ }
      const items=routes.map(route=>{
        const id=randomUUID()
        options.set(id,{route,demand,profile:current,revision:binding.revision})
        const {provider,instanceId,model,account,endpoint,context,local,capabilities}=route
        return {id,provider,instanceId,model,account,endpoint,context,local,capabilities:[...capabilities],
          cost:costByCategory(route,demand.input,demand.output),selected:isDeepStrictEqual(selected?.route,route)}
      })
      if(!isDeepStrictEqual(snapshot,visible(demand))){options.clear();deny()}
      return {...binding,history:selected?.history,items}
    },
    choose(revision:number,id:string,history:History){
      const chosen=options.get(id)
      options.clear()
      if(!chosen||chosen.revision!==revision||!['none','selected'].includes(history))deny()
      db.exec('BEGIN IMMEDIATE')
      try{
        const {current,actor,routes}=visible(chosen.demand)
        if(!isDeepStrictEqual(current,chosen.profile)||!routes.some(r=>isDeepStrictEqual(r,chosen.route)))deny()
        const saved=choices.choose(bot,revision,chosen.route)
        db.prepare('INSERT OR REPLACE INTO provider_policies VALUES(?,?,?,?,?)').run(
          workspace,bot,saved.revision,history,digest(current,chosen.route,history,actor.principal))
        const pin=resolve(chosen.demand)
        if(!isDeepStrictEqual(pin.route,chosen.route))deny()
        db.exec('COMMIT')
        return {revision:saved.revision,configured:true}
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
    },
    disconnect(revision:number){options.clear();return choices.disconnect(bot,revision)},
    prepare(requirements:Demand){
      const demand=structuredClone(requirements)
      const pin=resolve(demand)
      let closed=false
      function check(){
        if(closed)deny()
        try{if(!isDeepStrictEqual(pin,resolve(demand)))deny()}
        catch{closed=true;deny()}
      }
      return {...structuredClone(pin),check,release<T>(result:T){
        check()
        closed=true
        return structuredClone(result)
      }}
    }
  }
}

// --- X01 V4 Independent AI Connections & Per-Agent Route Bindings ---
import type {V4OwnerExtension} from '../../apps/owner/v4.ts'
import {isStableV4Id, v4Fail, type V4Failure} from '../contracts/v4.ts'

export type V4Locality =
  | 'on-device'
  | 'loopback-default-11434'
  | 'loopback-isolated-11435'
  | 'lan-host'
  | 'remote-vendor'
  | 'aggregator-pinned'

export interface V4AccountGrantInput {
  accountGrantId: string
  provider: string
  accountLabel: string
  endpoint: string
  region: string
  locality: V4Locality
  credentialVaultRef: string
  ceilingMicros: number
}

export interface V4AccountGrant extends V4AccountGrantInput {
  generation: number
  status: 'active' | 'revoked'
}

export interface V4BindRouteInput {
  requestId: string
  idempotencyKey: string
  expectedRevision: number
  expiry: number
  agentId: string
  expectedAgentVersion: number
  routeSetVersion: number
  stage: string
  profileId: string
  accountGrantId: string
  modelId: string
  modelRevision: string
  ceiling: number
}

export interface V4ResolvedRoute {
  ok: true
  agentId: string
  stage: string
  accountGrantId: string
  grantGeneration: number
  provider: string
  endpoint: string
  region: string
  locality: V4Locality
  modelId: string
  modelRevision: string
  ceilingMicros: number
  ephemeralOverride: boolean
}

export function openV4RouteRegistry(owner: V4OwnerExtension) {
  owner.db.exec(`
    CREATE TABLE IF NOT EXISTS v4_account_grants (
      workspaceId TEXT NOT NULL,
      accountGrantId TEXT NOT NULL,
      provider TEXT NOT NULL,
      accountLabel TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      region TEXT NOT NULL,
      locality TEXT NOT NULL,
      credentialVaultRef TEXT NOT NULL,
      ceilingMicros INTEGER NOT NULL,
      generation INTEGER NOT NULL,
      status TEXT NOT NULL,
      PRIMARY KEY (workspaceId, accountGrantId)
    ) STRICT;
  `)

  function getGrant(accountGrantId: string): V4AccountGrant | null {
    const row = owner.db
      .prepare('SELECT * FROM v4_account_grants WHERE workspaceId=? AND accountGrantId=?')
      .get(owner.workspaceId, accountGrantId) as Record<string, unknown> | undefined
    if (!row) return null
    return {
      accountGrantId: String(row.accountGrantId),
      provider: String(row.provider),
      accountLabel: String(row.accountLabel),
      endpoint: String(row.endpoint),
      region: String(row.region),
      locality: String(row.locality) as V4Locality,
      credentialVaultRef: String(row.credentialVaultRef),
      ceilingMicros: Number(row.ceilingMicros),
      generation: Number(row.generation),
      status: String(row.status) as 'active' | 'revoked',
    }
  }

  function registerAccountGrant(input: V4AccountGrantInput): V4AccountGrant {
    if (!isStableV4Id(input.accountGrantId)) throw Error('accountGrantId must be a stable ASCII ID')
    if (!isKeyReference(input.credentialVaultRef)) {
      throw Error('credentialVaultRef must be an opaque OS vault key reference (oskey:...)')
    }
    if (!Number.isSafeInteger(input.ceilingMicros) || input.ceilingMicros < 0) {
      throw Error('ceilingMicros must be a non-negative integer')
    }
    const existing = getGrant(input.accountGrantId)
    const generation = existing ? existing.generation + 1 : 1
    owner.db.exec('BEGIN IMMEDIATE')
    try {
      owner.db
        .prepare(
          `INSERT INTO v4_account_grants(workspaceId, accountGrantId, provider, accountLabel, endpoint, region, locality, credentialVaultRef, ceilingMicros, generation, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
           ON CONFLICT(workspaceId, accountGrantId) DO UPDATE SET
             provider=excluded.provider, accountLabel=excluded.accountLabel, endpoint=excluded.endpoint,
             region=excluded.region, locality=excluded.locality, credentialVaultRef=excluded.credentialVaultRef,
             ceilingMicros=excluded.ceilingMicros, generation=excluded.generation, status='active'`,
        )
        .run(
          owner.workspaceId,
          input.accountGrantId,
          input.provider,
          input.accountLabel,
          input.endpoint,
          input.region,
          input.locality,
          input.credentialVaultRef,
          input.ceilingMicros,
          generation,
        )
      owner.db.exec('COMMIT')
    } catch (error) {
      if (owner.db.isTransaction) owner.db.exec('ROLLBACK')
      throw error
    }
    return {...input, generation, status: 'active'}
  }

  function rotateOrRevokeGrant(accountGrantId: string, reason: string): V4AccountGrant {
    const existing = getGrant(accountGrantId)
    if (!existing) throw Error('unknown accountGrantId')
    const nextGen = existing.generation + 1
    owner.db.exec('BEGIN IMMEDIATE')
    try {
      owner.db
        .prepare('UPDATE v4_account_grants SET generation=?, status=? WHERE workspaceId=? AND accountGrantId=?')
        .run(nextGen, 'revoked', owner.workspaceId, accountGrantId)
      owner.db.exec('COMMIT')
    } catch (error) {
      if (owner.db.isTransaction) owner.db.exec('ROLLBACK')
      throw error
    }
    owner.recordTombstone(`grant:${accountGrantId}`, nextGen, 'account_grant', reason)
    return {...existing, generation: nextGen, status: 'revoked'}
  }

  function bindRoute(input: V4BindRouteInput) {
    const state = owner.state()
    return owner.executeMutation(
      {
        requestId: input.requestId,
        workspaceId: owner.workspaceId,
        expectedEpoch: state.epoch,
        expectedRevision: input.expectedRevision,
        idempotencyKey: input.idempotencyKey,
        purpose: `bind ${input.agentId}:${input.stage}`,
        expiry: input.expiry,
        method: 'routes.bind',
        payload: {
          agentId: input.agentId,
          expectedAgentVersion: input.expectedAgentVersion,
          routeSetVersion: input.routeSetVersion,
          stage: input.stage,
          profileId: input.profileId,
          accountGrantId: input.accountGrantId,
          modelId: input.modelId,
          modelRevision: input.modelRevision,
          ceiling: input.ceiling,
        },
      },
      ({db, now}) => {
        const grant = getGrant(input.accountGrantId)
        if (!grant || grant.status !== 'active') {
          return v4Fail('DENIED', 'reauth', 'accountGrantId is missing or revoked')
        }
        if (input.ceiling > grant.ceilingMicros) {
          return v4Fail('DENIED', 'cost_exhausted', 'route ceiling exceeds account grant ceiling')
        }
        const bindingId = `bind-${randomUUID().slice(0, 12)}`
        db.prepare('UPDATE v4_route_bindings SET active=0 WHERE workspaceId=? AND agentId=? AND stage=? AND active=1')
          .run(owner.workspaceId, input.agentId, input.stage)
        db.prepare(
          `INSERT INTO v4_route_bindings(bindingId, workspaceId, agentId, agentVersion, routeSetVersion, stage, profileId, accountGrantId, grantGeneration, modelId, modelRevision, ceilingMicros, active, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        ).run(
          bindingId,
          owner.workspaceId,
          input.agentId,
          input.expectedAgentVersion,
          input.routeSetVersion,
          input.stage,
          input.profileId,
          grant.accountGrantId,
          grant.generation,
          input.modelId,
          input.modelRevision,
          input.ceiling,
          now,
        )
        return {
          ok: true,
          operationId: bindingId,
          status: 'bound',
          eventType: 'Completed',
          evidenceRefs: [bindingId],
          data: {
            bindingId,
            agentId: input.agentId,
            stage: input.stage,
            accountGrantId: grant.accountGrantId,
            grantGeneration: grant.generation,
            modelId: input.modelId,
          },
        }
      },
    )
  }

  function resolveForRun(options: {
    agentId: string
    stage: string
    expectedGrantGeneration?: number
    composerOverride?: {
      accountGrantId: string
      modelId: string
      modelRevision?: string
      historyTransferConsentDigest?: string
    }
  }): V4ResolvedRoute | V4Failure {
    const row = owner.db
      .prepare('SELECT * FROM v4_route_bindings WHERE workspaceId=? AND agentId=? AND stage=? AND active=1')
      .get(owner.workspaceId, options.agentId, options.stage) as Record<string, unknown> | undefined
    if (!row) {
      return v4Fail('UNAVAILABLE', 'model_missing', `no active route binding for ${options.agentId}:${options.stage}`)
    }
    const baseGrant = getGrant(String(row.accountGrantId))
    if (!baseGrant) {
      return v4Fail('DENIED', 'reauth', 'bound account grant not found')
    }

    if (options.composerOverride) {
      const targetGrant = getGrant(options.composerOverride.accountGrantId)
      if (!targetGrant || targetGrant.status !== 'active') {
        return v4Fail('DENIED', 'reauth', 'override account grant is unavailable or revoked')
      }
      const crossesBoundary =
        targetGrant.accountGrantId !== baseGrant.accountGrantId ||
        targetGrant.endpoint !== baseGrant.endpoint ||
        targetGrant.region !== baseGrant.region ||
        targetGrant.locality !== baseGrant.locality
      if (crossesBoundary && !options.composerOverride.historyTransferConsentDigest) {
        return v4Fail(
          'DENIED',
          'lost_authority',
          'crossing account, endpoint, region, or locality boundary requires explicit history-transfer consent',
        )
      }
      return {
        ok: true,
        agentId: options.agentId,
        stage: options.stage,
        accountGrantId: targetGrant.accountGrantId,
        grantGeneration: targetGrant.generation,
        provider: targetGrant.provider,
        endpoint: targetGrant.endpoint,
        region: targetGrant.region,
        locality: targetGrant.locality,
        modelId: options.composerOverride.modelId,
        modelRevision: options.composerOverride.modelRevision ?? String(row.modelRevision),
        ceilingMicros: Math.min(Number(row.ceilingMicros), targetGrant.ceilingMicros),
        ephemeralOverride: true,
      }
    }

    const boundGen = Number(row.grantGeneration)
    if (
      baseGrant.status !== 'active' ||
      baseGrant.generation !== boundGen ||
      (options.expectedGrantGeneration !== undefined && options.expectedGrantGeneration !== baseGrant.generation)
    ) {
      return v4Fail(
        'DENIED',
        'reauth',
        'account grant was rotated or revoked; pause-by-default requires reauthorization with zero silent fallback',
      )
    }

    return {
      ok: true,
      agentId: options.agentId,
      stage: options.stage,
      accountGrantId: baseGrant.accountGrantId,
      grantGeneration: baseGrant.generation,
      provider: baseGrant.provider,
      endpoint: baseGrant.endpoint,
      region: baseGrant.region,
      locality: baseGrant.locality,
      modelId: String(row.modelId),
      modelRevision: String(row.modelRevision),
      ceilingMicros: Number(row.ceilingMicros),
      ephemeralOverride: false,
    }
  }

  return {registerAccountGrant, rotateOrRevokeGrant, bindRoute, resolveForRun, getGrant}
}
