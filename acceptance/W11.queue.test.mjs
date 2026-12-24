import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {createTeam} from '../packages/teams/index.ts'
import {teamQueue} from '../packages/teams/queue.ts'
import {authenticatedTeam} from '../packages/teams/providers.ts'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {openRosters} from '../packages/teams/rosters.mjs'
import {openMessages} from '../packages/teams/messages.mjs'

// W11.test and W11.providers fixtures, with a shared root and two accounts.
const children=['a','b','c','d']
function profiles(limit,endpoint='http://127.0.0.1/v1/chat/completions'){
  return ['ze',...children].map((id,i)=>({
    id,name:id,role:i?'researcher':'main',persona:'research',language:'en',voice:'default',
    instructions:'review',permissions:[],tools:[],connections:[],revision:1,fallback:'off',
    maxTokensPerSession:limit,maxCost:limit,delegates:i?[]:children,
    selection:{provider:'openai',instanceId:id,model:id,account:i%2?'west':'east',
      endpoint,credential:'oskey:'+id,version:'v1',context:100,microUnitsPerToken:1,enabled:true}
  }))
}
const request=(bot,id,tokens=1)=>({request:id,path:['ze',bot],intent:'research',
  dataClass:'synthetic',tokens,expires:Date.now()+30000,evidence:[]})
const usage=db=>({...db.prepare('SELECT count(*) n,sum(tokens) tokens,sum(cost) cost FROM team_holds').get()})

test('W11 P6 four active bots and 100 waiting jobs preserve stop priority and FIFO dispatch',{timeout:10000},async t=>{
  const db=new DatabaseSync(':memory:'),bots=profiles(104)
  const gate=Promise.withResolvers(),arrivals=new Map(),started=[],latencies=[]
  const signals=new Map()
  const queue=teamQueue(createTeam(db,'office',bots,{
    available:()=>bots.map(b=>b.selection),authorize:()=>true,publish:()=>false,
    async dispatch(input,signal){
      const id=input.request
      started.push(id)
      if(arrivals.has(id))latencies.push(performance.now()-arrivals.get(id))
      else{
        signals.set(id,signal)
        await gate.promise
      }
      return {tokens:1,cost:1,artifacts:[]}
    }
  }))
  t.after(()=>{queue.close();gate.resolve();db.close()})
  const hidden=request('a','hidden')
  Object.defineProperty(hidden,'request',{enumerable:false})
  await assert.rejects(queue.run(hidden),/Invalid request/)
  const running=children.map(bot=>queue.run(request(bot,'active'+bot)))
  const stopped=assert.rejects(running[0],/held/)
  assert.equal(signals.size,4)
  const waiting=[]
  for(let i=0;i<100;i++){
    const input=request(children[i%4],'job'+i)
    arrivals.set(input.request,performance.now())
    waiting.push(queue.run(input))
    input.path[1]='changed'
  }
  await assert.rejects(queue.run(request('a','overflow')),/Busy/)
  assert.deepEqual(usage(db),{n:4,tokens:4,cost:4})
  queue.stop('activea')
  assert.equal(signals.get('activea').aborted,true)
  const cancelled=assert.rejects(waiting[99],/Stopped before dispatch/)
  queue.stop('job99')
  await cancelled
  assert.equal(started.length,4)
  arrivals.delete('job99')
  arrivals.set('replacement',performance.now())
  waiting[99]=queue.run(request('d','replacement'))
  gate.resolve()
  await Promise.all([stopped,...running.slice(1)])
  const replies=await Promise.all(waiting)
  assert.deepEqual(started.slice(4),[...arrivals.keys()])
  assert.equal(latencies.length,100)
  for(const bot of children)assert.equal(replies.filter(r=>r.bot===bot).length,25)
  for(const account of ['east','west'])assert.equal(replies.filter(r=>r.account===account).length,50)
  assert.deepEqual(usage(db),{n:104,tokens:104,cost:104})
  await assert.rejects(queue.run(request('a','excess')),/budget/)
  assert.equal(started.length,104)
  const p95=latencies.sort((a,b)=>a-b)[94]
  t.diagnostic('Provisional in-memory SQLite, synthetic adapter, 100 enqueue-to-dispatch samples, p95 '+p95.toFixed(2)+' ms')
  assert.ok(p95<=250)
})

