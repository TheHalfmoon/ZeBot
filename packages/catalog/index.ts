import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { sep, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
export { SignedCensus, statement } from './census.ts'

const pins = {
  'master-plan-v1/inventory':'7727ae91ad438044e4d21030e7f1d2fce9756ad03dd14a418df2f47e2e757729',
  'master-plan-v1/translation':'fe628509b559a8fbf5c315244f6e998aeb23689319a12c52cef0854bb7a79c95',
  'master-plan-v1/n8n-scopes':'002fa21e8ba12348ee454e3c0d7daf1487a8fcfe169d2a9d812c0401c17b09e4',
  'master-plan-v1/piece-names':'c073cf7b55d87863ca8befcf045a3c123c850bd5a476686be06644fd0d2fc3bf',
  'master-plan-v1/hosted':'a1413ceb2b2e8c05aad00b6ce6f9b4afa5f7f7e338be9fd743591b845e36726e',
  'planning-records/native-profiles':'aa418d9060a21cdf18611150871205f9e24544f82c847fd1c093ab7b948f1014',
  'master-plan-v2/CONNECTOR-MATRIX':'357dd97c207c1d50dd97b1b670fa1c0d99eec945b2d6a938fcd81567c8fdf278'
}
type RecordRow = Record<string,string>
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error('Catalog quarantine: '+message)
}

// Modified from Nod loadAppCatalog (C60). Only the fixed local manifest set is admissible.
function manifest(name: keyof typeof pins): RecordRow[] {
  const root = realpathSync(fileURLToPath(new URL('../../docs/zebot/',import.meta.url)))
  const target = realpathSync(resolve(root,name+'.csv'))
  check(target.startsWith(root+sep),'manifest path')
  const data = readFileSync(target,'utf8').replaceAll('\r\n','\n')
  check(createHash('sha256').update(data).digest('hex')===pins[name],name+' revision')
  const [header,...lines] = data.trimEnd().split('\n')
  const keys = header!.split(',')
  return lines.map(line=>{
    const fields = [...(line+',').matchAll(/(?:"(?:[^"]|"")*"|[^",]*),/g)]
    check(fields.length===keys.length && fields.map(f=>f[0]).join('')===line+',',name+' columns')
    return Object.fromEntries(fields.map(([field],i)=>[keys[i]!, field.slice(0,-1).replace(/^"|"$/g,'').replaceAll('""','"')]))
  })
}

interface Family {
  historical: number
  kinds: Record<string,number>
  eligible: null
  fullSourceVersions: null
  verified: number
  reason: string
}
type Lead = {
  id:string, source:string, kind:string, app:string, operation:string,
  inventory:RecordRow, matrix:RecordRow, translations:RecordRow[], scopes:string[],
  names:RecordRow[], reason:string, operationVersion:null, manifestDigest:string
}

