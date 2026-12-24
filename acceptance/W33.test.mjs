import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,hash,verify,sign} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {generate,connectorKit,operationIndex} from '../packages/connector-kit/index.ts'
import {invoiceSource,verifySource,sourceUri} from '../packages/mcp/sources.mjs'

const name='sample-invoices',account='east',profile='office'
const key=()=>generateKeyPairSync('ed25519')
const uri=sourceUri('report-01')
function setup(t){
  const publisher=key(),reviewer=key(),directory=mkdtempSync(join(tmpdir(),'ze-kit-'))
  const path=join(directory,'kit.sqlite')
  const clock={now:1000,allowed:true}
  const opened=[]
  const open=(overrides={})=>{
    const instance=connectorKit({path,name,profile,account,publisher:publisher.publicKey,reviewer:reviewer.privateKey,
    now:()=>clock.now,permit:(owner,id,resource)=>clock.allowed&&owner===profile&&id===account&&resource!==sourceUri('report-03'),
      ...overrides})
    opened.push(instance)
    return instance
  }
  let kit=open()
  t.after(()=>{for(const instance of opened)instance.close();rmSync(directory,{recursive:true,force:true,maxRetries:5})})
  const release=(version='1.0.0',ids=['report-01'],issuer=publisher)=>generate(name,version,ids.map(id=>invoiceSource(sourceUri(id))),issuer.privateKey)
  const first=release()
  const install=()=>kit.install(kit.inspect(first))
  return {kit,clock,release,first,install,publisher,reviewer,open,directory,reopen(){kit.close();kit=open();return kit}}
}

test('AW33 PF07 offline custom resource, independent W13 readback, access loss and removal',t=>{
  const f=setup(t),{kit,first}=f
  assert.equal(hash('sha256',first.body),first.digest)
  assert.ok(verify(null,Buffer.from(first.body),f.publisher.publicKey,Buffer.from(first.signature,'base64')))
  assert.throws(()=>kit.read(first.digest,uri))
  const receipt=f.install()
  assert.ok(verify(null,Buffer.from(receipt.body),f.reviewer.publicKey,Buffer.from(receipt.signature,'base64')))
  assert.equal(JSON.parse(receipt.body).digest,first.digest)
  assert.equal(verifySource(uri,kit.read(first.digest,uri)).fixture,'report-01')
  assert.deepEqual(kit.search('report'),[uri])
  f.clock.allowed=false
  assert.deepEqual(kit.search('report'),[])
  assert.throws(()=>kit.read(first.digest,uri))
  f.clock.allowed=true
  const next=f.reopen()
  assert.equal(verifySource(uri,next.read(first.digest,uri)).fixture,'report-01')
  next.remove()
  assert.equal(next.status(),'removed')
  assert.throws(()=>next.read(first.digest,uri))
  assert.throws(()=>f.reopen().inspect(first))
})

test('AW33 PF29 publisher switch, missing digest, mutation and deleted registry rows fence old reviews',t=>{
  const f=setup(t),{kit,first}=f
  f.install()
  const v2=f.release('2.0.0',['report-01','report-02'])
  for(const invalid of [{...v2,digest:undefined},f.release('2.0.0',['report-01'],key()),
    {...v2,body:first.body},{...v2,signature:first.signature}]){
    const pending=kit.inspect(v2)
    assert.throws(()=>kit.inspect(invalid))
    assert.equal(kit.status(),'quarantined')
    assert.throws(()=>kit.install(pending))
    assert.throws(()=>kit.read(first.digest,uri))
  }
  const pending=kit.inspect(v2)
  kit.importDeletion({profile,account,name,version:'2.0.0',status:'deleted'})
  assert.throws(()=>kit.install(pending))
  assert.throws(()=>f.reopen().inspect(v2))
})

