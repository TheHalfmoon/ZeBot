import assert from 'node:assert/strict'
import {once} from 'node:events'
import {MessageChannel} from 'node:worker_threads'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import * as Layer from 'effect/Layer'
import * as Effect from 'effect/Effect'
import * as Client from 'effect/sql/SqlClient'
import {layer} from './sqlite.ts'
import {owner,proposal} from './zain.ts'
import {claim} from './guard.ts'
import config from '../../fixtures/W02.json' with {type:'json'}

const [root,host,cut,mode]=process.argv.slice(2)
assert.ok(process.send&&root&&cut&&Object.hasOwn(config.cases,cut))
assert.ok(host==='A'||host==='B')
assert.ok(mode==='run'||mode==='recover')
const send=(data:object)=>process.send!(data)
let release:()=>void
try{release=claim(root)}
catch(error){
  if((error as {errcode?:number}).errcode!==5)throw error
  await new Promise<void>(resolve=>process.send!({type:'busy',sqlite:5},()=>resolve()))
  process.disconnect()
  process.exit(0)
}
const receive=async()=> (await once(process,'message'))[0]
const phase=(name:string)=>{
  if(mode==='run'&&name===cut){
    // No clean-up, acknowledgement or application-level exception unwinding.
    writeFileSync(join(root!,'cut'),name,{flag:'wx',flush:true})
    process.kill(process.pid,'SIGKILL')
    throw Error('kill did not terminate owner')
  }
}
const store=layer({filename:join(root,'owner.sqlite'),readerWorker:true,checkpointWorker:true})
const session=Effect.gen(function*(){
  const sql=yield* Client.SqlClient
  const api=owner(sql,root!,phase)
  try{
    yield* api.initialize
    send({type:'ready',rss:process.memoryUsage.rss()})
    if(mode==='run'){
      const view=proposal('en')
      for(const invalid of [{...view,epoch:6},{...view,revision:2},{...view,file:'../sibling'},
        {...view,binding:'edited'},{...view,principal:'p2'}]){
        assert.equal(yield* api.decide(invalid),'conflict')
      }
      // A opens in-process views. B accepts two independently produced IPC requests.
      const ports:MessageChannel[]=[]
      if(host==='A'){
        assert.equal(yield* Effect.promise(receive),'open')
        const views=yield* Effect.promise(()=>Promise.all((['ar','en'] as const).map(async lang=>{
          const channel=new MessageChannel()
          ports.push(channel)
          channel.port1.postMessage(proposal(lang))
          return (await once(channel.port2,'message'))[0]
        })))
        send({type:'requests',views})
      }
      const begin=yield* Effect.promise(receive)
      assert.equal(begin.type,'forward')
      const views=begin.views
      assert.deepEqual(views,[proposal('ar'),proposal('en')])
      const start=performance.now()
      const results=yield* Effect.all([api.decide(views[0]!),api.decide(views[1]!)],{concurrency:2})
      assert.deepEqual([...results].sort(),['accepted','duplicate'])
      send({type:'accepted',ms:performance.now()-start})
      if(host==='A'){
        assert.equal(yield* Effect.promise(receive),'close')
        yield* Effect.promise(()=>Promise.all(ports.map(({port1,port2})=>{
          const closed=once(port2,'close')
          port1.close()
          port2.close()
          return closed
        })))
        send({type:'closed',count:ports.length})
      }
      assert.equal(yield* Effect.promise(receive),'continue')
      phase('after-outbox')
      if(cut==='revoked'||cut==='cancelled'){
        yield* api.invalidate(cut)
        phase(cut)
      }
      if(cut==='changed-input'){
        writeFileSync(join(root!,'selected.json'),'[["A",9000,500]]',{flush:true})
        phase(cut)
      }
      if(cut==='expired')phase(cut)
      if(cut.endsWith('-input'))phase(cut)
      yield* api.settle(config.now,true,cut==='forged-total')
      phase('lost-result')
      phase('forged-total')
      throw Error('missing fault injection '+cut)
    }
    const time=cut==='expired'?config.deadline:config.now
    const lookup=cut!=='no-lookup'
    const started=performance.now()
    yield* api.settle(time,lookup,false,true)
    const first=yield* api.snapshot
    const settled=performance.now()-started
    let replays=0
    for(let i=0;i<config.replays;i++){
      const request=proposal(i%2?'ar':'en')
      assert.equal(yield* api.deliver(request,time,lookup),first.decisions?'duplicate':'unapproved')
      replays++
      assert.equal(yield* api.deliver({...request,binding:'changed'},time,lookup),'conflict')
    }
    const final=yield* api.snapshot
    assert.deepEqual(final,first)
    send({type:'final',...final,replays,settled,peakKiB:process.resourceUsage().maxRSS})
    assert.equal(yield* Effect.promise(receive),'observed')
  }finally{api.close()}
})
try{
  if(host==='A'){
    // Minimal C73 activation graph, with just the independently bootable SQL
    // and fixture layers. Terminate the launch scope when the controller closes.
    const stop=new AbortController()
    const layerMakeServer=Layer.effectDiscard(session.pipe(Effect.tap(()=>Effect.sync(()=>{
      setImmediate(()=>stop.abort())
    })))).pipe(Layer.provide(store))
    const runServer=Layer.launch(layerMakeServer)
    const exit=await Effect.runPromiseExit(runServer,{signal:stop.signal})
    if(!stop.signal.aborted)throw Error('activation failed '+JSON.stringify(exit))
  }else{
    await Effect.runPromise(session.pipe(Effect.provide(store)))
  }
}finally{release();process.disconnect()}