export function materializeInventory() {
  const rows=new Map<string,Lead>()
  const families:Record<string,Family>={}
  const matrix=new Map(manifest('master-plan-v2/CONNECTOR-MATRIX').map(r=>[r.id,r]))
  const scopes=Object.groupBy(manifest('master-plan-v1/n8n-scopes'),r=>r.tool!)
  for(const inventory of manifest('master-plan-v1/inventory')){
    const id=inventory.id!, source=inventory.source!, kind=inventory.kind!, operation=inventory.operation!
    const entry=matrix.get(id)
    check(entry && entry.source===source && entry.kind===kind && !rows.has(id),id)
    const required=kind==='instance-MCP' ? (scopes[operation]??[]).map(e=>e.scope!).sort() : []
    if(kind==='instance-MCP'){
      check(required.join('|')===inventory.credential!.split('|').sort().join('|'),id+' scopes')
      delete scopes[operation]
    }
    const reason='no authorized versioned export'
    const family=families[source]??={historical:0,kinds:{},eligible:null,fullSourceVersions:null,verified:0,reason}
    family.historical++
    family.kinds[kind]=(family.kinds[kind]??0)+1
    rows.set(id,{id,source,kind,operation,app:inventory.app!,inventory,matrix:entry,translations:[],
      scopes:required,names:[],reason,operationVersion:null,manifestDigest:pins['master-plan-v1/inventory']})
  }
  check(rows.size===matrix.size && !Object.keys(scopes).length,'unmatched matrix or scope')
  for(const edge of manifest('master-plan-v1/translation')){
    const row=rows.get(edge.inventory!)
    check(row && edge.proof==='unverified','translation')
    row.translations.push(edge)
  }
  for(const edge of manifest('master-plan-v1/piece-names')){
    const row=rows.get(edge.inventory!)
    check(row && row.app===edge.app && row.source==='R001', 'piece')
    row.names.push(edge)
  }
  for(const row of rows.values()){
    check(row.translations.map(e=>e.target).join('|')===row.matrix.candidate,'translations '+row.id)
    if(['actions-lead','triggers-lead'].includes(row.kind)&&!row.names.length) row.reason='missing static name'
  }
  // C61 catalogItem slug validation, retained separately from historical eligibility.
  const hosted=manifest('master-plan-v1/hosted').map(r=>({
    ...r, slugCompatible:/^[a-z][a-z0-9_]{0,79}$/.test(r.toolkit!.toLowerCase())
  }))
  return {rows,families,hosted,nativeProfiles:manifest('planning-records/native-profiles')}
}

const levels=['mapped','implemented','fixture','sandbox','live'] as const
type Evidence = {id:string,service:string,operation:string,version:string,binding:string,levels:(typeof levels[number])[]}
// Input is an already graded export. A level is never inferred from another level.
export function summarize(records:Evidence[]) {
  const ids=new Set<string>(), services=new Set<string>(), operations=new Set<string>(), variants=new Set<string>()
  const proofs = new Map(levels.map(level=>[level,new Set<string>()]))
  const bindings = new Map(levels.map(level=>[level,new Set<string>()]))
  for(const row of records){
    check(!ids.has(row.id) && [row.id,row.service,row.operation,row.version,row.binding].every(v=>typeof v==='string'&&v.trim()),'identity')
    ids.add(row.id)
    const operation=JSON.stringify([row.service,row.operation,row.version])
    services.add(row.service)
    operations.add(operation)
    const variant=JSON.stringify([operation,row.binding])
    variants.add(variant)
    for(const level of row.levels){
      check(proofs.has(level),'evidence level')
      proofs.get(level)!.add(operation)
      bindings.get(level)!.add(variant)
    }
  }
  return {rows:ids.size,services:services.size,operations:operations.size,variants:variants.size,
    variantProofs:Object.fromEntries(levels.map(level=>[level,bindings.get(level)!.size])),
    ...Object.fromEntries(levels.map(level=>[level,proofs.get(level)!.size]))}
}

// --- X18 V4 Connector Operations Registry & Portable Pack Validator ---
// COPY-FIRST: Adapts Ecra F21 bounded schema discipline and Nod N02 catalog normalization.

export type V4EvidenceStage =
  | 'discovery'
  | 'documented'
  | 'schema-observed'
  | 'fixture-tested'
  | 'sandbox-qualified'
  | 'platform-qualified'

const EVIDENCE_RANK: Record<V4EvidenceStage, number> = {
  discovery: 0,
  documented: 1,
  'schema-observed': 2,
  'fixture-tested': 3,
  'sandbox-qualified': 4,
  'platform-qualified': 5,
}

export interface V4ConnectorOperationRecord {
  serviceNamespace: string
  operationType: string
  vendorId: string
  schemaVersion: string
  platform: string
  evidenceStage: V4EvidenceStage
  accountId?: string
}

