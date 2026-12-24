import test from 'node:test'
import assert from 'node:assert/strict'
import '../packages/report/calculate.js'

const csv=rows=>({name:'table.CSV',text:'invoice,quantity,unit_price,currency,amount\r\n'+rows+'\r\n'})
const check=(...rows)=>globalThis.zeInvoicePreview(rows.map(csv))
test('W30 exact line preview distinguishes stated amounts from calculated subtotals',()=>{
  const [a,b,c]=check('A,2,8.50,USD,17\nA,1,25,USD,28','A,3,15,USD,45','B,3,0.101,KWD,0.303')
  assert.equal(a.total,'42')
  assert.equal(a.rows[1].line,3)
  assert.equal(a.rows[0].conflict,false)
  assert.equal(a.rows[1].conflict,true)
  assert.ok(a.conflict&&b.conflict&&!c.conflict)
  assert.equal(c.total,'0.303')
  assert.equal(c.rows[0].conflict,false)
  assert.ok(check('A,1,42,USD,42','A,1,42,GBP,42').every(x=>x.conflict))
  assert.equal(check('A,1,42,USD,42')[0].conflict,false)
})
test('W30 refuses partial, oversized, ambiguous and mixed invoice inputs',()=>{
  for(const row of ['','A,1,2,USD,','A,1,=2,USD,2','A,2,3.1,JPY,6','A,1,2,XYZ,2',
    'A,2,1,USD,2\nA,2,1,SAR,2','A,2,1,USD,2\nB,2,1,USD,2','A,1,2,USD,2\n',
    Array(65).fill('A,2,1,USD,2').join('\n'),'A,1,0.101,USD,0.10','A,1,1,USD,1\nextra']){
    assert.equal(check(row)[0],null,row)
  }
  assert.deepEqual(globalThis.zeInvoicePreview([{...csv('A,1,2,USD,2'),name:'other.txt'}]),[null])
})
