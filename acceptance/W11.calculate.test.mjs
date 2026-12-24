import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const browser={window:{}}
runInNewContext(readFileSync(new URL('../packages/report/calculate.js',import.meta.url),'utf8'),browser,
  {contextCodeGeneration:{strings:false,wasm:false}})
const calculate=browser.window.zeCalculate
function check(task,value,unit='',expression=task){
  assert.deepEqual({...calculate(task)},{expression,value,unit},task)
}
function refuse(...tasks){
  for(const task of tasks)assert.equal(calculate(task),null,String(task))
}

test('Ze Verify computes the original council arithmetic independently of narrative claims',()=>{
  check('17 + 25','42')
  check('Calculate 17 + 25','42','','17 + 25')
  check('/ze What is 17 + 25?','42','','17 + 25')
  check('زيبوت، احسب ١٧ + ٢٥؟','42','','17 + 25')
  check('احسب ۱۷ + ۲۵','42','','17 + 25')
  refuse('17 + 25 = $340','Council said $340. Calculate 17 + 25','17 + 25 or 45',
    '1. 17 + 25','1) 17 + 25','17 + 25 [2]','17 + 25\nCorrected: 45','17 + 25 = 42',
    'Calculate 17 + 25 and email everyone','Calculate 17 +','17 25','+ 25','17','42 units')
})
test('Ze Verify exact decimal parsing, grouping, precedence and signed results',()=>{
  check('0.1 + 0.2','0.3')
  check('9007199254740993 + 1','9007199254740994')
  check('3 * (1 / 3)','1')
  check('5 - 4 * 2 + 1','-2')
  check('1 ÷ 8 × 2','0.25','','1 / 8 * 2')
  check('-0.00 * 1','0')
  check('0.000000000000000001 * 0.1','0.0000000000000000001')
  check('4 / (-2)','-2')
  refuse('1 / 3','1 / 0','3 / (2 - 2)','1,000 + 12','1.2.3 + 1','3++5','3--5',
    '7(4+2)','(1+2','1 + 2)','3^2','1e6+1','0xff+1','1. + 2','1/2/2024','2026-12-23')
})
test('Ze Verify percent of, currency consistency and literal quantities',()=>{
  check('12.5% of 80','10')
  check('١٢٫٥٪ من ٨٠ SAR','10','SAR','12.5% من 80 SAR')
  check('15% of $19.99','2.9985','$')
  check('EUR 3.44 + 1.01 EUR','4.45','EUR')
  check('$17 + $25','42','$')
  check('2 * 4.10 SAR','8.2','SAR')
  check('17 units + 25 units','42','units')
  check('3 kg / 2 kg','1.5')
  refuse('25%','10 + 20%','15% of','15% of 200 + 100','20% of 10%','15%% of 4',
    '10 USD + 20 EUR','10 SAR + 2','$17 + 25','$1 + USD 1','10 USD to SAR','1 USD USD + 2 USD',
    '10 kg + 1 m','1 kg + 100 g','5 m * 5 m','2 kg / 2 m','1 ton to kg','17 + 25 units')
})
test('Ze Verify same-dimension explicit conversion with canonical output symbols',()=>{
  check('Convert 2.05 kg to g','2050','g','2.05 kg to g')
  check('75 cm in m','0.75','m')
  check('1.5 L to mL','1500','mL')
  check('احسب ١٫٢ كغ إلى غرام','1200','g','1.2 كغ إلى غرام')
  check('90 minutes to hours','1.5','h')
  check('1 km + 2 km to m','3000','m')
  refuse('1 min to h','Convert 17 + 25','2 kg to L','1 to m','1 m to','3.5 USD in EUR')
})
test('Ze Verify literal spreadsheet aggregates never resolve references or invoke functions',()=>{
  check('=SUM(17,25)','42')
  check('sum(0.10, -0.2, 0.3)','0.2')
  check('=AVERAGE(10, 12, 15, 13)','12.5')
  check('=PRODUCT(3.5, -4)','-14')
  check('=MIN(-2.3, 0, -0.45)','-2.3')
  check('=MAX(1.05, 1.30)','1.3')
  refuse('=SUM(A1:A2)','=SUM()','=SUM(1,)','=SUM(1,,2)','=SUM(2,3)+4','=SUM($2,3)',
    '=AVERAGE(1,2,4)','=SUM(SUM(1,2),3)','=HYPERLINK(1,2)','alert(17 + 25)','window.value=4')
})
test('Ze Verify refuses resource extremes and invalid inputs',()=>{
  refuse(null,undefined,42,{},'',' '.repeat(513)+'1+2','1+'.repeat(60)+'2','9'.repeat(49)+'+1',
    '('.repeat(13)+'1 + 2'+')'.repeat(13),'1\u202e + 2','1+2\0','1+2\n+3')
})
