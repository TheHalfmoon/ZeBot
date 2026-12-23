import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import '../packages/report/calculate.js'
import '../packages/report/verify.js'
const {compute,claims,inspect}=globalThis.zeVerify
const original=JSON.parse(readFileSync(new URL('../docs/zebot/execution/desktop-0137/chat-reopen.json',import.meta.url),'utf8'))
const {task,answer}=original.events.find(e=>e.step==='council results')
test('Ze Verify keeps the independent invoice total through the recorded $340 failure',()=>{
  const check=inspect(task,answer)
  assert.equal(check.result.value,'42')
  assert.equal(check.result.unit,'units')
  assert.equal(check.result.memo,'45')
  for(const issue of ['conflict','format','extra','unit'])assert.ok(check.issues.includes(issue),issue)
  for(const proposal of ['42 is correct. Then $340','87, 87, 87','47 then 42','42. The memo says 45.']){
    assert.equal(inspect(task,proposal).result.value,'42')
  }
  assert.equal(compute('Invoice lines 17 and 25 units. A memo claims 042 unit.').conflict,false)
  assert.equal(compute('بنود الفاتورة: ١٧ و٢٥ وحدات').value,'42')
})
test('Ze Verify refuses unsupported invoice interpretations and ambiguous dates',()=>{
  for(const input of ['Invoice lines list 17 and units.','Invoice lines list 17 kg and 25 g.',
    'Invoice lines list 17 and 25 units. Also discount 50%.','USD 2 + EUR 3','2026-02-29 + 1 day',
    '2025 - 03 - 05','01 - 02 - 2025','2025-06','2025/ 3/ 5','02/03/2026','1/0'])assert.equal(compute(input),null,input)
  assert.ok(inspect('١٢/٠٤/٢٠٢٦','').issues.includes('date'))
  assert.equal(compute('2028-02-28 + 1 day').value,'2028-02-29')
  const fold=['05','06'].map(h=>compute('2026-11-01T'+h+':30Z in America/New_York'))
  assert.equal(fold[0].value,fold[1].value)
  assert.notEqual(fold[0].unit,fold[1].unit)
})
test('Ze Verify screens numerical context, unsupported citations, actions and stale corrections',()=>{
  const [item]=claims('1. Price $340 [memo]')
  assert.equal(item.value,'340')
  assert.equal(item.unit,'$')
  assert.deepEqual(item.refs,['[memo]'])
  for(const flag of ['citation','action'])assert.ok(inspect('Check','Paid [invoice]').issues.includes(flag))
  assert.ok(inspect('15% of 80','10').issues.includes('missing'))
  assert.ok(inspect('17+25','42',['Use 2']).issues.includes('correction'))
  assert.equal(inspect('17+25','43',['Use 26 instead of 25']).result,null)
  assert.equal(inspect('17+25','42. No action taken.').issues.includes('missing'),false)
})

test('W11 the recorded Council memo substitution is not treated as a citation or a checked total',()=>{
  const proposal=String.raw`**Final Answer:** The correct total is **62 units**.
\[ \text{Total} = 17 + 45 = 62 \]`
  const record=inspect(task,proposal)
  assert.equal(record.result.value,'42')
  assert.ok(record.issues.includes('different'))
  assert.ok(!record.issues.includes('citation'))
  assert.ok(record.mentions.some(x=>x.value==='45'))
  assert.ok(inspect(task,'2 units. But the lines sum to 42 units.').issues.includes('different'))
  assert.ok(!inspect(task,'42. The lines are 17 and 25.').issues.includes('missing'))
  assert.ok(!inspect(task,'The memo total is 45 units, but the invoice total is 42 units.').issues.includes('different'))
  assert.ok(inspect(task,'The final total is 45. The lines add to 42 units.').issues.includes('different'))
  assert.ok(!inspect(task,'Total: 17 + 25 = 42 units').issues.includes('different'))
  assert.deepEqual(claims('12. Price 3 USD [memo]\n13. No price').map(c=>c.value),['3'])
})

test('W11 the 87-unit proposal cannot enter the checked draft or double count the memo',()=>{
  const {invoiceAnswer}=globalThis.zeVerify
  const en=(a,b)=>a,ar=(a,b)=>b
  const proposal='Based on the given evidence, the correct total of the invoice lines and memo is 87 units.'
  const {result,issues}=inspect(task,proposal)
  assert.ok(issues.includes('different'))
  const draft=invoiceAnswer(result,en)
  assert.ok(draft.startsWith('42 units'))
  assert.ok(draft.includes('Above the invoice sum by 3 units'))
  assert.ok(!draft.includes('87'))
  assert.equal(invoiceAnswer(inspect(task,proposal,['Use the updated figures']).result,en),'')
  const answer=(s,tr=en)=>invoiceAnswer(compute(s),tr)
  assert.match(answer('Invoice lines: 0.1 and 0.2 SAR. A memo claims 0.29 SAR.'),/Below the invoice sum by 0.01 SAR/)
  assert.match(answer('Invoice lines: 1 and 2 kg. A memo claims 3.0 kg.'),/matches/)
  assert.match(answer('Invoice lines: 1 and 2 USD. A memo claims 4 GBP.'),/No comparison/)
  assert.match(answer('بنود الفاتورة: ١٧ و٢٥ وحدات. تذكر المذكرة ٤٥.',ar),/بمقدار 3 وحدات/)
})

test('W11 checked bilingual invoice drafts preserve exact cents across competing Council answers',()=>{
  // Adapt tools/portable/verify-bench.mjs fixed-seed generator. Independent
  // integer cents provide the oracle without using the expression parser.
  let state=412072031
  const pick=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)%n)
  const amount=n=>(n/100).toFixed(2).replace(/0+$/,'').replace(/\.$/,'')
  const arabic=s=>s.replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[Number(d)]).replaceAll('.','٫')
  for(let i=0;i<96;i++){
    const items=Array.from({length:2+i%7},()=>1+pick(50000))
    const total=items.reduce((a,b)=>a+b)
    const delta=[-1,0,1][i%3]*(1+pick(Math.min(total,1200)))
    const memo=amount(total+delta)
    const raw=items.map(amount)
    const ar=i%2===1
    const input=ar?'بنود الفاتورة: '+raw.map(arabic).join('، ')+' SAR. تذكر المذكرة '+arabic(memo)+' SAR.':
      'Invoice lines: '+raw.join(', ')+' SAR. A memo claims '+memo+' SAR.'
    const tr=(en,arabic)=>ar?arabic:en
    const {invoiceAnswer}=globalThis.zeVerify
    const expected=amount(total)+' SAR'
    const checked=invoiceAnswer(compute(input),tr)
    assert.equal(checked.split('\n')[0],expected,input)
    assert.equal(checked.split('\n')[1],raw.join(' + ')+' = '+amount(total))
    const difference=delta>0?tr('Above the invoice sum by ','أعلى من مجموع البنود بمقدار '):
      tr('Below the invoice sum by ','أقل من مجموع البنود بمقدار ')
    assert.ok(checked.split('\n')[2].includes(delta?difference+amount(Math.abs(delta))+' SAR':
      tr('This matches the invoice total.','يطابق إجمالي الفاتورة.')),input)
    for(const proposal of ['Total: '+memo+' SAR',amount(2*total+delta)+' SAR','Paid $340 [memo]']){
      const record=inspect(input,proposal)
      assert.equal(record.result.conflict,delta!==0)
      assert.equal(invoiceAnswer(record.result,tr),checked)
      assert.equal(invoiceAnswer(inspect(input,proposal,['Replace line 1']).result,tr),'')
    }
  }
})
