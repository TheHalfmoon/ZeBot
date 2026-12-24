import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openOwner} from '../apps/owner/index.ts'
import {DecisionInbox} from '../apps/inbox/index.ts'

const proposal={id:'draft',agent:'Ze',effect:'Prepare document',account:'demo',destination:'desk',
  expires:5000,inputs:'a'.repeat(64)}
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ze-inbox-'))
  for(const name of ['witness','data'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
    workspace:'office',ownerKey:'owner-key',profile:'profile-synthetic',wallClock:()=>1000})
  const clients=new Map([['a',{principal:'alice',private:true}],['b',{principal:'alice',private:true}],
    ['c',{principal:'bob',private:true}],['public',{principal:'alice',private:false}]])
  const options={workspace:'office',file:join(root,'private.sqlite'),owner,now:()=>1000,authorize:c=>clients.get(c)}
  const left=new DecisionInbox(options),right=new DecisionInbox(options)
  t.after(()=>{left.close();right.close();owner.close();rmSync(root,{recursive:true,force:true})})
  return {a:left.view('a'),b:right.view('b'),left,right,owner,clients,options}
}
test('AW08 PA08 PN07 Q06 stale corrections, racing private decisions and single handback',async t=>{
  const {a,b,left,clients,owner}=setup(t)
  let ticket=a.propose(proposal)
  assert.deepEqual(b.propose(proposal),ticket)
  assert.equal(b.list().length,1)
  assert.deepEqual(left.view('c').list(),[])
  assert.throws(()=>left.view('public').list())
  assert.throws(()=>left.view('c').decide(ticket,'approve'))
  for(let rev=2;rev<=4;rev++){
    const old=ticket
    ticket=b.correct(old,{...proposal,destination:'desk-'+rev})
    for(const view of [a,b])assert.throws(()=>view.decide(old,'approve'))
  }
  assert.equal(ticket.revision,4)
  const race=await Promise.allSettled([a,b].map(v=>Promise.resolve().then(()=>v.decide(ticket,'approve'))))
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
  const approved=race.find(r=>r.status==='fulfilled').value
  assert.throws(()=>a.consume({...approved,destination:'tampered'}))
  clients.delete('a')
  assert.throws(()=>a.consume(approved))
  const used=b.consume(approved)
  assert.equal(used.destination,'desk-4')
  assert.throws(()=>b.consume(approved))
  assert.equal(b.correct(used,proposal).state,'held')
  assert.deepEqual(b.list(),[])
  assert.equal(b.history('draft').length,7)
  owner.revokeSession('alice')
  assert.throws(()=>b.history('draft'))
})
test('PA10 AV3-17 AV3-18 independent requests, pause, cancel, clock rollback and restart',t=>{
  const {a,left,right,b,options}=setup(t)
  const first=a.propose(proposal)
  const other=b.propose({...proposal,id:'other',agent:'helper'})
  const paused=b.decide(first,'pause')
  assert.throws(()=>a.decide(first,'approve'))
  const resumed=a.decide(paused,'resume')
  const ok=a.decide(resumed,'approve')
  assert.throws(()=>a.consume(other))
  b.decide(ok,'cancel')
  assert.throws(()=>a.consume(ok))
  assert.deepEqual(a.list('helper'),[other])
  left.close()
  const fresh=new DecisionInbox({...options,now:()=>5000})
  try {assert.deepEqual(fresh.view('a').list(),[])}finally{fresh.close()}
  assert.throws(()=>b.decide(other,'approve'))
  assert.equal(b.history('draft').at(-1).state,'cancelled')
  const last=b.propose({...proposal,id:'next',expires:6000})
  right.invalidate()
  assert.throws(()=>b.decide(last,'approve'))
  assert.equal(b.history('next').at(-1).state,'cancelled')
})

test('AV3-17 AV3-18 agent inbox deduplicates requests and never transfers an approval',t=>{
  const {a,b,owner}=setup(t)
  const first=a.propose(proposal)
  const second=b.propose({...proposal,id:'another',agent:'Research',effect:'Summarize report'})
  assert.deepEqual(b.propose(proposal),first)
  assert.deepEqual(a.list().map(ticket=>ticket.id),['draft','another'])
  assert.deepEqual(b.list('Research'),[second])
  const approved=b.decide(first,'approve')
  assert.throws(()=>a.consume({...approved,id:second.id}))
  a.consume(approved)
  assert.throws(()=>a.consume(second))
  assert.deepEqual(b.list(),[second])
  owner.revokeSession('alice')
  assert.throws(()=>b.decide(second,'approve'))
  assert.throws(()=>a.list())
})

test('W08 correcting a paused ticket cannot implicitly resume it',t=>{
  const {a,b}=setup(t)
  const paused=a.decide(a.propose(proposal),'pause')
  const corrected=b.correct(paused,{...proposal,destination:'new-target'})
  assert.equal(corrected.state,'paused')
  assert.throws(()=>b.decide(corrected,'approve'))
  assert.equal(a.decide(corrected,'resume').state,'pending')
})

test('W08 expiry during private authorization or receipt persists across clock rollback',t=>{
  const {a,options,b,owner}=setup(t)
  const first=a.decide(a.propose(proposal),'approve')
  let time=1000,delay=false
  const db=new DecisionInbox({...options,now:()=>time,authorize:c=>{
    if(delay)time=proposal.expires
    return options.authorize(c)
  }})
  try{
    const view=db.view('b')
    delay=true
    assert.throws(()=>view.consume(first))
    assert.equal(b.history(first.id).at(-1).state,'expired')
    const second=a.decide(a.propose({...proposal,id:'second',expires:8000}),'approve')
    delay=false
    const submit=owner.submit.bind(owner)
    t.mock.method(owner,'submit',command=>{
      const receipt=submit(command)
      time=8000
      return receipt
    })
    assert.throws(()=>view.consume(second))
    assert.equal(b.history(second.id).at(-1).state,'expired')
    assert.throws(()=>a.consume(second))
  }finally{db.close()}
})
