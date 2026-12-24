import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign,verify,hash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {dossier,statement} from '../tools/financial-gates/index.ts'

const rails=['issuer','merchant','broker'],roles=['provider','region','reviewer','owner']
const pair=()=>generateKeyPairSync('ed25519')
const sha=value=>hash('sha256',value)
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'ze-dossier-')),handles=[]
  const clock={time:1000}
  const common={region:pair(),reviewer:pair(),owner:pair()}
  t.after(()=>{for(const d of handles)d.close();rmSync(root,{recursive:true,force:true,maxRetries:5})})
  return rails.map(rail=>{
    const signers={...common,provider:pair()}
    const keys=Object.fromEntries(roles.map(k=>[k,signers[k].publicKey]))
    const file=join(root,rail+'.sqlite')
    const scope={workspace:'demo-home',profile:'demo-east',provider:'demo-'+rail,account:'demo-a',
      rail,region:'SA',build:sha('build'),binding:sha(rail+'-binding'),evidence:sha(rail+'-report')}
    const access={review:true,read:true,reconcile:true}
    const options={file,scope,keys,now:()=>clock.time,permit:(subject,action)=>subject.profile===scope.profile&&access[action]}
    function open(change={}){
      const d=dossier({...options,...change})
      handles.push(d)
      return d
    }
    function signed(payload,key){
      return {payload,signature:sign(null,Buffer.from(payload),key).toString('base64')}
    }
    function proof(role,over={},subject=scope,key=signers[role].privateKey){
      return signed(statement(subject,{role,generation:1,issued:900,expires:3000,decision:'approve',...over}),key)
    }
    const d=open()
    function submit(except,over={}){
      for(const role of roles)if(role!==except)d.record(proof(role,over))
    }
    function observe(){
      const db=new DatabaseSync(file,{readOnly:true})
      try{
        const body=JSON.parse(db.prepare('SELECT body FROM simulation WHERE id=1').get().body)
        for(const {payload,signature} of body.history){
          const message=JSON.parse(payload)
          assert.deepEqual(message.scope,scope)
          assert.equal(message.domain,'ze.synthetic.finance.v1')
          assert.ok(verify(null,Buffer.from(payload),keys[message.role],Buffer.from(signature,'base64')))
        }
        return body
      }finally{db.close()}
    }
    return {clock,d,submit,open,proof,access,observe,options,signed,signers}
  })
}
test('AW45 every missing or expired approval isolates its provider and region, no live permission exists',t=>{
  for(const role of roles){
    const all=fixture(t)
    for(const f of all){
      assert.equal(f.d.status().state,'disabled')
      f.submit(role)
      assert.deepEqual(f.d.status().missing,[role])
    }
    for(const [i,f] of all.entries()){
      f.d.record(f.proof(role,{expires:1100+i*100}))
      assert.equal(f.d.status().state,'synthetic-complete')
      assert.equal(f.d.status().live,false)
      assert.equal(f.observe().history.length,4)
    }
    for(const [i,f] of all.entries()){
      f.clock.time=1100+i*100
      for(const [j,other] of all.entries()){
        const status=other.open().status()
        assert.equal(status.state,j<=i?'disabled':'synthetic-complete')
        assert.equal(status.live,false)
      }
    }
  }
})
test('PX02 denied profiles, signature provenance, jurisdiction, account, build, rail and contract binding',t=>{
  const [a,b,c]=fixture(t)
  const {scope,keys}=a.options
  for(const change of [{profile:'demo-west'},{workspace:'demo-other'},{region:'US'},{account:'demo-b'},
    {build:sha('other')},{binding:sha('new')},{provider:'demo-other'},{evidence:sha('other')},{rail:'broker'}]){
    const changed={...scope,...change}
    assert.throws(()=>a.d.record(a.proof('owner',{},changed)))
    assert.throws(()=>a.open({scope:changed}))
  }
  assert.throws(()=>a.d.record(b.proof('region')))
  assert.throws(()=>a.d.record(c.proof('reviewer')))
  assert.throws(()=>a.open({keys:{...keys,region:keys.owner}}))
  assert.throws(()=>a.d.record(a.proof('reviewer',{},scope,a.signers.provider.privateKey)))
  const good=a.proof('owner')
  for(const change of [{controls:[]},{live:true},{extra:'untrusted'},{domain:'other'}]){
    const payload=JSON.stringify({...JSON.parse(good.payload),...change})
    assert.throws(()=>a.d.record(a.signed(payload,a.signers.owner.privateKey)))
  }
  assert.throws(()=>a.d.record({...good,signature:b.proof('owner').signature}))
  assert.equal(a.observe().history.length,0)
  a.submit()
  a.access.read=false
  assert.equal(a.d.status().state,'disabled')
  a.access.review=false
  assert.throws(()=>a.d.record(a.proof('owner',{generation:2})))
  a.access.reconcile=false
  assert.throws(()=>a.d.reconcile())
  assert.equal(a.open({permit:undefined}).status().state,'disabled')
})
test('AW45 replacement requires matching approvals, rejects replay and preserves an audit after revocation',t=>{
  const [a,b]=fixture(t)
  a.submit();b.submit()
  const peer=a.open()
  peer.record(a.proof('owner',{generation:2}))
  assert.deepEqual(a.d.status().missing,['provider','region','reviewer'])
  assert.throws(()=>a.d.record(a.proof('region')))
  a.submit('owner',{generation:2})
  assert.equal(peer.status().state,'synthetic-complete')
  a.d.record(a.proof('owner',{generation:3,decision:'deny'}))
  a.submit('owner',{generation:3})
  assert.equal(peer.status().state,'disabled')
  assert.throws(()=>peer.record(a.proof('owner',{generation:3})))
  peer.revoke()
  assert.equal(a.open().status().state,'revoked')
  assert.throws(()=>a.d.record(a.proof('owner',{generation:4})))
  assert.deepEqual(a.d.reconcile().history,a.observe().history)
  assert.equal(a.observe().revoked,true)
  assert.equal(b.d.status().state,'synthetic-complete')
})
test('AW45 revocation survives clock rollback and restart without changing the time floor',t=>{
  const [a,b]=fixture(t)
  a.submit();b.submit()
  assert.equal(a.d.status().state,'synthetic-complete')
  const peer=a.open()
  a.clock.time=999
  a.d.revoke()
  a.d.close()
  assert.equal(a.observe().revoked,true)
  const db=new DatabaseSync(a.options.file,{readOnly:true})
  try{assert.equal(db.prepare('SELECT high FROM simulation WHERE id=1').get().high,1000)}
  finally{db.close()}
  a.clock.time=1100
  assert.equal(peer.status().state,'revoked')
  peer.close()
  // Restore only the prior archive flag. The independent latch must still win.
  const restore=new DatabaseSync(a.options.file)
  try{restore.exec("UPDATE simulation SET body=json_set(body,'$.revoked',json('false'))")}
  finally{restore.close()}
  const reopened=a.open()
  assert.equal(reopened.status().state,'revoked')
  assert.throws(()=>reopened.record(a.proof('owner',{generation:2})))
  assert.equal(reopened.reconcile().revoked,true)
  assert.equal(reopened.reconcile().history.length,4)
  assert.equal(b.d.status().state,'synthetic-complete')
  const broken=b.open({now:()=>{throw Error('clock offline')}})
  broken.revoke()
  assert.equal(b.open().status().state,'revoked')
})
test('PX02 expiry during access check survives restart, invalid evidence cannot be replayed',t=>{
  const [a,b]=fixture(t)
  a.submit();b.submit(undefined,{expires:5000})
  const late=a.open({permit:()=>{a.clock.time=3000;return true}})
  assert.equal(late.status().state,'disabled')
  a.clock.time=1000
  assert.equal(a.open().status().state,'disabled')
  a.clock.time=3100
  assert.equal(a.d.reconcile().history.length,4)
  assert.equal(b.d.status().state,'synthetic-complete')
  const db=new DatabaseSync(b.options.file)
  try{db.exec("UPDATE simulation SET body=json_set(body,'$.history[0].signature','bad')")}
  finally{db.close()}
  b.clock.time=3100
  assert.throws(()=>b.d.reconcile())
  assert.equal(b.d.status().state,'disabled')
})
