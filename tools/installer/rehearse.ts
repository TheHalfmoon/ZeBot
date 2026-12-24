import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync} from 'node:fs'
import {channel,createFixture,activate,boot,cuts} from './index.ts'

function rehearse(cut:string){
  const folder=mkdtempSync(join(tmpdir(),'ze-w40-cut-'))
  try{
    const path=join(folder,'fixture.sqlite')
    const signer=channel()
    const env={path,key:signer.key,now:()=>1000,witness:()=>({epoch:8,deletion:19,holds:['uncertain']})}
    const release=(sequence:number)=>signer.issue({sequence,schema:sequence===1?1:2,reader:2,minReader:1,expires:5000,
      manifest:JSON.stringify({version:String(sequence),platform:process.platform+'-'+process.arch,sha256:{fixture:'a'.repeat(64)}})})
    createFixture(env,release(1))
    const payload={path,cut,key:signer.key.export({format:'pem',type:'spki'}),next:release(2)}
    const child=spawnSync(process.execPath,['--input-type=module','-e',`
      import {activate} from './tools/installer/index.ts'
      import {createPublicKey} from 'node:crypto'
      import {readFileSync} from 'node:fs'
      const {path,cut,key,next}=JSON.parse(readFileSync(0,'utf8'))
      activate({path,key:createPublicKey(key),now:()=>1000,witness:()=>({epoch:8,deletion:19,holds:['uncertain']})},
        next,phase=>{if(phase===cut)process.exit(77)})
    `],{encoding:'utf8',input:JSON.stringify(payload),timeout:15000})
    assert.equal(child.status,77,child.stderr)
    // The observer opens independently and lets SQLite recover any hot journal.
    const probe=new DatabaseSync(path)
    const switched=['commit','release'].includes(cut)
    const active=switched?2:1
    let observed
    try{
      const row=probe.prepare('SELECT epoch,deletion,schema,active,paused,floor FROM owner').get()!
      assert.equal(row.active,active)
      assert.equal(row.floor,active)
      assert.equal(row.schema,active)
      assert.equal(row.paused,cut==='release'?0:1)
      assert.equal(row.epoch,8)
      assert.equal(row.deletion,19)
      assert.equal(probe.prepare('SELECT * FROM migrations').all().length,active-1)
      assert.equal(probe.prepare('SELECT * FROM slots').all().length,active)
      const held=probe.prepare("SELECT * FROM effect WHERE state='held' AND id='uncertain'").all().length
      const dispatched=probe.prepare("SELECT * FROM effect WHERE state NOT IN ('held','verified')").all().length
      assert.equal(held,1)
      assert.equal(dispatched,0)
      observed={cut,...row,held,dispatched}
    }finally{probe.close()}
    assert.equal(boot(env).writer,cut==='release'?2:null)
    const repaired=activate(env,release(switched?3:2))
    assert.equal(repaired.writer,switched?3:2)
    return {...observed,repaired:repaired.schema}
  }finally{rmSync(folder,{recursive:true,force:true,maxRetries:5})}
}
if(import.meta.main){
  assert.deepEqual(process.argv.slice(2),['--cuts','all','--offline'])
  console.log(JSON.stringify(cuts.map(rehearse)))
}
