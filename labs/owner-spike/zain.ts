// Narrow adaptations of Zain C12, C14, C15 and C16. See tools/intake/rights.json
// and notices/T3-Code-LICENSE.txt. Only the pinned synthetic profile is valid.
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync,readdirSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import * as DateTime from 'effect/DateTime'
import * as Effect from 'effect/Effect'
import * as Schema from 'effect/Schema'
import type {SqlClient} from 'effect/sql/SqlClient'
import {ModelRouteBudgetTracker,sessionBudgetKey} from './budget.ts'
import {nextScheduledRunAt} from './schedule.ts'
import fixture from '../../fixtures/report-01.json' with {type:'json'}
import clock from '../../fixtures/W02.json' with {type:'json'}

const event=fixture.event
const id=event.id
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
const binding=hash(JSON.stringify({event,selected:fixture.selected,rows:fixture.rows}))
const issued=Date.parse(clock.now)
const due=nextScheduledRunAt({type:'once',runAt:clock.now},DateTime.makeUnsafe(issued-1))
assert.ok(due)
const dueAt=DateTime.formatIso(due)
type ProviderInstanceConfig={enabled?:boolean,config:unknown}
function providerInstanceConfigEnabledFlag(config:unknown){
  return config && typeof config==='object' && 'enabled' in config &&
    typeof config.enabled==='boolean'?config.enabled:undefined
}
export const resolveEntryEnabled = (entry: ProviderInstanceConfig, typedConfig: unknown): boolean => {
  const rawConfigEnabled = providerInstanceConfigEnabledFlag(entry.config);
  if (entry.enabled === false || rawConfigEnabled === false) {
    return false;
  }
  return entry.enabled ?? providerInstanceConfigEnabledFlag(typedConfig) ?? true;
};
export function canSpend(reserved:number){
  if(!Number.isSafeInteger(reserved)||reserved<0)return false
  const tracker=new ModelRouteBudgetTracker()
  tracker.recordTokens(sessionBudgetKey('report','local'),reserved,issued)
  return tracker.check({id:'report',maxTokensPerSession:1},'local',issued).ok
}
const CommandReceiptV2Status=Schema.Literals(['accepted','rejected'])
const CommandReceiptV2=Schema.Struct({
  commandId:Schema.String,threadId:Schema.String,commandType:Schema.String,
  acceptedAt:Schema.DateTimeUtc,resultSequence:Schema.Number,status:CommandReceiptV2Status,
  error:Schema.NullOr(Schema.String)
})
export function proposal(language:'en'|'ar'){
  return {...event,command:fixture.commands[language],file:'selected.json',binding}
}
type View=ReturnType<typeof proposal>
type Phase=(point:string)=>void
type Row={status:string,revoked:number,reason:string|null,spent:number,lease_owner:string|null,
  deadline:string,epoch:number,binding:string}
type Report={effect:string,currency:string,total:number,net:number[]}
type Payload={dispatch_id:string,logical_operation_id:string,grant_id:string,outcome:string,principal:string}
type Evidence={project_id:string,subject_id:string,kind:string,payload:Payload}
function calculate(rows:typeof fixture.rows):Report{
  const net=rows.map(([,gross,discount])=>Number(gross)-Number(discount))
  assert.ok(net.every(Number.isSafeInteger))
  return {effect:id,currency:fixture.currency,net,total:net.reduce((a,b)=>a+b,0)}
}

// A separate, deliberately non-idempotent fixture peer. Each submission creates
// a NEW visible file and records its own attempt even if the caller loses its reply.
function peer(root:string){
  const db=new DatabaseSync(join(root,'peer.sqlite'),{allowExtension:false})
  db.exec('CREATE TABLE IF NOT EXISTS journal(dispatch TEXT PRIMARY KEY, body TEXT NOT NULL, evidence TEXT NOT NULL)')
  const target=join(root,'target')
  const dispatch=String(event.epoch)+'/'+id
  return {
    submit(report:Report){
      const file=randomUUID()+'.json'
      const body=JSON.stringify(report)
      const evidence:Evidence={project_id:event.workspace,subject_id:dispatch,kind:'effect.report',
        payload:{dispatch_id:dispatch,logical_operation_id:id,grant_id:binding,
          principal:event.principal,outcome:'APPLIED'}}
      db.prepare('INSERT INTO journal VALUES (?,?,?)').run(file,body,JSON.stringify(evidence))
      writeFileSync(join(target,file),body,{flag:'wx',flush:true,mode:0o600})
    },
    lookup(){
      const files=readdirSync(target)
      if(!files.length)return
      assert.equal(files.length,1,'ambiguous dispatch')
      const file=files[0]!
      const found=db.prepare('SELECT body,evidence FROM journal WHERE dispatch=?').get(file)
      if(!lstatSync(join(target,file)).isFile())return
      const body=readFileSync(join(target,file),'utf8')
      if(!found||found.body!==body)return
      return {...JSON.parse(String(found.evidence)) as Evidence,content:JSON.parse(body) as Report}
    },
    close(){db.close()}
  }
}

