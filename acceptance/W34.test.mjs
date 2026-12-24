import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generate,connectorKit} from '../packages/connector-kit/index.ts'
import {inventory,openPack,resource,summarize,operationIndex} from '../tools/packs/index.ts'

const {records,links,families,direct,directory}=inventory()
const linear='I00001'
const examples=['I02585',linear,'I04624','I08571','FP-62f0ad6e3042','I22310']
function operation(id,action='list'){
  return {id,contract:records.get(id).contract,action,required:[],scopes:[action]}
}
function fixture(t,account='work'){
  const root=mkdtempSync(join(tmpdir(),'packs-'))
  const file=join(root,'owner.sqlite')
  const scope={account,profile:account+'-profile',subject:'alex-'+account,organization:account+'-org'}
  const owner={scope,connected:true,digest:'',generation:1,clock:1000,allowed:true,label:'Alex'}
  const publisher=generateKeyPairSync('ed25519'),reviewer=generateKeyPairSync('ed25519')
  const now=()=>owner.clock
  const kit=connectorKit({name:'packs',account,profile:scope.profile,path:join(root,'kit.sqlite'),
    publisher:publisher.publicKey,reviewer:reviewer.privateKey,now,
    permit:(p,a,uri)=>owner.allowed&&p===scope.profile&&a===account&&uri===resource})
  const open=()=>openPack({file,scope,records,kit,current:()=>({...owner}),now})
  let pack=open()
  t.after(()=>{pack.close();kit.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  function publish(version,operations,key=publisher.privateKey,identity=scope){
    const release=generate('packs',version+'.0.0',[{uri:resource,mimeType:'application/json',
      text:JSON.stringify({scope:identity,version,operations})}],key)
    kit.install(kit.inspect(release))
    owner.digest=release.digest
    owner.clock+=1000
    owner.generation++
  }
  function inspect(){
    pack.close()
    const db=new DatabaseSync(file,{readOnly:true})
    try{return {sink:db.prepare('SELECT * FROM sink').all(),versions:db.prepare('SELECT version FROM snapshots ORDER BY version').all().map(r=>r.version)}}
    finally{db.close()}
  }
  return {get pack(){return pack},publish,owner,inspect,kit,reopen(){pack.close();pack=open()}}
}

test('AW34 PF01–05 PF08 reconcile all frozen origins on two principals, with separate synthetic probes',t=>{
  assert.equal(records.size,22446+6766)
  assert.equal(families.OC.kinds.endpoint,768)
  assert.equal(families.R072.kinds['instance-MCP'],95)
  assert.equal(direct.filter(r=>r.kind==='tool').length,158)
  assert.equal(directory.length,2573)
  assert.equal(links.length,8)
  assert.equal(links.find(l=>l.fp==='FP-34299020b2c9').inventory,linear)
  assert.deepEqual(examples.map(id=>records.get(id).origin),['OC','R022','R072','R001','Composio','ZB'])
  for(const account of ['work','personal']){
    const f=fixture(t,account)
    f.publish(1,[...examples.map(id=>operation(id)),operation('I00012','discovery'),
      {...operation('I00003'),contract:'0'.repeat(64)},{...operation(linear),id:'unknown'}])
    f.pack.refresh()
    const matrix=f.pack.matrix()
    assert.deepEqual(matrix.cells.map(r=>r.id),[...records.keys()])
    assert.equal(matrix.cells.filter(r=>r.origin==='Nod').length,894)
    assert.equal(matrix.cells.filter(r=>r.origin==='Composio').length,3806)
    assert.equal(matrix.cells.filter(r=>r.reason==='synthetic declaration').length,6)
    assert.equal(matrix.cells.find(r=>r.id==='I00003').reason,'drifted')
    assert.deepEqual(matrix.unmatched,['unknown'])
    assert.equal(matrix.live+matrix.sandbox,0)
    assert.throws(()=>f.pack.approve('I00003','list'))
    assert.throws(()=>f.pack.approve('I00012','list'))
    for(const id of examples){
      f.owner.clock+=1000
      const ticket=f.pack.approve(id,'list')
      assert.equal(f.pack.page(ticket,null,()=>account+'-'+id).value,account+'-'+id)
    }
    f.owner.connected=false
    for(const id of examples)assert.throws(()=>f.pack.approve(id,'list'))
    assert.ok(f.pack.matrix().cells.every(r=>r.reason==='disconnected'))
  }
})

test('T08 Q21 R04 X08 equal labels, revoked response, repeated cursor and swapped subject',t=>{
  const a=fixture(t),b=fixture(t,'personal')
  for(const f of [a,b]){f.publish(1,[operation(linear)]);f.pack.refresh()}
  assert.equal(a.owner.label,b.owner.label)
  const [work]=a.pack.search('list my issues'),[personal]=b.pack.search('list my issues')
  assert.notEqual(work.binding,personal.binding)
  assert.notEqual(work.organization,personal.organization)
  const g=a.pack.approve(linear,'list')
  const page=a.pack.page(g,null,()=>'work1')
  assert.throws(()=>b.pack.page(g,page.next,()=>'wrong'))
  assert.throws(()=>a.pack.page(g,page.next,()=>{a.owner.connected=false;return 'private'}))
  assert.throws(()=>a.pack.search('list'))
  a.owner.connected=true
  a.owner.generation++
  a.pack.refresh()
  assert.throws(()=>a.pack.page(g,page.next,()=>'replayed'))
  const p=b.pack.approve(linear,'list')
  const next=b.pack.page(p,null,()=>'personal1').next
  assert.throws(()=>b.pack.page(p,null,()=>'duplicate'))
  assert.equal(b.pack.page(p,next,()=>'personal2').value,'personal2')
  assert.throws(()=>b.pack.page(p,next,()=>'duplicate'))
  a.owner.scope={...a.owner.scope,subject:'alex-personal'}
  assert.throws(()=>a.pack.search('list'))
})

test('T08 W33 permission loss during lookup retires the page and all prior grants',t=>{
  const f=fixture(t)
  f.publish(1,[operation(linear)])
  f.pack.refresh()
  const g=f.pack.approve(linear,'list')
  assert.throws(()=>f.pack.page(g,null,()=>{f.owner.allowed=false;return 'discard'}))
  f.owner.allowed=true
  assert.throws(()=>f.pack.search('issues'))
  f.pack.refresh()
  assert.throws(()=>f.pack.page(g,null,()=>'replay'))
})

test('T08 X08 offline receipt requires the original current account and subject',t=>{
  const f=fixture(t)
  f.publish(1,[operation(linear,'draft')])
  f.pack.refresh()
  const ticket=f.pack.approve(linear,'draft','once')
  assert.equal(f.pack.callback(ticket,'once').committed,true)
  const original=f.owner.scope
  f.owner.connected=false
  f.reopen()
  for(const key of ['subject','account','profile','organization']){
    f.owner.scope={...original,[key]:'different'}
    assert.throws(()=>f.pack.receipt('once'),/Pack unavailable/)
    assert.throws(()=>f.pack.receipt('unknown'),/Pack unavailable/)
  }
  f.owner.scope=original
  assert.equal(f.pack.receipt('once').binding,ticket.binding)
  assert.equal(f.pack.receipt('unknown'),null)
})

for(const action of ['draft','event'])test('T09 AW34 Q22 Q23 '+action+' lost acknowledgement, schema drift and reviewed rollback',t=>{
  const f=fixture(t)
  const v1=operation(linear,action)
  f.publish(1,[v1]);f.pack.refresh()
  const ticket=f.pack.approve(linear,action,'once')
  assert.throws(()=>f.pack.callback(ticket,'other'))
  f.pack.callback(ticket,'once') // lose return value after durable receiver commit
  assert.throws(()=>f.pack.callback(ticket,'once'))
  f.reopen()
  assert.deepEqual(f.pack.receipt('once'),{binding:ticket.binding,operation:linear,release:ticket.release,
    at:2000,scope:'local fixture',upstreamRevocation:'unverified'})
  f.owner.clock+=1000
  f.pack.refresh()
  const replay=f.pack.approve(linear,action,'once')
  assert.equal(f.pack.callback(replay,'once').committed,false)
  const stale=f.pack.approve(linear,action,'late')
  f.publish(2,[{...v1,required:['destination'],scopes:[action,'external']}])
  assert.throws(()=>f.pack.callback(stale,'late'))
  const change=f.pack.refresh()
  assert.deepEqual(change.before.operations,[v1])
  assert.deepEqual(change.after.operations[0].required,['destination'])
  assert.equal(f.pack.matrix().cells[0].reason,'unsupported scope or arguments')
  assert.throws(()=>f.pack.approve(linear,action,'late'))
  f.pack.disconnect()
  f.publish(3,[v1]);f.pack.refresh()
  assert.throws(()=>f.pack.callback(stale,'late'))
  assert.notEqual(f.pack.approve(linear,action,'late'),stale)
  const {sink,versions}=f.inspect()
  assert.deepEqual(versions,[1,2,3])
  assert.equal(sink.length,1)
  assert.equal(sink[0].binding,ticket.binding)
  assert.equal(sink[0].event,'once')
  assert.equal(sink[0].release,ticket.release)
})

test('PF33 Q24 reviewed index, discovery only, receiver limits and publisher quarantine',t=>{
  const f=fixture(t)
  const ids=Array.from({length:250000},(_,i)=>'local-'+i)
  const start=performance.now()
  const find=operationIndex(ids,()=>f.owner.allowed)
  assert.equal(find('local-24').length,20)
  const coldMs=performance.now()-start
  const samples=Array.from({length:100},(_,i)=>{
    const prefix='local-'+(100+i)
    const before=performance.now()
    const result=find(prefix)
    const elapsed=performance.now()-before
    assert.equal(result.length,20)
    assert.ok(result.every(id=>id.startsWith(prefix)))
    return elapsed
  }).sort((a,b)=>a-b)
  t.diagnostic(JSON.stringify({coldMs,warmP95Ms:samples[94],versions:ids.length,scope:'local synthetic metadata'}))
  assert.deepEqual(find('local-249999'),['local-249999'])
  f.owner.allowed=false
  assert.deepEqual(find('local-249999'),[])
  f.owner.allowed=true
  f.publish(1,[operation(linear),operation('I00012','discovery')])
  f.pack.refresh()
  assert.equal(f.pack.matrix().cells.find(r=>r.id==='I00012').reason,'discovery only')
  assert.throws(()=>f.pack.approve('I00012','discovery'))
  for(let i=0;i<3;i++)f.pack.page(f.pack.approve(linear,'list'),null,()=>'local')
  assert.throws(()=>f.pack.page(f.pack.approve(linear,'list'),null,()=>''),/limit/)
  f.owner.clock+=1000
  f.pack.refresh()
  assert.throws(()=>f.publish(2,[operation(linear)],generateKeyPairSync('ed25519').privateKey))
  assert.equal(f.kit.status(),'quarantined')
  assert.throws(()=>f.pack.search('list'))
})

test('PF39–42 signed scope and two aliases leave one fixture proof, zero live and sandbox',t=>{
  const f=fixture(t)
  f.publish(1,[operation(linear)]);f.pack.refresh()
  const g=f.pack.approve(linear,'list')
  assert.equal(f.pack.page(g,null,()=>'sentinel').value,'sentinel')
  assert.throws(()=>f.pack.page({...g},null,()=>'forged'))
  const result=summarize(['alias1','alias2'].map(id=>({id,service:'local',operation:'list',version:'1',
    binding:g.binding,levels:['fixture']})))
  assert.equal(result.rows,2)
  assert.equal(result.operations,1)
  assert.equal(result.fixture,1)
  assert.equal(result.live+result.sandbox+result.implemented,0)
})

test('W34 P4 cold index and warm authorized top twenty across 250k versions',t=>{
  const ids=Array.from({length:250000},(_,i)=>'local-'+i)
  const cold=[],warm=[]
  for(let i=0;i<100;i++){
    const prefix='local-'+(100+i)
    let active=true
    const start=performance.now()
    const find=operationIndex(ids,()=>active)
    const first=find(prefix)
    cold.push(performance.now()-start)
    const then=performance.now()
    const next=find(prefix)
    warm.push(performance.now()-then)
    assert.equal(first.length,20)
    assert.deepEqual(next,first)
    active=false
    assert.deepEqual(find(prefix),[])
  }
  for(const [path,samples] of Object.entries({cold,warm})){
    samples.sort((a,b)=>a-b)
    t.diagnostic(JSON.stringify({order:'W34',path,cost:0,p50:samples[49],p95:samples[94],samples}))
  }
})
