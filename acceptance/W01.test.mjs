import test from 'node:test'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { admit, check, workspaceNames, assertLock, rejectHooks, verifyRights } from '../tools/intake/index.ts'
import { compose } from '../tools/intake/compose.ts'
import { profile } from '../tools/intake/check-lock.ts'
import { readOrdinary, safeRelative } from '../tools/intake/notice-check.ts'

function digest(bytes) {
  const body = Buffer.from(bytes)
  return createHash('sha1').update('blob '+body.length+'\0').update(body).digest('hex')
}
function lab(t) {
  const root = mkdtempSync(join(tmpdir(), 'zebot-intake-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const dest = join(root, 'sealed')
  const record = { unit:'local', disposition:'synthetic', path:'example.ts', blob:digest('export {}\n'),
    notices:[{path:'NOTICE',blob:digest('test license')}], dependencies:[] }
  writeFileSync(join(root,record.path),'export {}\n')
  writeFileSync(join(root,'NOTICE'),'test license')
  return {root,record,dest}
}

test('AW01 rejects modified content before even creating the staging path', t => {
  const {root,record,dest}=lab(t)
  writeFileSync(join(root,record.path),'dirty\n')
  assert.throws(()=>admit(root, record, dest), /blob mismatch/)
  assert.equal(existsSync(dest),false)
})
test('AW01 missing, omitted or changed attribution prevents transfer', t => {
  const {root,record,dest}=lab(t)
  rmSync(join(root,'NOTICE'))
  assert.throws(()=>admit(root,record,dest), /NOTICE/)
  assert.throws(()=>admit(root,{...record,notices:[]},dest), /notice required/)
  writeFileSync(join(root,'NOTICE'),'different')
  assert.throws(()=>admit(root,record,dest), /notice mismatch/)
  assert.equal(existsSync(dest),false)
})
test('AW01 source is private by default and no uncontrolled files are admitted', t=>{
  const {root,record,dest}=lab(t)
  for(const disposition of [undefined,'pending','reference','SDK']) {
    assert.throws(()=>admit(root,{...record,disposition},dest), /not cleared/)
  }
  for(const path of ['../example.ts','dir/.git/key','a/CON','C:/bad','x.','file:stream','\\server','abc//d']) {
    assert.equal(safeRelative(path),false)
    assert.throws(()=>admit(root,{...record,path},dest),/unsafe path/)
  }
  assert.equal(existsSync(dest),false)
})
test('AW01 Addat path vectors preserve legal Arabic and reject hidden controls',()=>{
  for (const path of ['docs/نتائج.md','example.ts','dir/😀']) assert.equal(safeRelative(path),true)
  for (const path of ['file\x7f','x\ud800','file\u0000','dir/COM².md','d/lpt3.txt'])assert.equal(safeRelative(path),false)
})
test('AW01 rejects linked directories',t=>{
  const {root,record,dest}=lab(t)
  const real=join(root,'real')
  mkdirSync(real)
  writeFileSync(join(real,'item.ts'),'export {}\n')
  symlinkSync(real,join(root,'linked'),'junction')
  assert.throws(()=>readOrdinary(root,'linked/item.ts'),/linked path/)
  assert.throws(()=>admit(root,{...record,path:'linked/item.ts'},dest),/unsafe path/)
})
test('AW01 clean admission retains exact bytes and notices, refuses overwrite', t=>{
  const {root,record,dest}=lab(t)
  admit(root,record,dest)
  for(const file of ['example.ts','NOTICE']) {
    assert.deepEqual(readFileSync(join(root,file)),readFileSync(join(dest,file)))
  }
  assert.throws(()=>admit(root,record,dest),/EEXIST/)
})
test('Q16 duplicate package declarations and names in the wrong scope are denied',()=>{
  const list=['apps/owner','labs/owner'].map(path=>({path,manifest:{name:'@zebot/owner',private:true}}))
  assert.throws(()=>workspaceNames(list),/duplicate/)
  assert.throws(()=>workspaceNames(list.reverse()),/duplicate/)
  assert.throws(()=>workspaceNames([{path:'apps/wrong',manifest:list[0].manifest}]),/scope/)
})
test('Q16 lifecycle hooks are rejected before install',()=>{
  for(const hook of ['preinstall','install','postinstall','prepare','pnpm:devPreinstall']) {
    assert.throws(()=>workspaceNames([{path:'tools/check',manifest:{name:'@zebot/check',private:true,scripts:{[hook]:'exit 13'}}}]),/lifecycle/)
  }
})
test('Q16 an edited lock or unexpected manifest cannot reuse a receipt',()=>{
  const lock=readFileSync('pnpm-lock.yaml','utf8')
  const root=JSON.parse(readFileSync('package.json','utf8'))
  assert.throws(()=>assertLock(lock+'# tamper',root),/lock digest/)
  assert.throws(()=>assertLock(lock,{...root,dependencies:{untrusted:'1.0.0'}}),/dependency/)
  assert.doesNotThrow(()=>assertLock(lock,root))
})
test('AW01 clean disconnected install refuses empty store and succeeds from vetted cache',t=>{
  const {root}=lab(t)
  for (const file of Object.keys(profile.manifests)) {
    mkdirSync(join(root,file,'..'),{recursive:true})
    writeFileSync(join(root,file),readFileSync(file))
  }
  const run=(args)=>spawnSync('pnpm',args,{cwd:root,encoding:'utf8',timeout:90000,
    env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:root,TMP:root,
      ComSpec:process.env.ComSpec,PATHEXT:process.env.PATHEXT,
      HOME:root,USERPROFILE:root,LOCALAPPDATA:root,APPDATA:root,CI:'true',COREPACK_ENABLE_NETWORK:'0'}})
  const install=['install','--offline','--ignore-scripts','--ignore-pnpmfile','--frozen-lockfile']
  const cold=run([...install,'--store-dir',join(root,'empty-cache')])
  assert.equal(cold.error,undefined)
  assert.notEqual(cold.status,0)
  assert.match(cold.stdout+cold.stderr,/offline|ERR_PNPM_NO_OFFLINE_TARBALL|not found in (the )?store/i)
  const store=spawnSync('pnpm',['store','path'],{encoding:'utf8'})
  assert.equal(store.status,0,store.stderr)
  const cache=process.env.XDG_CACHE_HOME ? join(process.env.XDG_CACHE_HOME,'pnpm') :
    process.platform==='win32' ? join(process.env.LOCALAPPDATA,'pnpm-cache') :
    process.platform==='darwin' ? join(homedir(),'Library/Caches/pnpm') : join(homedir(),'.cache/pnpm')
  const warm=run([...install,'--store-dir',dirname(store.stdout.trim()),'--config.cache-dir='+cache])
  assert.equal(warm.status,0,warm.stderr+warm.stdout)
  const compiler=run(['exec','tsc','--version'])
  assert.equal(compiler.status,0,compiler.stderr)
  assert.equal(compiler.stdout.trim(),'Version 6.0.3')
  assert.deepEqual(readFileSync(join(root,'pnpm-lock.yaml')),readFileSync('pnpm-lock.yaml'))
})
test('AW01 workspace gate and immutable synthetic input',()=>{
  assert.equal(check(resolve('.')).profile,'synthetic')
  assert.deepEqual(readFileSync('fixtures/report-01.json'),readFileSync('docs/zebot/implementation-v1/trial-vectors.json'))
})
test('AW01 composition refuses missing, cyclic and unverified factory imports',()=>{
  const graph={'@zebot/a':['@zebot/b'],'@zebot/b':[]}
  assert.throws(()=>compose(graph,['missing'],[]),/missing/)
  assert.throws(()=>compose(graph,['@zebot/a'],['@zebot/a']),/ineligible/)
  assert.match(compose(graph,['@zebot/a'],Object.keys(graph)),/feature_b.*\n.*feature_a/)
  graph['@zebot/b'].push('@zebot/a')
  assert.throws(()=>compose(graph,['@zebot/a'],[]),/cyclic/)
})
test('AW01 all registered pins match the frozen work orders and cannot be self-admitted',t=>{
  const {root,dest}=lab(t)
  const rights=JSON.parse(readFileSync('tools/intake/rights.json'))
  const orders=JSON.parse(readFileSync('docs/zebot/master-plan-v2/WORK-ORDERS.json'))
  const ids=new Set()
  for (const {inputs} of orders) for(const item of inputs) {
    ids.add(item.unit)
    const pin=rights.units[item.unit]
    assert.equal(pin.commit,item.sha)
    assert.equal(pin.path,item.sourcePath)
    assert.equal(pin.symbol,item.symbols)
    assert.match(pin.blob,/^[a-f0-9]{40}$/)
    assert.throws(()=>admit(root,{...pin,unit:item.unit,disposition:'synthetic'},dest),/not cleared/)
  }
  assert.equal(ids.size,76)
  assert.equal(existsSync(dest),false)
})
test('AW01 synthetic labels cannot authorize new bytes or arbitrary destinations',t=>{
  const {root,record,dest}=lab(t)
  assert.throws(()=>admit(root,record,join(root,'outside')),/staging destination/)
  writeFileSync(join(root,record.path),'changed')
  assert.throws(()=>admit(root,{...record,blob:digest('changed')},dest),/allowlist/)
  assert.equal(existsSync(dest),false)
})
test('AW01 policy drift and local config hooks are refused',t=>{
  const {root}=lab(t)
  const raw=readFileSync('tools/intake/rights.json','utf8')
  assert.throws(()=>verifyRights(raw.replace('not admitted','authorized')),/rights digest/)
  for(const name of ['.npmrc','.pnpmfile.cjs','pnpmfile.mjs']){
    writeFileSync(join(root,name),'')
    assert.throws(()=>rejectHooks(root),/unreviewed/)
    rmSync(join(root,name))
  }
})
test('Q16 omitted transitives and interchanged tarball identities fail separately',()=>{
  const lock=readFileSync('pnpm-lock.yaml','utf8')
  const root=JSON.parse(readFileSync('package.json','utf8'))
  const original=profile.closure
  try {
    profile.closure=original.filter(p=>!p.id.startsWith('undici-types@')).map(p=>({...p,needs:[]}))
    assert.throws(()=>assertLock(lock,root),/incomplete closure/)
    profile.closure=structuredClone(original)
    const [one,two]=profile.closure
    ;[one.integrity,two.integrity]=[two.integrity,one.integrity]
    assert.throws(()=>assertLock(lock,root),/archive integrity/)
  } finally { profile.closure=original }
})
