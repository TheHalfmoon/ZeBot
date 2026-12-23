import test from 'node:test'
import assert from 'node:assert/strict'
import {hash} from 'node:crypto'
import {readFileSync, mkdtempSync, writeFileSync, rmSync, linkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import fixture from '../fixtures/W06.json' with {type:'json'}
import {calculateReport, readSelected, verifyReport} from '../packages/report/index.ts'

const bytes = readFileSync(new URL('../fixtures/report-01.json', import.meta.url))
const invoice = JSON.parse(bytes)
const options = {language:'en', date:fixture.date}

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(),'ze-w06-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  const input = join(root,'selected.json')
  writeFileSync(input,bytes)
  return {root,input}
}

for (const [language,prefix] of [['en','ZeBot, '],['ar','زيبوت، ']]) {
  test('AW06 reopen and independently check '+language, t => {
    const {root,input} = workspace(t)
    const output = join(root,'saved.json')
    const report = readSelected(input,{...options,language,command:prefix+invoice.commands[language]})
    writeFileSync(output,JSON.stringify(report),{flag:'wx'})
    const saved = JSON.parse(readFileSync(output))
    assert.equal(saved.mode,'deterministic')
    assert.equal(saved.inputDigest,fixture.inputDigest)
    assert.equal(saved.inputDigest,hash('sha256',readFileSync(input)))
    assert.equal(saved.total,invoice.expected.total)
    assert.deepEqual(saved.net,invoice.expected.net)
    assert.equal(saved.display,fixture.display[language])
    assert.equal(saved.date,fixture.date)
    assert.equal(saved.citations.length,2)
    assert.equal(verifyReport(bytes,saved),true)
    for(const change of [{total:9501},{inputDigest:''},{citations:[]},{mode:'model'}]) {
      assert.equal(verifyReport(bytes,{...saved,...change}),false)
    }
  })
}

test('No sibling permission and no network permission', t => {
  const {root,input} = workspace(t)
  const sibling = join(root,'forbidden.json')
  writeFileSync(sibling,invoice.forbiddenSibling)
  const module = new URL('../packages/report/index.ts',import.meta.url)
  const child = spawnSync(process.execPath,['--permission','--allow-fs-read='+input,
    '--allow-fs-read='+join(process.cwd(),'packages','report','*'),'--input-type=module','-e',`
    import {readSelected} from ${JSON.stringify(module.href)}
    if (process.permission.has('net') || process.permission.has('fs.read',process.argv[2])) process.exit(2)
    console.log(readSelected(process.argv[1], ${JSON.stringify(options)}).total)
  `,input,sibling],{encoding:'utf8',timeout:15000})
  assert.equal(child.status,0,child.stderr)
  assert.equal(child.stdout.trim(),'9500')
})

test('Only approved data and command, editable calendar date, cancellation and recovery', t => {
  const {root,input} = workspace(t)
  for (const command of ['ZeBot, fix tests','/zero','/ze /side foo','زيبوت، ارسل الكود','ask a model']) {
    assert.throws(()=>readSelected(input,{...options,command}),/UNSUPPORTED/)
  }
  assert.throws(()=>readSelected(input,{...options,date:'2027-02-29'}),/DATE/)
  assert.throws(()=>readSelected(input,{...options,signal:AbortSignal.abort()}),{name:'AbortError'})
  const altered = Buffer.from(JSON.stringify({...invoice,selected:['forbidden','discount']}))
  assert.throws(()=>calculateReport(altered,options),/SYNTHETIC/)
  writeFileSync(input,altered)
  assert.throws(()=>readSelected(input,options),/SYNTHETIC/)
  writeFileSync(input,bytes)
  assert.equal(readSelected(input,{...options,date:'2029-05-30'}).date,'2029-05-30')
  linkSync(input,join(root,'alias.json'))
  assert.throws(()=>readSelected(input,options),/FILE/)
})

test('Standalone CLI previews in both languages and never prints rejected data', t => {
  const {input} = workspace(t)
  const run = (...args) => spawnSync(process.execPath,['packages/report/cli.ts',...args],{encoding:'utf8',timeout:15000})
  for (const language of ['ar','en']) {
    const result = run(language,input,fixture.date)
    assert.equal(result.status,0,result.stderr)
    assert.ok(result.stdout.includes(fixture.display[language]))
    assert.ok(result.stdout.includes(fixture.inputDigest))
    assert.ok(result.stdout.includes(fixture.date))
    assert.match(result.stdout,/\/rows\/0/)
  }
  writeFileSync(input,'never-print-me')
  const rejected = run('ar',input)
  assert.equal(rejected.status,1)
  assert.match(rejected.stderr,/report-01/)
  assert.doesNotMatch(rejected.stdout+rejected.stderr,/never-print-me|selected\.json/)
})
