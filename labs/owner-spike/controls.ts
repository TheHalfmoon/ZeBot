import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once,on,type EventEmitter} from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync,readdirSync,unlinkSync} from 'node:fs'
import {observe,type Expectation} from './observer.ts'
import config from '../../fixtures/W02.json' with {type:'json'}
import fixture from '../../fixtures/report-01.json' with {type:'json'}

export type Host='A'|'B'
type Cut=keyof typeof config.cases
const fixed=(ms:number)=>Math.round(ms*100)/100
// Subscribe before the first command. IPC can coalesce messages, and exit
// can precede the stream's final close. Drain the queue before reporting loss.
export function mailbox(emitter:EventEmitter){
  const stream=on(emitter,'message',{close:['close']})
  return async()=>{
    const item=await stream.next()
    if(item.done)throw Error('IPC closed before reply')
    return item.value[0]
  }
}
function inspect(file:string){
  const db=new DatabaseSync(file,{readOnly:true,allowExtension:false})
  try{
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok')
    const count=(table:string)=>Number(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()?.n)
    if(file.endsWith('peer.sqlite'))return count('journal')
    const row=db.prepare('SELECT * FROM orchestration_v2_effect_outbox').get()
    return {version:db.prepare('PRAGMA user_version').get()?.user_version,
      status:row?.status??'empty',reason:row?.reason??null,spent:row?.spent??0,
      leased:Boolean(row?.lease_owner),revoked:row?.revoked??0,
      decisions:count('receipts'),receipts:count('reports'),outbox:count('orchestration_v2_effect_outbox')}
  }finally{db.close()}
}
export async function runCase(host:Host,cut:Cut){
  const root=mkdtempSync(join(tmpdir(),'ze-owner-'))
  const target=join(root,'target')
  const file=join(root,'owner.sqlite')
  const live=new Set<ReturnType<typeof fork>>()
  function launch(name:string,...args:string[]){
    const child=fork(new URL(name,import.meta.url),args,{
      cwd:root,env:{SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root,HOME:root,TMPDIR:root},
      execArgv:[],timeout:30000,killSignal:'SIGKILL'
    })
    live.add(child)
    const closed=once(child,'exit').then(([code,signal])=>{live.delete(child);return {code,signal}})
    const next=mailbox(child)
    return {child,closed,next}
  }
  try{
    mkdirSync(target)
    writeFileSync(join(root,'selected.json'),JSON.stringify(fixture.rows))
    const db=new DatabaseSync(file,{allowExtension:false})
    db.exec('PRAGMA journal_mode=WAL')
    db.close()
    const start=performance.now()
    const first=launch('service.ts',root,host,cut,'run')
    const ready=await first.next()
    assert.equal(ready.type,'ready')
    const startMs=fixed(performance.now()-start)
    const contender=launch('service.ts',root,host,cut,'run')
    const collision=await contender.next()
    assert.deepEqual(collision,{type:'busy',sqlite:5})
    assert.equal((await contender.closed).code,0)
    const writers=collision.type==='busy'?1:2
    const bridge=launch('guard.ts','bridge',root)
    const seats:ReturnType<typeof launch>[]=[]
    if(host==='A')first.child.send('open')
    const views=host==='A'?(await first.next()).views:await Promise.all((['ar','en'] as const).map(async lang=>{
      const view=launch('guard.ts',lang,root)
      seats.push(view)
      // The fixture digest binds both natural language requests to one authorized operation.
      const {createHash}=await import('node:crypto')
      const binding=createHash('sha256').update(JSON.stringify({
        event:fixture.event,selected:fixture.selected,rows:fixture.rows
      })).digest('hex')
      view.child.send({...fixture.event,command:fixture.commands[lang],file:'selected.json',binding})
      return await view.next()
    }))
    bridge.child.send({type:'requests',views})
    const forwarded=await bridge.next()
    assert.equal(forwarded.type,'forward')
    first.child.send(forwarded)
    let ackMs:number|null=null
    if(cut!=='before-decision'){
      const result=await first.next()
      assert.equal(result.type,'accepted')
      bridge.child.send(result)
      const pending=await bridge.next()
      assert.equal(pending.type,'holding')
      ackMs=fixed(pending.ms)
      if(host==='A'){
        first.child.send('close')
        assert.deepEqual(await first.next(),{type:'closed',count:2})
      }
    }
    for(const seat of seats){
      seat.child.send('close')
      assert.equal((await seat.closed).code,0)
    }
    assert.ok(bridge.child.kill('SIGKILL'))
    assert.notEqual((await bridge.closed).code,0)
    if(ackMs!==null)first.child.send('continue')
    const lost=await first.closed
    assert.ok(lost.signal==='SIGKILL'||(process.platform==='win32'&&lost.code!==0),'owner did not crash')
    assert.equal(readFileSync(join(root,'cut'),'utf8'),cut)
    const initial=inspect(file)
    assert.ok(typeof initial==='object')
    assert.equal(initial.version,1)
    const decided=Number(cut!=='before-decision')
    const consumed=['after-consume','after-write','before-receipt','after-receipt',
      'before-verify','after-verify','no-lookup','forged-total','lost-result'].includes(cut)
    const submitted=Number(consumed&&cut!=='after-consume')
    const recorded=Number(['after-receipt','before-verify','after-verify','forged-total','lost-result'].includes(cut))
    const status=cut==='after-verify'||cut==='lost-result'?'succeeded':cut==='forged-total'?'failed':
      consumed?'running':decided?'pending':'empty'
    assert.deepEqual([initial.decisions,initial.outbox,initial.status,initial.spent,initial.leased,
      initial.receipts,initial.revoked,inspect(join(root,'peer.sqlite')),readdirSync(target).length],
      [decided,decided,status,Number(consumed),status==='running'&&cut!=='before-verify',
        recorded,Number(['revoked','cancelled'].includes(cut)),submitted,submitted],cut)
    // Reconciliation and denial must still work after the source disappears.
    if(!['after-outbox','changed-input'].includes(cut))unlinkSync(join(root,'selected.json'))
    if(cut==='null-input'||cut==='malformed-input'){
      writeFileSync(join(root,'selected.json'),cut==='null-input'?'null':'[',{flag:'wx'})
    }
    if(cut==='lost-result')unlinkSync(join(target,readdirSync(target)[0]!))
    const restart=performance.now()
    const second=launch('service.ts',root,host,cut,'recover')
    const reopened=await second.next()
    assert.equal(reopened.type,'ready')
    const reopenMs=fixed(performance.now()-restart)
    const snapshot=await second.next()
    assert.equal(snapshot.type,'final')
    second.child.send('observed')
    assert.equal((await second.closed).code,0)
    const final=inspect(file)
    assert.ok(typeof final==='object')
    assert.equal(final.version,2)
    assert.equal(final.decisions,final.outbox)
    assert.equal(final.decisions,snapshot.decisions)
    assert.equal(final.receipts,snapshot.receipts)
    const attempts=inspect(join(root,'peer.sqlite'))
    const state=config.cases[cut] as Expectation
    const expected={verified:'succeeded',rejected:'failed',held:'unknown_outcome',
      empty:'empty',expired:'cancelled',revoked:'cancelled',cancelled:'cancelled',conflict:'cancelled'}
    assert.equal(final.status,expected[state])
    assert.equal(final.leased,false)
    assert.equal(final.spent,snapshot.spent)
    if(final.status==='cancelled')assert.equal(final.reason,state)
    observe(target,{...snapshot,writers},state,cut==='no-lookup')
    const delivered=state==='verified'||state==='rejected'||cut==='no-lookup'||cut==='lost-result'
    assert.equal(attempts,Number(delivered))
    assert.equal(final.receipts,Number(delivered&&cut!=='no-lookup'))
    assert.equal(snapshot.spent,Number(delivered||cut==='after-consume'))
    assert.equal(snapshot.replays,100)
    // Reverse the additive v2 change in this disposable store. Never roll the
    // effects back to an older backup that could re-enable a consumed grant.
    const migration=new DatabaseSync(file,{allowExtension:false})
    try{
      assert.equal(migration.prepare('SELECT COUNT(*) AS n FROM reports WHERE observed_at IS NOT NULL').get()?.n,0)
      migration.exec('BEGIN IMMEDIATE; ALTER TABLE reports DROP COLUMN observed_at; PRAGMA user_version=1; COMMIT')
    }finally{migration.close()}
    assert.deepEqual(inspect(file),{...final,version:1})
    return {host,cut,state,...final,writers,attempts,replays:snapshot.replays,bridgeLost:true,
      viewsClosed:ackMs!==null,startMs,ackMs,reopenMs,settleMs:fixed(snapshot.settled),
      rssBytes:ready.rss,recoveryPeakKiB:snapshot.peakKiB}
  }finally{
    await Promise.all([...live].map(child=>{
      const exit=once(child,'exit')
      child.kill('SIGKILL')
      return exit
    }))
    rmSync(root,{recursive:true,force:true,maxRetries:5})
    assert.ok(!existsSync(root),'profile not removed')
  }
}
export async function trial(candidate:Host,repeats=config.repeats){
  const rows=[]
  for(let i=0;i<repeats;i++){
    const keys=Object.keys(config.cases) as Cut[]
    // Separate profiles only. These are concurrent correctness trials, never
    // comparable battery, footprint or reference-machine latency measurements.
    for(let n=0;n<keys.length;n+=3){
      const batch=await Promise.allSettled(keys.slice(n,n+3).map(key=>runCase(candidate,key)))
      for(const result of batch){
        if(result.status==='rejected')throw result.reason
        rows.push(result.value)
      }
    }
  }
  return rows
}
