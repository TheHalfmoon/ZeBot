// Standalone local library profile. Run with node acceptance/W12.p3.mjs.
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir,platform,release} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {Memory} from '../packages/memory/index.ts'
import {factCodec} from '../packages/memory/seal.ts'

const count=100_000, audiences=1000, events=100
const root=mkdtempSync(join(tmpdir(),'w12-scale-'))
const file=join(root,'facts'),ledger=join(root,'ledger')
const key=randomBytes(32), workspace='fixture'
let now=1
const open=()=>new Memory({profile:'synthetic',file,ledger,now:()=>now++,active:()=>true,
  source:()=>undefined,codec:factCodec(key,workspace)})
const actor=i=>({workspace,subject:'member'+i})
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0')
// Bulk load sealed rows in one transaction. Every audience has an identical
// set of search terms, so missing the scope filter breaks the result oracle.
function seed(){
  open().close()
  const db=new DatabaseSync(file),codec=factCodec(key,workspace)
  try{
    db.prepare('ATTACH DATABASE ? AS guard').run(ledger)
    db.exec('BEGIN IMMEDIATE')
    const insert=db.prepare('INSERT INTO facts VALUES(?,1,?)')
    const guard=db.prepare('INSERT INTO guard.head VALUES(?,1,?,?)')
    for(let i=0;i<count;i++){
      const owner=actor(i%audiences),page=Math.floor(i/audiences)+1
      const row={id:id(i),rev:1,...owner,source:'synthetic',page,text:'Preference '+page+'.',
        kind:'preference',expires:1_000_000,consent:true,readers:[owner.subject],offset:0}
      const sealed=codec.seal(row.id,1,JSON.stringify(row))
      insert.run(row.id,sealed)
      guard.run(row.id,createHash('sha256').update(sealed).digest('hex'),row.expires)
    }
    db.exec('COMMIT')
  }finally{codec.close();db.close()}
}
function measure(samples,limit){
  const sorted=[...samples].sort((a,b)=>a-b)
  const p95=sorted[Math.ceil(.95*samples.length)-1]
  return {min:sorted[0],median:(sorted[49]+sorted[50])/2,p95,peak:sorted.at(-1),
    limit,passed:p95<=limit,samples}
}
let store
try{
  seed()
  const start=performance.now()
  store=open()
  const opened=performance.now()
  assert.deepEqual(store.export(actor(audiences)),[])
  const ready=performance.now()
  const samples={search:[],retrieval:[]}
  let state=712
  const random=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)>>>8)%n
  const cases=Array.from({length:events},()=>['search','retrieval']).flat()
  for(let i=cases.length-1;i>0;i--){
    const j=random(i+1)
    ;[cases[i],cases[j]]=[cases[j],cases[i]]
  }
  for(const kind of cases){
    const member=random(audiences),target=actor(member),page=random(count/audiences)+1
    const query='Preference '+page+'.'
    const before=performance.now()
    const records=kind==='search'?store.search(target,query):store.export(target)
    samples[kind].push(performance.now()-before)
    assert.deepEqual(records.map(r=>r.id),kind==='search'?[id((page-1)*audiences+member)]:
      Array.from({length:count/audiences},(_,i)=>id(i*audiences+member)))
  }
  const report={profile:'W12 P3 warm synthetic local library, sealed facts, separate ledger, no external anchor',
    platform:platform(),release:release(),node:process.version,count,audiences,events,seed:712,
    units:'ms',open:opened-start,firstRead:ready-opened,
    search:measure(samples.search,150),retrieval:measure(samples.retrieval,200)}
  const path=join(tmpdir(),'W12-P3-'+Date.now()+'.json')
  writeFileSync(path,JSON.stringify(report,null,2),{flag:'wx'})
  console.log(path)
  console.log(JSON.stringify(report,(k,v)=>k==='samples'?undefined:v))
  assert.ok(report.search.passed&&report.retrieval.passed)
}finally{
  store?.close()
  key.fill(0)
  rmSync(root,{recursive:true,force:true,maxRetries:4})
}