// C16 reconciliation requires both the dispatch link and an applied report.
// Treat absent evidence as unresolved. Never synthesize success from a timeout.
export function applied(line:Evidence){
  if(line.kind!=='effect.report'&&line.kind!=='effect.reconcile')return false
  const payload=line.payload
  if(payload.outcome!=='APPLIED')return false
  const dispatchId=payload.dispatch_id??line.subject_id
  return line.project_id===event.workspace && dispatchId===event.epoch+'/'+id &&
    line.subject_id===dispatchId && payload.principal===event.principal &&
    payload.grant_id===binding && payload.logical_operation_id===id
}

export function owner(sql:SqlClient,root:string,phase:Phase){
  const input=join(root,'selected.json')
  const sink=peer(root)
  const read=()=>{
    try{
      if(!lstatSync(input).isFile())return null
      const value:unknown=JSON.parse(readFileSync(input,'utf8'))
      return Array.isArray(value)?value as typeof fixture.rows:null
    }catch{return null}
  }
  const valid=(rows:typeof fixture.rows)=>hash(JSON.stringify({event,selected:fixture.selected,rows}))===binding
  const initialize=Effect.gen(function*(){
    yield* sql`PRAGMA journal_mode=WAL`
    yield* sql`PRAGMA synchronous=FULL`
    yield* sql.withTransaction(Effect.gen(function*(){
      const [meta]=yield* sql<{user_version:number}>`PRAGMA user_version`
      if(!meta||meta.user_version>2)throw Error('unsupported store')
      yield* sql`CREATE TABLE IF NOT EXISTS receipts(
        command_id TEXT PRIMARY KEY, workspace TEXT, principal TEXT, binding TEXT, receipt TEXT)`
      yield* sql`CREATE TABLE IF NOT EXISTS scheduled_tasks(
        task_id TEXT PRIMARY KEY, enabled INTEGER, next_run_at TEXT, last_run_status TEXT)`
      yield* sql`CREATE TABLE IF NOT EXISTS orchestration_v2_effect_outbox(
        effect_id TEXT PRIMARY KEY, status TEXT, lease_owner TEXT, spent INTEGER CHECK(spent IN (0,1)),
        epoch INTEGER, deadline TEXT, revoked INTEGER, binding TEXT, reason TEXT)`
      yield* sql`CREATE TABLE IF NOT EXISTS reports(effect_id TEXT PRIMARY KEY, payload TEXT)`
      if(meta.user_version<1)yield* sql`PRAGMA user_version=1`
      if(meta.user_version===1){
        yield* sql`ALTER TABLE reports ADD COLUMN observed_at TEXT`
        yield* sql`PRAGMA user_version=2`
      }
    }))
  })
  function decide(view:View){
    return sql.withTransaction(Effect.gen(function*(){
      if(view.file!=='selected.json'||view.binding!==binding||
         !Object.values(fixture.commands).includes(view.command)||
         Object.entries(event).some(([k,v])=>view[k as keyof View]!==v))return 'conflict'
      const previous=yield* sql`SELECT binding FROM receipts WHERE command_id=${id}`
      if(previous.length)return previous[0]!.binding===view.binding?'duplicate':'conflict'
      if(!resolveEntryEnabled({config:{enabled:true}},{}))return 'conflict'
      const receipt=Schema.decodeUnknownSync(CommandReceiptV2)({
        commandId:id,threadId:event.workspace,commandType:'report',acceptedAt:DateTime.makeUnsafe(issued),
        resultSequence:1,status:'accepted',error:null
      })
      const inserted=yield* sql`INSERT INTO receipts VALUES(
        ${id},${event.workspace},${event.principal},${binding},${JSON.stringify(receipt)})
        ON CONFLICT(command_id) DO NOTHING RETURNING command_id`
      if(!inserted.length)return 'duplicate'
      yield* sql`INSERT INTO scheduled_tasks VALUES(${id},1,${dueAt},'waiting')`
      yield* sql`INSERT INTO orchestration_v2_effect_outbox VALUES(
        ${id},'pending',NULL,0,${event.epoch},${clock.deadline},0,${binding},NULL)`
      phase('before-decision')
      return 'accepted'
    }))
  }
  const state=()=>sql<Row>`SELECT * FROM orchestration_v2_effect_outbox WHERE effect_id=${id}`
  const invalidate=(reason:string)=>sql`UPDATE orchestration_v2_effect_outbox
    SET revoked=1,reason=${reason},epoch=epoch+1 WHERE effect_id=${id} AND status='pending'`
  const consume=(now:string)=>sql.withTransaction(Effect.gen(function*(){
    const [row]=yield* state()
    if(!row||row.status!=='pending')return false
    const tasks=yield* sql`SELECT * FROM scheduled_tasks WHERE enabled=1 AND next_run_at IS NOT NULL
      AND next_run_at<=${now} AND last_run_status<>'running' ORDER BY next_run_at ASC,task_id ASC`
    if(!tasks.some(t=>t.task_id===id))return false
    let reason=row.revoked||row.epoch!==event.epoch?row.reason??'revoked':
      now>=row.deadline?'expired':row.binding!==binding?'conflict':
      !canSpend(row.spent)?'budget':null
    const rows=reason?null:read()
    if(!reason&&(!rows||!valid(rows)))reason='conflict'
    if(reason){
      yield* sql`UPDATE orchestration_v2_effect_outbox SET status='cancelled',
        reason=${reason},lease_owner=NULL WHERE effect_id=${id} AND status='pending'`
      return false
    }
    const claimed=yield* sql`UPDATE orchestration_v2_effect_outbox
      SET status='running',spent=spent+1,lease_owner=${randomUUID()}
      WHERE effect_id=${id} AND status='pending' AND revoked=0 AND epoch=${event.epoch}
      AND spent=0 RETURNING effect_id`
    if(!claimed.length)return false
    yield* sql`UPDATE scheduled_tasks SET last_run_status='running' WHERE task_id=${id}`
    return rows
  }))
  function settle(now:string,lookup=true,forge=false,reopen=false){
    return Effect.gen(function*(){
      const rows=yield* consume(now)
      if(rows){
        phase('after-consume')
        assert.deepEqual(rows,fixture.rows)
        const report=calculate(rows)
        if(forge)report.total+=1
        sink.submit(report)
        phase('after-write')
        phase('no-lookup')
      }
      const [row]=yield* state()
      if(!row||!(['running','unknown_outcome'].includes(row.status)||reopen&&row.status==='succeeded'))return
      const evidence=lookup?sink.lookup():undefined
      const [saved]=yield* sql`SELECT payload FROM reports WHERE effect_id=${id}`
      if(!evidence||!applied(evidence)||row.status==='succeeded'&&
          (!saved||saved.payload!==JSON.stringify(evidence.content)||
           saved.payload!==JSON.stringify(calculate(fixture.rows)))){
        yield* sql`UPDATE orchestration_v2_effect_outbox
          SET status='unknown_outcome',lease_owner=NULL
          WHERE effect_id=${id} AND status IN ('running','succeeded')`
        return
      }
      phase('before-receipt')
      const body=JSON.stringify(evidence.content)
      yield* sql`INSERT INTO reports(effect_id,payload) VALUES(${id},${body})
        ON CONFLICT(effect_id) DO NOTHING`
      phase('after-receipt')
      yield* sql`UPDATE orchestration_v2_effect_outbox SET lease_owner=NULL
        WHERE effect_id=${id} AND status='running'`
      phase('before-verify')
      const [stored]=yield* sql`SELECT payload FROM reports WHERE effect_id=${id}`
      const match=stored?.payload===body && JSON.stringify(calculate(fixture.rows))===body
      yield* sql`UPDATE orchestration_v2_effect_outbox SET status=${match?'succeeded':'failed'},
        lease_owner=NULL WHERE effect_id=${id} AND status IN ('running','unknown_outcome')`
      phase('after-verify')
    })
  }
  const snapshot=Effect.gen(function*(){
    const [row]=yield* state()
    const decisions=(yield* sql`SELECT * FROM receipts`).length
    const receipts=(yield* sql`SELECT * FROM reports`).length
    const stateName=!row?'empty':row.status==='succeeded'?'verified':row.status==='failed'?'rejected':
      row.status==='cancelled'?row.reason:row.status==='unknown_outcome'?'held':row.status
    return {decisions,receipts,state:stateName,spent:row?.spent??0}
  })
  function deliver(view:View,now:string,lookup:boolean){
    return Effect.gen(function*(){
      if(view.id!==id||view.binding!==binding||view.workspace!==event.workspace||
        view.epoch!==event.epoch||view.principal!==event.principal||view.revision!==event.revision||
        view.file!=='selected.json'||view.channel!==event.channel||
        !Object.values(fixture.commands).includes(view.command))return 'conflict'
      const [approved]=yield* sql`SELECT binding FROM receipts WHERE command_id=${view.id}
        AND workspace=${view.workspace} AND principal=${view.principal}`
      if(!approved)return 'unapproved'
      if(approved.binding!==view.binding)return 'conflict'
      yield* settle(now,lookup)
      return 'duplicate'
    })
  }
  return {initialize,decide,invalidate,settle,deliver,snapshot,close:sink.close}
}
