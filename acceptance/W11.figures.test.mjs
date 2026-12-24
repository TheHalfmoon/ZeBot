import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const window={}
runInNewContext(readFileSync(new URL('../packages/report/planner.js',import.meta.url),'utf8'),{window})
const figures=(...args)=>structuredClone(window.proposeTeam.figures(...args))
const replies=(...values)=>values.map(text=>({text}))
test('W11 lead values compare against task and independent responses without substring matching',()=>{
  assert.deepEqual(figures('17 and 25 or 45',replies('42','42','42','47 47 4 45')),{
    source:['17','25','45'],rows:[['42'],['42'],['42'],['47','4','45']],novel:['47','4']
  })
  assert.equal(figures('no figures',replies('yes','none')),null)
  assert.deepEqual(figures('٦٫٥٪',replies('-6.5','٦٫٥٪ +6.5 6.5%')).novel,['+6.5','6.5%'])
  assert.deepEqual(figures('17',replies('42','omitted')).rows.at(-1),[])
})