export interface PortableConnectorPack {
  packId: string
  schemaVersion: string
  sha256: string
  declaredScopes: string[]
  autoEnablePermissions: boolean
}

export function createConnectorOperationsRegistry() {
  const entries = new Map<string, V4ConnectorOperationRecord>()

  function keyOf(r: Pick<V4ConnectorOperationRecord, 'serviceNamespace' | 'operationType' | 'vendorId' | 'schemaVersion'>): string {
    return `${r.serviceNamespace}::${r.operationType}::${r.vendorId}::${r.schemaVersion}`
  }

  function register(record: V4ConnectorOperationRecord): void {
    check(
      [record.serviceNamespace, record.operationType, record.vendorId, record.schemaVersion, record.platform].every(
        (v) => typeof v === 'string' && v.trim().length > 0,
      ),
      'connector operation identity required',
    )
    check(record.evidenceStage in EVIDENCE_RANK, 'invalid evidenceStage')
    entries.set(keyOf(record), {...record})
  }

  function remove(serviceNamespace: string, operationType: string, vendorId: string, schemaVersion: string): boolean {
    return entries.delete(keyOf({serviceNamespace, operationType, vendorId, schemaVersion}))
  }

  function isOperationDispatchable(
    serviceNamespace: string,
    operationType: string,
    vendorId: string,
    schemaVersion: string,
  ): boolean {
    const rec = entries.get(keyOf({serviceNamespace, operationType, vendorId, schemaVersion}))
    if (!rec) return false
    // Discovery/documented/schema-observed/fixture-only entries remain non-qualified for live dispatch.
    return EVIDENCE_RANK[rec.evidenceStage] >= EVIDENCE_RANK['sandbox-qualified']
  }

  function platformCoverage(platform: string) {
    const matching = [...entries.values()].filter((e) => e.platform === platform)
    const qualifiedNumerator = matching.filter(
      (e) => EVIDENCE_RANK[e.evidenceStage] >= EVIDENCE_RANK['sandbox-qualified'],
    ).length
    const byStage: Record<V4EvidenceStage, number> = {
      discovery: 0,
      documented: 0,
      'schema-observed': 0,
      'fixture-tested': 0,
      'sandbox-qualified': 0,
      'platform-qualified': 0,
    }
    for (const item of matching) byStage[item.evidenceStage]++
    return {
      platform,
      discoveredTotal: matching.length,
      qualifiedNumerator,
      denominator: matching.length,
      byStage,
    }
  }

  function assertQualifiedClaim(platform: string, claimedQualifiedCount: number): void {
    const cov = platformCoverage(platform)
    if (claimedQualifiedCount > cov.qualifiedNumerator) {
      throw Error(
        `Discovery total cannot be claimed as qualified support: claimed ${claimedQualifiedCount} > qualified ${cov.qualifiedNumerator}/${cov.denominator}`,
      )
    }
  }

  return {register, remove, isOperationDispatchable, platformCoverage, assertQualifiedClaim}
}

export function validatePortableConnectorPack(pack: PortableConnectorPack): {ok: boolean; reason?: string} {
  if (!pack || typeof pack !== 'object') return {ok: false, reason: 'invalid_pack'}
  if (!/^[a-z0-9][a-z0-9._-]{1,63}$/i.test(pack.packId)) return {ok: false, reason: 'invalid_pack_id'}
  if (!/^\d+\.\d+\.\d+$/.test(pack.schemaVersion)) return {ok: false, reason: 'invalid_schema_version'}
  if (!/^[0-9a-f]{64}$/i.test(pack.sha256)) return {ok: false, reason: 'invalid_digest'}
  if (!Array.isArray(pack.declaredScopes) || pack.declaredScopes.length === 0) {
    return {ok: false, reason: 'missing_declared_scopes'}
  }
  if (pack.autoEnablePermissions !== false) {
    return {ok: false, reason: 'auto_enable_permissions_forbidden'}
  }
  return {ok: true}
}
