import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {openResearch,experiment} from '../packages/research/index.ts'

function fixture(){
  const docs=new Map([
    ['scan',{revision:1,pages:['SAR 0.10\nSAR 0.20','SAR 2?.50']}],
    ['north',{revision:1,pages:['2026-02-03 SAR 40.50']}],
    ['south',{revision:2,pages:['2026-02-04 SAR 41.75']}],
    ['west',{revision:3,pages:['2026-02-04 USD 10.00']}],
    ['bad',{revision:1,pages:[{}]}]
  ])
  let allowed=true
  const owner=openResearch({workspace:'demo',profile:'alice',generation:()=>1,authorize:()=>allowed,source:id=>docs.get(id)??null})
  return {owner,docs,revoke(){allowed=false}}
}
const target=(claim,source,page=1,line=1)=>({claim,source,page,line})
const quote={question:'Compare current quotes',year:2026,targets:[target('price','north'),target('price','south'),
  target('price','west'),target('missing','north',3),target('missing','gone'),target('invalid','bad')]}
const scan={question:'Invoice <review>',targets:[target('a','scan'),target('b','scan',1,2),target('c','scan',2)]}
test('AW23 locator hashes the complete UTF-8 page and signed zero survives JSON handoff',()=>{
  const {owner,docs}=fixture()
  const page='SAR -0.00\r\nSAR -1.25\r\nملاحظة "أ"'
  docs.set('scan',{revision:2,pages:[page]})
  const plan={...scan,targets:scan.targets.slice(0,2)}
  const {bundle}=owner.export(plan)
  const expected=createHash('sha256').update(Buffer.from(page,'utf8')).digest('hex')
  assert.deepEqual(bundle.spans.map(s=>s.locator.page_sha256),[expected,expected])
  assert.equal(bundle.spans[0].quote,'SAR -0.00')
  assert.deepEqual(bundle.spans.map(s=>s.minor),[0,-125])
  assert.deepEqual(bundle.subtotals,[{unit:'SAR',minor:-125}])
  assert.deepEqual(owner.reopen(plan,JSON.parse(JSON.stringify(bundle))),bundle)
})
test('PI09 a later lookup cannot release earlier erased, revised or overwritten evidence',()=>{
  for(const mutate of [docs=>docs.delete('north'),docs=>docs.get('north').revision++,
    docs=>docs.get('north').pages[0]='2026-02-03 SAR 900']){
    const {docs}=fixture()
    const owner=openResearch({workspace:'demo',profile:'alice',generation:()=>1,authorize:()=>true,source:id=>{
      if(id==='south')mutate(docs)
      return docs.get(id)
    }})
    assert.throws(()=>owner.export(quote),/Research unavailable/)
  }
})
test('PI09 erasure during the last verification pass blocks every release path',()=>{
  for(const operation of ['build','reopen','export']){
    const {docs}=fixture()
    let version=1,reads=0
    const owner=openResearch({workspace:'demo',profile:'alice',generation:()=>version,authorize:()=>true,
      source:id=>{
        if(id==='south'&&++reads===2){docs.delete('north');version++}
        return docs.get(id)
      }})
    const plan={question:'Total',targets:[target('n','north'),target('s','south')]}
    const prior=fixture().owner.build(plan)
    assert.throws(()=>owner[operation](plan,prior),/Research unavailable/)
    assert.equal(reads,2)
    const rebuilt=owner.build(plan)
    assert.deepEqual(rebuilt.spans.map(s=>s.source),['south'])
    assert.deepEqual(rebuilt.subtotals,[{unit:'SAR',minor:4175}])
  }
})
test('PI09 stale handoff stays invalid after restoring identical bytes and revision',()=>{
  const {docs}=fixture()
  let version=1
  const access={workspace:'demo',profile:'alice',source:id=>docs.get(id),authorize:()=>true}
  for(const generation of [undefined,()=>-1,()=>NaN,()=>Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>openResearch({...access,generation}).build(scan),/Research unavailable/)
  const owner=openResearch({...access,generation:()=>version})
  const prior=owner.build(scan)
  const backup=docs.get('scan')
  docs.delete('scan')
  version++
  assert.equal(owner.build(scan).spans.length,0)
  docs.set('scan',backup)
  version++
  assert.throws(()=>owner.reopen(scan,prior),/Research unavailable/)
  assert.notEqual(owner.build(scan).digest,prior.digest)
})
test('T06 AW23 preserves contradictory prices, dated units and missing references',()=>{
  const {owner}=fixture()
  const b=owner.build(quote)
  assert.deepEqual(b.spans.map(s=>[s.date,s.unit,s.minor]),[
    ['2026-02-03','SAR',4050],['2026-02-04','SAR',4175],['2026-02-04','USD',1000]])
  assert.deepEqual(b.omissions.map(o=>o.reason),['missing page','missing source','malformed page'])
  assert.equal(b.contradictions.length,1)
  assert.equal(b.exchange,'unresolved')
  assert.deepEqual(b.subtotals,[])
  assert.equal(b.verification,'needs_review')
  assert.ok(b.omissions.every(o=>!o.citation))
  assert.throws(()=>owner.build({...quote,targets:Array(65).fill(quote.targets[0])}))
})
test('T06 expired, undated and invalid dates cannot substantiate a current comparison',()=>{
  const {owner,docs}=fixture()
  docs.set('north',{revision:2,pages:['2025-02-03 USD 5']})
  docs.set('south',{revision:3,pages:['2026-02-30 SAR 1']})
  docs.set('west',{revision:4,pages:['EUR 1']})
  const b=owner.build(quote)
  assert.deepEqual(b.spans,[])
  assert.deepEqual(b.omissions.slice(0,3).map(o=>o.reason),['outside requested year','invalid date','missing verified date'])
  assert.deepEqual(b.subtotals,[])
})
test('T16 AW23 independent workbook and slide reopen links exact cents, flagged digit and safe edits',t=>{
  const root=mkdtempSync(join(tmpdir(),'w23-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const {owner}=fixture()
  const plan={...scan,targets:[...scan.targets,scan.targets[0]],edits:[{claim:'a',text:'=1+2 <script> & revised'}]}
  const {bundle,workbook,slides}=owner.export(plan)
  assert.equal(bundle.spans.length,3)
  assert.deepEqual(bundle.subtotals,[{unit:'SAR',minor:30}])
  assert.equal(bundle.spans[2].minor,null)
  assert.equal(bundle.verification,'needs_review')
  writeFileSync(join(root,'invoice.xml'),workbook)
  writeFileSync(join(root,'slides.html'),slides)
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import {readFileSync} from 'node:fs'
    const table=readFileSync('invoice.xml','utf8'),slides=readFileSync('slides.html','utf8')
    const rows=Array.from(table.matchAll(/<Row>(.*?)<\\/Row>/gs),m=>Array.from(m[1].matchAll(/<Data [^>]+>(.*?)<\\/Data>/gs),d=>d[1]))
    console.log(JSON.stringify({rows,links:Array.from(slides.matchAll(/href="#(cite-[a-f0-9]+)"/g),m=>m[1]),
      order:Array.from(slides.matchAll(/<h2[^>]*>(.*?)<\\/h2>/g),m=>m[1])}))
  `],{cwd:root,encoding:'utf8',windowsHide:true})
  assert.equal(child.status,0,child.stderr)
  const {rows,links,order}=JSON.parse(child.stdout)
  assert.deepEqual(rows.slice(1,4).map(r=>r[0]),['a','b','c'])
  assert.deepEqual(rows.slice(1,4).map(r=>r[2]),['10','20','Unknown'])
  assert.equal(Number(rows[1][2])+Number(rows[2][2]),Number(rows[4][2]))
  assert.deepEqual(links,bundle.spans.map(s=>s.citation))
  assert.deepEqual(order.slice(0,3),['a','b','c'])
  for(const s of bundle.spans){
    assert.ok(workbook.includes(s.citation))
    assert.ok(slides.includes('id="'+s.citation+'"'))
    assert.ok(slides.includes('page '+s.page))
  }
  for(const body of [workbook,slides]){
    assert.match(body,/=1\+2 &lt;script&gt; &amp; revised/)
    assert.doesNotMatch(body,/ss:Formula|<script>/)
    assert.match(body,/Unknown/)
    assert.match(body,/Verified subtotal/)
  }
  assert.equal(readFileSync(join(root,'invoice.xml'),'utf8'),owner.export(plan).workbook)
})
test('PB04 PI09 current authority rejects a stale handoff and erased backup, preserves annotations on correction',()=>{
  const {owner,docs,revoke}=fixture()
  const plan={...scan,edits:[{claim:'a',text:'review on Friday'}]}
  const old=owner.build(plan)
  assert.equal(old.role,'Researcher')
  assert.equal(old.profile,'alice')
  assert.equal(owner.reopen(plan,old).digest,old.digest)
  const mutated=structuredClone(old)
  mutated.spans[0].quote='SAR 900'
  assert.throws(()=>owner.reopen(plan,mutated))
  docs.get('scan').pages[0]='SAR 0.30\nSAR 0.20'
  assert.throws(()=>owner.reopen(plan,old))
  docs.get('scan').pages[0]='SAR 0.10\nSAR 0.20'
  const other=openResearch({workspace:'demo',profile:'bob',generation:()=>1,authorize:()=>true,source:id=>docs.get(id)})
  assert.throws(()=>other.reopen(plan,old))
  docs.set('scan',{revision:2,pages:['SAR 0.15\nSAR 0.20','SAR 2?.50']})
  assert.throws(()=>owner.reopen(plan,old))
  const corrected=owner.export(plan)
  assert.ok(corrected.slides.includes('SAR 0.15')&&corrected.workbook.includes('review on Friday'))
  docs.delete('scan')
  assert.throws(()=>owner.reopen(plan,corrected.bundle))
  assert.equal(owner.build(plan).spans.length,0)
  assert.doesNotMatch(owner.export(plan).slides,/SAR 0\.15|cite-/)
  revoke()
  assert.throws(()=>owner.export(plan))
})
test('PK04 PK05 frozen score rejects metric drift and reproduces an improvement without publishing',async()=>{
  const {owner}=fixture()
  const evidence=owner.build(scan).digest
  const run=()=>experiment({baseline:'base',candidates:['drift','clear','over'],limit:2,direction:'max',
    metric:'accuracy',evaluate:async id=>({metric:id==='drift'?'changed':'accuracy',score:id==='base'?1:2,evidence,gatesPassed:true})})
  const result=await run()
  assert.deepEqual(result,await run())
  assert.deepEqual(result.trials.map(t=>t.decision),['baseline','invalid','keep'])
  assert.equal(result.winner.id,'clear')
  assert.equal(result.promotion,'human-review-required')
})
