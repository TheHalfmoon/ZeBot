// Windows synthetic observation adapted from W05-review/probes-final/p2-reconstruct.mjs.
import {DecisionInbox} from '../apps/inbox/index.ts'
import {openOwner} from '../apps/owner/index.ts'
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'

const fixture=JSON.parse(readFileSync(new URL('../fixtures/W05.json',import.meta.url)))
const root=mkdtempSync(join(tmpdir(),'ze-inbox-profile-'))
const {workspace,profile,ownerKey,principal}=fixture
const now=()=>fixture.clock.wall
const options={workspace,profile,ownerKey,wallClock:now,database:join(root,'data','db'),witnessDirectory:join(root,'protected')}
mkdirSync(join(root,'data'))
mkdirSync(options.witnessDirectory)
const samples={ack:[],reopen:[],reconstruct:[]}
let owner,db
function open(){
  owner=openOwner(options)
  db=new DecisionInbox({file:join(root,'tickets'),workspace,owner,now,authorize:()=>({principal,private:true})})
  return db.view('local')
}
function close(){db?.close();owner?.close()}
try{
  const view=open()
  for(let i=0;i<100;i++){
    const ticket=view.propose({id:'plan-'+i,agent:'Ze',account:'sample',effect:'preview',destination:'desk',
      expires:now()+60000,inputs:'a'.repeat(64)})
    const start=performance.now()
    const paused=view.decide(ticket,'pause')
    samples.ack.push(performance.now()-start)
    assert.equal(paused.state,'paused')
  }
  for(let i=0;i<1000;i++){
    assert.ok(owner.armOccurrence({schedule:'s-'+i,slot:'slot-'+i,zone:'UTC',localTime:'2027-01-01T00:00:00',
      dueAt:now()+86400000,deadline:now()+172800000,epoch:7,ownerKey}).ok)
  }
  for(let i=0;i<256;i++){
    const key='queued-'+i
    assert.ok(owner.submit({principal,channel:'local',originalId:key,commandId:key,content:'sample',run:key}).ok)
  }
  close()
  for(let i=0;i<100;i++){
    const start=performance.now()
    const next=open()
    samples.reopen.push(performance.now()-start)
    const recovery=owner.recover()
    const tickets=next.list()
    samples.reconstruct.push(performance.now()-start)
    assert.equal(recovery.unknown.length,0)
    assert.equal(tickets.length,100)
    assert.ok(tickets.every(t=>t.state==='paused'))
    if(i===99){
      db.invalidate()
      assert.deepEqual(next.list(),[])
      assert.equal(next.history('plan-0').at(-1).state,'cancelled')
    }
    close()
    db=owner=undefined
  }
  const p95={}
  for(const [key,values] of Object.entries(samples)){
    samples[key]=values.map(v=>+v.toFixed(3))
    p95[key]=samples[key].toSorted((a,b)=>a-b)[94]
  }
  console.log(JSON.stringify({profile:'synthetic-local',schedules:1000,queued:256,paused:100,p95,samples}))
  if(p95.ack>100||p95.reopen>5000||p95.reconstruct>30000)process.exitCode=1
}finally{
  close()
  rmSync(root,{recursive:true,force:true})
}