test('AW33 unrelated tombstones preserve installed releases and quarantine permits removal',t=>{
  const f=setup(t)
  f.install()
  const next=f.release('2.0.0')
  f.kit.install(f.kit.inspect(next))
  f.kit.importDeletion({profile,account,name,version:'1.0.0',status:'deleted'})
  assert.equal(f.kit.status(),'installed')
  f.kit.withdraw(f.first.digest)
  const kit=f.reopen()
  assert.equal(verifySource(uri,kit.read(next.digest,uri)).fixture,'report-01')
  assert.throws(()=>kit.inspect(f.release('3.0.0',['report-01'],key())))
  assert.equal(kit.status(),'quarantined')
  kit.remove()
  assert.equal(kit.status(),'removed')
  assert.throws(()=>f.reopen().inspect(next))
})

test('PF07 scoped source census, separate same-label profiles and persistent revocation',t=>{
  const f=setup(t)
  const main=f.install()
  const alternate=f.open({profile:'home',path:join(f.directory,'home.sqlite'),
    permit:(owner,id,resource)=>owner==='home'&&id===account&&resource===uri})
  const ticket=alternate.inspect(f.first)
  assert.throws(()=>f.kit.install(ticket))
  const other=alternate.install(ticket)
  assert.notEqual(main.signature,other.signature)
  const event={profile,account,name,version:'1.0.0',status:'deleted'}
  assert.throws(()=>alternate.importDeletion(event))
  const west=f.open({account:'west',path:join(f.directory,'west.sqlite'),
    permit:(owner,id,resource)=>owner===profile&&id==='west'&&resource===uri})
  const changed=f.release('2.0.0',['report-01','report-02'])
  const westTicket=west.inspect(changed)
  assert.throws(()=>f.kit.install(westTicket))
  west.install(westTicket)
  assert.throws(()=>west.importDeletion(event))
  assert.throws(()=>west.read(f.first.digest,uri))
  assert.throws(()=>west.read(changed.digest,sourceUri('report-02')))
  assert.deepEqual(west.search('report'),[uri])
  f.kit.importDeletion(event)
  const restored=f.reopen()
  assert.equal(restored.status(),'deleted')
  assert.throws(()=>restored.read(f.first.digest,uri))
  assert.throws(()=>restored.inspect(f.first))
  assert.equal(verifySource(uri,alternate.read(f.first.digest,uri)).fixture,'report-01')
  assert.equal(verifySource(uri,west.read(changed.digest,uri)).fixture,'report-01')
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8').split(/\r?\n/)
  const plan='../docs/zebot/master-plan-v2/'
  const feature=read(plan+'FEATURE-MATRIX.csv').find(line=>line.startsWith('F07,'))
  const units=feature.split(',').at(-4).split('|')
  const matrix=read(plan+'COPY-FIRST-MATRIX.csv')
  const notes=read('../packages/connector-kit/README.md')
  const census=units.map(unit=>{
    const row=matrix.find(line=>line.startsWith(unit+','))?.split(',')
    const present=row&&notes.some(line=>line.startsWith('| '+unit+' |')&&line.includes(row[5]))
    return {unit,source:row?.[1],pin:present?'matched':'missing',live:'unavailable offline'}
  })
  t.diagnostic(JSON.stringify({census,fixturePasses:1,live:0}))
  assert.deepEqual(units,['C44','C58','C59','C60','C69'])
  assert.ok(census.every(row=>row.pin==='matched'))
  restored.close()
  for(const identity of [{profile:'home'},{account:'west'},{reviewer:key().privateKey},{publisher:key().publicKey}])
    assert.throws(()=>f.open(identity))
})

