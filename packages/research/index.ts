// AUTH-1. Adapted Zain C07 and Gomri G01/G02 (Apache-2.0). See README.md.
// Owner-only, bounded local document units. No model, URL, file or publish port.
import {hash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'

type Target={claim:string,source:string,page:number,line:number}
export type ResearchPlan={question:string,year?:number,targets:Target[],edits?:{claim:string,text:string}[]}
type Document={revision:number,pages:readonly (string|null)[]}
type Access={workspace:string,profile:string,authorize:()=>boolean,generation:()=>number,
  source:(id:string)=>Document|null|undefined}
type Omission=Target&{reason:string}
const digest=(input:unknown)=>hash('sha256',JSON.stringify(input))
const valid=(s:string,n=128)=>typeof s==='string'&&s.length<=n&&!!s.trim()&&!/[\u0000-\u001f\ud800-\udfff\ufffe\uffff]/u.test(s)
function check(ok:unknown):asserts ok{if(!ok)throw Error('Research unavailable')}
export class BrokenCitation extends Error {}

// G01 narrowed to one-based document page and line units. Include the
// revision and page digest so an in-place change also breaks the old link.
function resolve(target:Target,doc:Document|null|undefined){
  if(!doc)throw new BrokenCitation('missing source')
  if(!Number.isSafeInteger(doc.revision)||doc.revision<1||!Array.isArray(doc.pages)||doc.pages.length>256)
    throw new BrokenCitation('malformed document')
  const page=doc.pages[target.page-1]
  if(page==null)throw new BrokenCitation('missing page')
  if(typeof page!=='string'||page.length>65536)throw new BrokenCitation('malformed page')
  const quote=page.split(/\r\n?|\n/)[target.line-1]
  if(quote===undefined)throw new BrokenCitation('missing line')
  if(!valid(quote,2048))throw new BrokenCitation('malformed span')
  const locator={kind:'document',page_no:target.page,page_sha256:hash('sha256',page),revision:doc.revision,
    source_id:target.source,unit_id:String(target.line)}
  const citation='cite-'+digest(locator).slice(0,16)
  // A partial numeric match would silently turn an OCR gap into a fact.
  const match=/^(?:(\d{4}-\d\d-\d\d) +)?(SAR|USD|EUR|GBP) +(-?)(\d{1,10})(?:\.(\d{1,2}))?$/.exec(quote.trim())
  const date=match?.[1]??null
  if(date&&(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))
    throw new BrokenCitation('invalid date')
  // JSON cannot distinguish negative zero. Preserve the original sign in
  // the quote and canonicalize the numeric field before handoff.
  const minor=match?Number(match[4])*100+Number((match[5]??'').padEnd(2,'0')):null
  return {...target,revision:doc.revision,locator,citation,quote,date,unit:match?.[2]??null,
    minor:minor!==null&&minor>0&&match?.[3]==='-'?-minor:minor}
}
type Span=ReturnType<typeof resolve>

// G02 scoped assembly. Each bounded job reads exactly one selected page
// line. Snapshot once per source, then recheck the cited pages before release.
export function openResearch({workspace,profile,authorize,generation,source}:Access){
  check(valid(workspace)&&valid(profile)&&typeof generation==='function')
  // A resolver can invalidate an earlier page even on the last recheck.
  // Bind the whole operation to one trusted owner snapshot, including
  // permission changes, erasure and restores of byte-identical backups.
  function release(version:number){
    check(authorize()===true&&generation()===version)
  }
  function build(plan:ResearchPlan){
    const version=generation()
    check(Number.isSafeInteger(version)&&version>=0)
    check(authorize()===true&&valid(plan.question,512)&&Array.isArray(plan.targets)&&
      plan.targets.length>0&&plan.targets.length<=64)
    const year=plan.year
    check(year===undefined||(Number.isSafeInteger(year)&&year>=1000&&year<=9999))
    const docs=new Map<string,Document|null|undefined>()
    const locations=new Map<string,string>()
    const spans:Span[]=[],omissions:Omission[]=[]
    const claims=new Set<string>()
    for(const {claim,source:id,page,line} of plan.targets){
      check(valid(claim)&&valid(id)&&Number.isSafeInteger(page)&&page>=1&&page<=256&&
        Number.isSafeInteger(line)&&line>=1&&line<=65536)
      const key=JSON.stringify([id,page,line])
      if(locations.has(key)){check(locations.get(key)===claim);continue}
      locations.set(key,claim)
      claims.add(claim)
      if(!docs.has(id)){
        check(docs.size<16&&authorize()===true)
        const original=source(id)
        if(original&&Array.isArray(original.pages)&&original.pages.length<=256)
          docs.set(id,{revision:original.revision,pages:original.pages.slice()})
        else docs.set(id,original)
      }
      const target={claim,source:id,page,line}
      try{
        const span=resolve(target,docs.get(id))
        if(year!==undefined&&!span.date?.startsWith(year+'-'))
          throw new BrokenCitation(span.date?'outside requested year':'missing verified date')
        spans.push(span)
      }
      catch(error){
        if(!(error instanceof BrokenCitation))throw error
        omissions.push({...target,reason:error.message})
      }
    }
    check(plan.edits===undefined||(Array.isArray(plan.edits)&&plan.edits.length<=64))
    const notes=new Map<string,string>()
    for(const {claim,text} of plan.edits??[]){
      check(claims.has(claim)&&valid(text,1024)&&!notes.has(claim))
      notes.set(claim,text)
    }
    const totals=new Map<string,number>(),contradictions:string[]=[]
    for(const claim of claims){
      const group=spans.filter(s=>s.claim===claim)
      const values=new Set(group.map(s=>JSON.stringify([s.unit,s.minor,s.minor===null?s.quote:null])))
      if(values.size>1){contradictions.push(claim);continue}
      const first=group[0]
      if(first?.unit&&first.minor!==null&&!omissions.some(o=>o.claim===claim))
        totals.set(first.unit,(totals.get(first.unit)??0)+first.minor)
    }
    const exchange=new Set(spans.flatMap(s=>s.unit?[s.unit]:[])).size>1?'unresolved':'single-unit'
    const verification=exchange==='unresolved'||omissions.length||contradictions.length||
      spans.some(s=>s.minor===null)?'needs_review':'verified'
    const body={workspace,profile,generation:version,role:'Researcher',question:plan.question,year:year??null,spans,omissions,contradictions,
      edits:[...notes].map(([claim,text])=>({claim,text})),exchange,verification,
      subtotals:[...totals].map(([unit,minor])=>({unit,minor}))}
    // A later lookup can observe an erasure or correction affecting an
    // earlier document. Never release a stale quote or a derived subtotal.
    for(const id of new Set(spans.map(s=>s.source))){
      check(authorize()===true)
      const live=source(id),snapshot=docs.get(id)
      check(live&&snapshot&&live.revision===snapshot.revision&&Array.isArray(live.pages)&&
        live.pages.length<=256&&spans.every(s=>s.source!==id||live.pages[s.page-1]===snapshot.pages[s.page-1]))
    }
    const bundle={...body,digest:digest(body)}
    release(version)
    return bundle
  }
  // C42 envelope check adapted to a local, independently reconstructed
  // payload. No caller-supplied digest alone grants trust.
  function reopen(plan:ResearchPlan,prior:unknown){
    const current=build(plan)
    check(isDeepStrictEqual(current,prior))
    release(current.generation)
    return current
  }
  return {build,reopen,export(plan:ResearchPlan){
    const bundle=build(plan)
    const result=render(bundle)
    release(bundle.generation)
    return {bundle,...result}
  }}
}
type Bundle=ReturnType<ReturnType<typeof openResearch>['build']>
function escape(value:string|number){
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
function render(b:Bundle){
  const rows:string[]=[],sections:string[]=[],refs:string[]=[]
  const row=(...cells:(string|number)[])=>rows.push('<Row>'+cells.map(v=>
    '<Cell><Data ss:Type="'+(typeof v==='number'?'Number':'String')+'">'+escape(v)+'</Data></Cell>').join('')+'</Row>')
  row('Claim','Currency','Minor units','Status','Source','Citation','Original span','User edit')
  const edit=(claim:string)=>b.edits.find(e=>e.claim===claim)?.text??''
  function slide(claim:string,body:string){
    const note=edit(claim)
    sections.push('<section><h2>'+escape(claim)+'</h2>'+body+
      (note?'<p>User edit · '+escape(note)+'</p>':'')+'</section>')
  }
  for(const span of b.spans){
    const {claim,quote,citation,minor,unit}=span
    const position=span.source+' · revision '+span.revision+' · page '+span.page+' · line '+span.line
    const status=b.contradictions.includes(claim)?'Conflict':minor===null?'Unknown amount':'Cited'
    row(claim,unit??'Unknown',minor??'Unknown',status,position,citation,quote,edit(claim))
    slide(claim,'<p>'+status+'</p><blockquote>'+escape(quote)+'</blockquote><a href="#'+citation+'">'+escape(position)+'</a>')
    refs.push('<li id="'+citation+'">'+escape(position)+' · '+escape(quote)+'</li>')
  }
  for(const o of b.omissions){
    const reason='Unknown · '+o.reason
    row(o.claim,'Unknown','Unknown',reason,'','','',edit(o.claim))
    slide(o.claim,'<p>'+reason+'</p>')
  }
  for(const {unit,minor} of b.subtotals){
    row('Verified subtotal',unit,minor,'Confirmed claims only')
    const exact=(minor<0?'-':'')+Math.floor(Math.abs(minor)/100)+'.'+String(Math.abs(minor)%100).padStart(2,'0')
    sections.push('<section><h2>Verified subtotal</h2><p>'+unit+' '+exact+' · confirmed claims only</p></section>')
  }
  const verdict=(b.verification==='verified'?'Verified':'Needs review')+
    (b.exchange==='unresolved'?' · Exchange rate unresolved':'')
  row('Question',b.question,verdict,b.digest)
  const ns='urn:schemas-microsoft-com:office:spreadsheet'
  const workbook='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>'+
    '<Workbook xmlns="'+ns+'" xmlns:ss="'+ns+'"><Worksheet ss:Name="Evidence"><Table>'+
    rows.join('')+'</Table></Worksheet></Workbook>'
  const slides='<!doctype html><html lang="en" dir="auto"><meta charset="utf-8"><title>'+escape(b.question)+
    '</title><style>body{font:1.25rem/1.55 system-ui;color:#123235;margin:auto;max-width:50em;padding:1em;overflow-wrap:anywhere}section{border-top:2px solid #137463;padding:2em 0;break-before:page}a{color:#005d63}blockquote{margin-inline:0;font-size:1.6em}</style>'+
    '<main><h1>'+escape(b.question)+'</h1><p>'+verdict+'</p>'+sections.join('')+
    (refs.length?'<h2>Source spans</h2><ol>'+refs.join('')+'</ol>':'')+'<footer>'+b.digest+'</footer></main></html>'
  return {workbook,slides}
}

// Zain C07. Offline candidate loop inspired by karpathy/autoresearch program.md.
// Callers own process isolation, independent measurement and real timeouts.
type Measurement={metric:string,score:number,evidence:string,gatesPassed:boolean}
export async function experiment({baseline,candidates,evaluate,limit,metric,direction}:{
  baseline:string,candidates:string[],evaluate:(id:string)=>Promise<Measurement>,limit:number,
  metric:string,direction:'min'|'max'
}){
  check(Number.isSafeInteger(limit)&&limit>=1&&limit<=10&&['min','max'].includes(direction)&&
    valid(metric)&&valid(baseline)&&Array.isArray(candidates))
  const plan=candidates.slice(0,limit)
  const trials=[]
  const measure=async(id:string)=>{
    check(valid(id))
    const value=await evaluate(id)
    check(value.metric===metric&&Number.isFinite(value.score)&&/^[a-f0-9]{64}$/.test(value.evidence))
    if(id===baseline)check(value.gatesPassed===true)
    return {id,metric,score:value.score,evidence:value.evidence,rejected:value.gatesPassed!==true}
  }
  let winner=await measure(baseline)
  trials.push({...winner,decision:'baseline'})
  const seen=new Set([baseline])
  for(const id of plan){
    if(seen.has(id))continue
    seen.add(id)
    try{
      const result=await measure(id)
      if(result.rejected){trials.push({...result,decision:'rejected'});continue}
      const better=direction==='min'?result.score<winner.score:result.score>winner.score
      trials.push({...result,decision:better?'keep':'discard'})
      if(better)winner=result
    }catch{trials.push({id,decision:'invalid'})}
  }
  return {winner,trials,promotion:'human-review-required'}
}

// --- X08 V4 Traceable Research & Creative Canvas Workspace ---
// COPY-FIRST: Extends Gomri G01/G02/G03 provenance & Paperway F23 page/span locators.
import {randomUUID} from 'node:crypto'

export interface CapturedEvidence {
  captureId: string
  sourceId: string
  urlOrPath: string
  title: string
  fetchedAt: number
  pageNumber: number
  charSpan: [number, number]
  excerpt: string
  contentDigest: string
  sourceLineageId: string
  audienceScope: 'shared' | 'private'
  stale: boolean
}

export function createTraceableResearchWorkspace(options: {workspaceId: string}) {
  const captures = new Map<string, CapturedEvidence>()
  const reports = new Map<
    string,
    {reportId: string; title: string; claims: Array<{claimId: string; text: string; captureIds: string[]; status: 'valid' | 'stale_evidence'}>}
  >()

  function normalizeLineage(text: string): string {
    return hash('sha256', text.trim().replace(/\s+/g, ' ').toLowerCase()).slice(0, 24)
  }

  function captureEvidence(input: {
    sourceId: string
    urlOrPath: string
    title: string
    fetchedAt: number
    pageNumber: number
    charSpan: [number, number]
    excerpt: string
    audienceScope: 'shared' | 'private'
  }): CapturedEvidence {
    const captureId = `cap-${randomUUID().slice(0, 12)}`
    const contentDigest = hash('sha256', input.excerpt)
    const sourceLineageId = `lin-${normalizeLineage(input.excerpt)}`
    const rec: CapturedEvidence = {
      captureId,
      sourceId: input.sourceId,
      urlOrPath: input.urlOrPath,
      title: input.title,
      fetchedAt: input.fetchedAt,
      pageNumber: input.pageNumber,
      charSpan: [input.charSpan[0], input.charSpan[1]],
      excerpt: input.excerpt,
      contentDigest,
      sourceLineageId,
      audienceScope: input.audienceScope,
      stale: false,
    }
    captures.set(captureId, rec)
    return structuredClone(rec)
  }

  function countIndependentLineages(captureIds: readonly string[]): number {
    const lineages = new Set<string>()
    for (const id of captureIds) {
      const cap = captures.get(id)
      if (cap) lineages.add(cap.sourceLineageId)
    }
    return lineages.size
  }

  function runBoundedResearch(input: {maxIterations: number; steps: ReadonlyArray<{improved: boolean; note: string}>}) {
    const limit = Math.min(Math.max(1, input.maxIterations), 3)
    const negativeAttempts: string[] = []
    let executedIterations = 0
    let consecutiveNoImprovement = 0
    let stoppedEarly = false

    for (const step of input.steps) {
      if (executedIterations >= limit) {
        stoppedEarly = true
        break
      }
      executedIterations++
      if (step.improved) {
        consecutiveNoImprovement = 0
      } else {
        consecutiveNoImprovement++
        negativeAttempts.push(step.note)
        if (consecutiveNoImprovement >= 2) {
          stoppedEarly = true
          break
        }
      }
    }
    return {executedIterations, stoppedEarly, negativeAttempts}
  }

  function createCanvasReport(input: {title: string; claims: ReadonlyArray<{claimId: string; text: string; captureIds: string[]}>}) {
    for (const claim of input.claims) {
      if (!claim.captureIds.length || claim.captureIds.some((id) => !captures.has(id))) {
        throw Error(`Unsupported quote in claim ${claim.claimId}: missing verified evidence capture`)
      }
    }
    const reportId = `rep-${randomUUID().slice(0, 12)}`
    const record = {
      reportId,
      title: input.title,
      claims: input.claims.map((c) => ({claimId: c.claimId, text: c.text, captureIds: [...c.captureIds], status: 'valid' as const})),
    }
    reports.set(reportId, record)
    return structuredClone(record)
  }

  function updateSourceAndInvalidate(sourceId: string, newContent: string) {
    const newDigest = hash('sha256', newContent)
    const affectedCaptureIds = new Set<string>()
    for (const cap of captures.values()) {
      if (cap.sourceId === sourceId && cap.contentDigest !== newDigest) {
        cap.stale = true
        affectedCaptureIds.add(cap.captureId)
      }
    }
    const invalidatedClaimIds: string[] = []
    const unaffectedClaimIds: string[] = []
    for (const rep of reports.values()) {
      for (const claim of rep.claims) {
        if (claim.captureIds.some((id) => affectedCaptureIds.has(id))) {
          claim.status = 'stale_evidence'
          invalidatedClaimIds.push(claim.claimId)
        } else {
          unaffectedClaimIds.push(claim.claimId)
        }
      }
    }
    return {sourceId, invalidatedClaimIds, unaffectedClaimIds}
  }

  function exportDetached(reportId: string, opts: {targetAudience: 'shared' | 'private'}) {
    const rep = reports.get(reportId)
    if (!rep) throw Error('unknown reportId')
    const exportedClaims: Array<{claimId: string; text: string; status: string; locators: Array<{sourceId: string; pageNumber: number; charSpan: [number, number]}>}> = []
    let omittedCount = 0
    for (const claim of rep.claims) {
      const caps = claim.captureIds.map((id) => captures.get(id)!).filter(Boolean)
      if (opts.targetAudience === 'shared' && caps.some((c) => c.audienceScope === 'private')) {
        omittedCount++
        continue
      }
      exportedClaims.push({
        claimId: claim.claimId,
        text: claim.text,
        status: claim.status,
        locators: caps.map((c) => ({sourceId: c.sourceId, pageNumber: c.pageNumber, charSpan: c.charSpan})),
      })
    }
    return {
      workspaceId: options.workspaceId,
      reportId: rep.reportId,
      title: rep.title,
      claims: exportedClaims,
      omittedCount,
      autoPublished: false as const,
    }
  }

  return {
    captureEvidence,
    countIndependentLineages,
    runBoundedResearch,
    createCanvasReport,
    updateSourceAndInvalidate,
    exportDetached,
  }
}
