import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {verify} from 'node:crypto'
import {channel,createFixture,activate,boot,rollback,cuts} from '../tools/installer/index.ts'

const platform=process.platform+'-'+process.arch
const marks={epoch:8,deletion:19,holds:['uncertain']}
function setup(t,reader=2){
  const folder=mkdtempSync(join(tmpdir(),'ze-w40-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true,maxRetries:5}))
  const path=join(folder,'fixture.sqlite')
  const signer=channel()
  const issue=(over={},authority=signer)=>authority.issue({sequence:2,schema:2,reader:2,minReader:1,expires:5000,
    manifest:JSON.stringify({version:'2.0.0',platform,sha256:{app:'a'.repeat(64)}}),...over})
  const env={path,key:signer.key,now:()=>1000,witness:()=>marks}
  const old=issue({sequence:1,schema:1,reader})
  createFixture(env,old)
  const edit=sql=>{const db=new DatabaseSync(path);try{db.exec(sql)}finally{db.close()}}
  return {env,issue,old,edit}
}

test('AW40 independent observer checks abrupt exits at all migration markers',()=>{
  const child=spawnSync(process.execPath,['tools/installer/rehearse.ts','--cuts','all','--offline'],{encoding:'utf8',timeout:60000})
  assert.equal(child.status,0,child.stderr)
  const observed=JSON.parse(child.stdout)
  assert.deepEqual(observed.map(x=>x.cut),cuts)
  assert.ok(observed.length>=9)
  for(const row of observed){
    assert.equal(row.epoch,8)
    assert.equal(row.deletion,19)
    assert.equal(row.held,1)
    assert.equal(row.dispatched,0)
    assert.equal(row.schema,row.active)
    assert.equal(row.repaired,2)
  }
})

test('AW40 signed N and N-1 slots, rollback keeps watermarks and blocks replay',t=>{
  const {env,issue,old}=setup(t)
  const next=issue()
  assert.ok(verify(null,Buffer.from(next.body),env.key,Buffer.from(next.signature,'base64')))
  assert.equal(activate(env,next).writer,2)
  assert.equal(rollback(env).writer,1)
  assert.equal(boot(env).schema,2)
  for(const replay of [old,next,issue({sequence:1})])assert.throws(()=>activate(env,replay))
  assert.equal(activate(env,issue({sequence:3})).writer,3)
  assert.equal(boot(env).floor,3)
})
test('AW40 external sequence floor applies to the selected writer during rollback and restart',t=>{
  for(const beforeRollback of [true,false]){
    const {env,issue}=setup(t)
    activate(env,issue())
    let sequenceFloor=beforeRollback?2:1
    const live={...env,witness:()=>({...marks,sequenceFloor})}
    assert.equal(boot(live).writer,2)
    assert.equal(rollback(live).writer,beforeRollback?null:1)
    sequenceFloor=2
    assert.equal(boot(live).writer,null)
    const db=new DatabaseSync(env.path,{readOnly:true})
    try{
      const row=db.prepare('SELECT active,paused,floor FROM owner').get()
      assert.equal(row.floor,2)
      assert.equal(row.active,beforeRollback?2:1)
      assert.equal(row.paused,beforeRollback?1:0)
    }finally{db.close()}
    assert.equal(activate(live,issue({sequence:3})).writer,3)
  }
})
test('AW40 incompatible reader enters recovery and needs forward repair',t=>{
  const {env,issue}=setup(t,1)
  activate(env,issue({minReader:2}))
  assert.equal(rollback(env).writer,null)
  assert.equal(boot(env).writer,null)
  assert.throws(()=>activate(env,issue({sequence:3,reader:1,schema:1})))
  assert.equal(activate(env,issue({sequence:3,minReader:2})).writer,3)
})
test('AW40 signature, content, wrong platform, issuer, reader, expiry, disk and outstanding permits',t=>{
  const {env,issue,edit}=setup(t)
  const next=issue()
  for(const bad of [{...next,signature:'invalid'},{...next,manifest:next.manifest+' '},
    issue({},channel()),issue({expires:1000}),issue({schema:2,reader:1}),
    issue({manifest:JSON.stringify({version:'1',platform:'wrong',sha256:{}})})]){
    assert.throws(()=>activate(env,bad))
    assert.equal(boot(env).writer,1)
  }
  assert.throws(()=>activate({...env,available:()=>0},next))
  edit('UPDATE owner SET permits=1')
  assert.throws(()=>activate(env,next))
  assert.equal(boot(env).writer,null)
  edit('UPDATE owner SET permits=0')
  assert.equal(activate(env,next).writer,2)
})
test('AW40 witness divergence, lost holds, schema log drift and corrupt slot never boot',t=>{
  for(const sql of ['UPDATE owner SET epoch=7','UPDATE owner SET deletion=18',"UPDATE effect SET state='pending'",
    "UPDATE effect SET state='held' WHERE id='confirmed'",
    "UPDATE migrations SET checksum='bad'","UPDATE slots SET package='{}'"]){
    const {env,issue,edit}=setup(t)
    activate(env,issue())
    edit(sql)
    assert.equal(boot(env).writer,null)
  }
})
test('AW40 external floors, dispatch barrier and clock expiry on restart',t=>{
  const {env,issue,edit}=setup(t)
  for(const floor of [{sequenceFloor:2},{readerFloor:2}]){
    const newer={...env,witness:()=>({...marks,...floor})}
    assert.equal(boot(newer).writer,null)
    assert.throws(()=>activate(newer,issue()))
  }
  edit("UPDATE effect SET state='sent' WHERE id='uncertain'")
  assert.equal(boot(env).writer,null)
  assert.equal(activate(env,issue({minReader:2})).writer,2)
  assert.equal(boot({...env,witness:()=>({...marks,sequenceFloor:2,readerFloor:2})}).writer,2)
  assert.equal(boot({...env,now:()=>5000}).writer,null)
})
test('AW40 final authority and expiry checks, exclusive migration lock',t=>{
  for(const fault of ['expiry','epoch']){
    const {env,issue}=setup(t)
    let lost=false
    const live={...env,now:()=>lost&&fault==='expiry'?5000:1000,
      witness:()=>lost&&fault==='epoch'?{...marks,epoch:9}:marks}
    assert.throws(()=>activate(live,issue(),step=>{
      if(step==='shadow'){
        assert.throws(()=>activate(env,issue({sequence:3})))
        lost=true
      }
    }))
    assert.ok(lost)
    assert.equal(boot(live).writer,null)
  }
})
