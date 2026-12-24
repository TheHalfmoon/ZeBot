import {mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,dirname,basename,resolve} from 'node:path'
import {strict as assert} from 'node:assert'
import {checkedFiles,readOrdinary,type Entry} from './notice-check.ts'
import {members,workspaceNames} from './closure.ts'
import {assertLock,verifyManifests,profile,sha} from './check-lock.ts'
export {assertLock,workspaceNames}

// Staging only. This routine never writes to product paths or executes a donor.
export function admit(root:string,entry:Entry,dest:string) {
  if (entry.disposition!=='synthetic'||entry.unit!=='local'||entry.dependencies.length)
    throw Error('not cleared for synthetic staging')
  if(dirname(resolve(root))!==resolve(tmpdir())||!/^zebot-intake-[a-z0-9]{6}$/i.test(basename(root))||
    dest!==join(root,'sealed'))throw Error('invalid staging destination')
  if(!entry.notices?.length)throw Error('notice required')
  if(entry.path!=='example.ts'||entry.notices.length!==1||entry.notices[0]?.path!=='NOTICE')
    throw Error('unsafe path outside synthetic allowlist')
  if(entry.blob!=='336ce12bb9106afdf843063ee67c0c1970f70d37'||
      entry.notices[0].blob!=='489ac5606db0fb7757235cc21cdda3b95faea079')
    throw Error('outside synthetic allowlist')
  const files=checkedFiles(root,entry)
  mkdirSync(dest,{mode:0o700})
  for(const file of files) {
    const target=join(dest,file.path)
    mkdirSync(dirname(target),{recursive:true})
    writeFileSync(target,file.bytes,{flag:'wx',mode:0o600})
  }
}
export function rejectHooks(root:string){
  for (const name of readdirSync(root)) {
    if (/^(?:\.npmrc|\.?pnpmfile(?:\..*)?|\.pnpmrc)$/i.test(name)) throw Error('unreviewed package hook '+name)
  }
}
export function verifyRights(raw:string){
  if(sha(raw)!=='28ab815c58968ff2f9849cb95c7edbc5963abf751696e249874682f912f2ce12')throw Error('rights digest')
  const rights=JSON.parse(raw)
  assert.equal(rights.scope,'synthetic')
  assert.equal(rights.publicImports.length,7)
  assert.equal(Object.keys(rights.units).length,76)
  return rights
}
export function check(root:string) {
  rejectHooks(root)
  const text=(path:string)=>readOrdinary(root,path).toString()
  const manifest=JSON.parse(text('package.json'))
  assert.equal(process.versions.node,manifest.engines.node,'wrong Node version')
  const projects=members(root)
  for(const project of projects) rejectHooks(join(root,project.path))
  if (projects.some(p=>p.manifest.name===manifest.name)) throw Error('duplicate root name')
  assertLock(text('pnpm-lock.yaml'),manifest)
  verifyManifests(root,['pnpm-lock.yaml','package.json','pnpm-workspace.yaml',
    'apps/mobile/pnpm-lock.yaml','apps/mobile/pnpm-workspace.yaml',
    ...projects.map(p=>p.path+'/package.json')])
  const rights=verifyRights(text('tools/intake/rights.json'))
  for(const record of [...rights.publicImports,...rights.testImports,...rights.dependencyNotices]){
    assert.equal(sha(readOrdinary(root,record.notice)),record.noticeSha256,'changed notice')
    if(record.destination){
      assert.equal(sha(readOrdinary(root,record.destination)),record.sha256,'changed extraction')
    }
  }
  for(const record of rights.adaptations) {
    assert.ok(readOrdinary(root,record.notice).toString().includes(record.blob), 'missing provenance notice')
    readOrdinary(root,record.destination)
  }
  assert.deepEqual(readOrdinary(root,'fixtures/report-01.json'),
    readOrdinary(root,'docs/zebot/implementation-v1/trial-vectors.json'))
  return {profile:rights.scope,packages:workspaceNames(projects),closure:profile.closure.length}
}
if(import.meta.main) {
  assert.deepEqual(process.argv.slice(2),['check','--offline'])
  console.log(JSON.stringify(check(process.cwd())))
}