test('PF28 version-bound review, permission delta, no downgrade and explicit digest withdrawal',t=>{
  const f=setup(t),{kit,first}=f
  f.install()
  const v2=f.release('1.10.0',['report-02','report-03'])
  const preview=kit.inspect(v2)
  assert.deepEqual(preview.added,[sourceUri('report-02'),sourceUri('report-03')])
  assert.deepEqual(preview.removed,[uri])
  assert.throws(()=>kit.install({...preview}))
  assert.throws(()=>kit.read(v2.digest,sourceUri('report-02')))
  kit.install(preview)
  assert.throws(()=>kit.install(preview))
  assert.deepEqual(kit.search('report'),[sourceUri('report-02')])
  assert.throws(()=>kit.read(first.digest,uri))
  assert.throws(()=>kit.read(v2.digest,sourceUri('report-03')))
  assert.throws(()=>kit.inspect(f.release('1.9.0')))
  assert.throws(()=>kit.inspect(f.release('1.10.0')))
  kit.withdraw(v2.digest)
  assert.throws(()=>f.reopen().inspect(v2))
})

test('PF28 restored permissions are additions after deletion, removal or withdrawal',t=>{
  for(const status of ['deleted','removed','withdrawn']){
    const f=setup(t)
    f.install()
    const next=f.release('2.0.0')
    const prior=f.kit.inspect(next)
    assert.deepEqual(prior.added,[])
    if(status==='deleted')f.kit.importDeletion({profile,account,name,version:'1.0.0',status})
    else if(status==='removed')f.kit.remove()
    else f.kit.withdraw(f.first.digest)
    assert.throws(()=>f.kit.install(prior))
    const reopened=f.reopen()
    assert.equal(reopened.status(),status)
    const ticket=reopened.inspect(next)
    assert.deepEqual(ticket.added,[uri])
    assert.deepEqual(ticket.removed,[])
    assert.throws(()=>reopened.read(next.digest,uri))
    reopened.install(ticket)
    assert.equal(verifySource(uri,reopened.read(next.digest,uri)).fixture,'report-01')
    assert.throws(()=>reopened.read(f.first.digest,uri))
  }
})

test('PF32 isolated data-only adapter rejects signed executable fields, oversized payloads, quota bypass and clock rewind',t=>{
  const f=setup(t),{kit,first}=f
  const body=JSON.stringify({...JSON.parse(first.body),command:'not-permitted'})
  assert.throws(()=>kit.inspect({body,digest:hash('sha256',body),
    signature:sign(null,Buffer.from(body),f.publisher.privateKey).toString('base64')}))
  assert.throws(()=>generate(name,'1.0.0',[{uri,mimeType:'application/json',text:' '.repeat(70000)}],f.publisher.privateKey))
  f.install()
  for(let i=0;i<4;i++){
    f.clock.now+=100
    kit.read(first.digest,uri)
  }
  assert.throws(()=>kit.read(first.digest,uri),/limit/)
  assert.throws(()=>f.reopen().read(first.digest,uri),/limit/)
  f.clock.now+=1000
  const next=f.reopen()
  assert.equal(verifySource(uri,next.read(first.digest,uri)).fixture,'report-01')
  f.clock.now--
  assert.throws(()=>next.read(first.digest,uri))
})

test('PF31 P4 250k synthetic operation versions return the first 20 permitted matches without exposing blocked entries',t=>{
  const rows=Array.from({length:250000},(_,i)=>'invoice/'+String(i).padStart(6,'0'))
  const start=performance.now()
  let allowed=true
  const find=operationIndex(rows,id=>allowed&&Number(id.slice(-1))%2===0)
  const expected=rows.slice(210000,210040).filter((_,i)=>i%2===0)
  assert.deepEqual(find('invoice/21'),expected)
  const cold=performance.now()-start
  const samples=[]
  for(let i=0;i<100;i++){
    const before=performance.now()
    const result=find('invoice/21')
    samples.push(performance.now()-before)
    assert.deepEqual(result,expected)
  }
  allowed=false
  assert.deepEqual(find('invoice/21'),[])
  const warm=samples.toSorted((a,b)=>a-b)[94]
  t.diagnostic(JSON.stringify({rows:rows.length,coldMs:cold,warmP95ms:warm,warmQueriesMs:samples,live:0}))
  assert.ok(cold<=750&&warm<=150)
})