// PB17. Reuse the W12 synthetic SQLite owner and deletion ledger.
import {Memory} from '../packages/memory/index.ts'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('PB17–22 four 30-unit children share 100, release one redacted reply and deny sibling facts',async t=>{
  const db=new DatabaseSync(':memory:'),seen=[],released=[]
  t.after(()=>db.close())
  const server=createServer(async(req,res)=>{
    let text=''
    for await(const chunk of req)text+=chunk
    const body=JSON.parse(text)
    seen.push(body)
    // Two uncertain outcomes must retain their entire reservation.
    if(body.model!=='a')return res.writeHead(503).end()
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({model:'a',
      choices:[{finish_reason:'stop',message:{role:'assistant',content:'Bearer synthetic-redaction-canary'}}],
      usage:{prompt_tokens:10,completion_tokens:20,total_tokens:30}}))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const bots=profiles(100,'http://127.0.0.1:'+server.address().port+'/v1/chat/completions')
  const local=bots.slice(1).map(b=>({...b,provider:'ollama',model:b.id}))
  const rosters=openRosters(db),messages=openMessages(db,rosters)
  const {id,revision}=rosters({op:'rosterSave',title:'Review',ids:children,lead:'a',paused:[]},local)
  const post=(text,recipients)=>messages({op:'messagePost',id,revision,text,recipients},local)
  const shared=post('Review approved sample',children),privateNote=post('sibling-only marker',['d'])
  const root=mkdtempSync(join(tmpdir(),'zebot-pb17-'))
  const memory=new Memory({profile:'synthetic',file:join(root,'data'),ledger:join(root,'ledger'),
    now:()=>1,active:({subject})=>['alice',...children].includes(subject),source:()=>privateNote.text})
  t.after(()=>{memory.close();rmSync(root,{recursive:true,force:true})})
  memory.save({workspace:'office',subject:'alice'},{kind:'project',source:'note',page:1,text:privateNote.text,
    consent:true,readers:['d'],expires:100})
  const recall=subject=>memory.summary({workspace:'office',subject})
  assert.equal(recall('d'),privateNote.text)
  for(const subject of ['a','b','c'])assert.equal(recall(subject),'')
  const context=(bot,seq)=>messages({op:'messageContext',id,revision,recipients:[bot],seqs:[seq]},local)
  assert.throws(()=>context('a',privateNote.seq),{code:'STALE_TEAM'})
  const identity={handle:'session',principal:'alice',channel:'desktop',workspace:'office',
    bot:'ze',botRevision:'1',account:'east',subject:'local',epoch:'1',generation:'1',
    osAccount:'alice',applicationKeyRef:'oskey:app',profileUnlocked:true,displayName:'Alice'}
  const connections=new ConnectionRegistry(Date.now)
  const queue=teamQueue(authenticatedTeam(db,'office',bots,{
    connections,connection:connections.issue('alice','desktop'),identity,sessions:new SessionTable([identity]),
    ring:new Keyring(['app',...bots.map(b=>b.id)].map(id=>({ref:'oskey:'+id,owner:'alice',locked:false}))),
    currentEpoch:()=> '1',available:()=>bots.map(b=>b.selection),configure:(_,bot,r)=>r.instanceId===bot,
    permit:(_,q)=>q.evidence.length===0,key:()=> 'synthetic-only',
    prompt:input=>({text:context(input.bot,shared.seq)[0].text+recall(input.bot),reservedInput:10}),
    release:(_,text)=>{released.push(text);return 'approved'}
  }))
  t.after(()=>queue.close())
  const results=await Promise.allSettled(children.map(bot=>queue.run(request(bot,'child'+bot,30))))
  assert.match(results[3].reason.message,/budget/)
  assert.deepEqual(usage(db),{n:3,tokens:90,cost:90})
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='held'").get().n,2)
  assert.deepEqual(seen.map(s=>s.model).sort(),['a','b','c'])
  for(const body of seen)assert.equal(body.messages.at(-1).content,shared.text)
  assert.deepEqual(released,['Bearer [hidden]'])
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.doesNotMatch(JSON.stringify([seen,released,results]),/sibling-only marker|synthetic-redaction-canary/)
})
