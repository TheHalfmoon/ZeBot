// Adapt AW19 peer proofs and W05 isolated process restart tests. Local only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {generateKeyPairSync,sign} from 'node:crypto'
import {mkdtempSync,copyFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {DeviceOwner} from '../packages/devices/index.ts'
import {localAnchor} from '../packages/fencing/anchor.ts'

function open(path,store,create,epoch,sent){
  return new DeviceOwner(path,'space','alice',
    (request,target)=>target.epoch===epoch&&request.capability==='simulation'&&request.operation==='bell',
    (request,target)=>sent.push([request.requestId,target.instance]),{store,create})
}
function install(owner,instance){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const prove=p=>p.finish(sign(null,Buffer.from(p.bytes),privateKey))
  const binding=prove(owner.pair({device:'phone',nickname:'Desk',instance,
    key:publicKey.export({format:'der',type:'spki'}).toString('base64')}))
  return {binding,prove}
}
const command={requestId:'job',clientSessionId:'session',capability:'simulation',operation:'bell',arguments:'{}'}
const childMode='--w19-device-fixture'
if(process.argv[2]===childMode){
  const [, , ,root,instance,epoch]=process.argv
  const store=localAnchor(join(root,'head.sqlite'))
  const path=join(root,'owner.sqlite'),sent=[]
  let owner=open(path,store,instance==='first',Number(epoch),sent)
  try{
    const {binding,prove}=install(owner,instance)
    owner.close()
    copyFileSync(path,join(root,instance+'.before'))
    owner=open(path,store,false,Number(epoch),sent)
    prove(owner.challenge(binding,{...command,requestId:instance}))
    process.stdout.write(JSON.stringify({binding,sent}))
  }finally{owner.close();store.close()}
}else{
  function setup(){
    const root=mkdtempSync(join(tmpdir(),'ze-device-restart-'))
    const launch=(instance,epoch)=>{
      const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),childMode,root,instance,String(epoch)],
        {encoding:'utf8',windowsHide:true,timeout:15000})
      assert.equal(run.status,0,run.stderr)
      return JSON.parse(run.stdout)
    }
    return {root,launch,path:join(root,'owner.sqlite'),cleanup:()=>rmSync(root,{recursive:true,force:true,maxRetries:5})}
  }
  test('W19 separate process replacement binds the new epoch and quarantines pre-send and pre-revoke copies',t=>{
    const {root,launch,path,cleanup}=setup()
    let owner,store
    t.after(()=>{owner?.close();store?.close();cleanup()})
    const first=launch('first',1)
    assert.deepEqual(first.sent,[['first','first']])
    const sent=[]
    store=localAnchor(join(root,'head.sqlite'))
    const reopen=epoch=>open(path,store,false,epoch,sent)
    const backup=join(root,'current.sqlite')
    function quarantine(file){
      copyFileSync(path,backup)
      copyFileSync(join(root,file),path)
      assert.throws(()=>reopen(1),/continuity mismatch/)
      assert.throws(()=>new DeviceOwner(path,'space','alice',()=>true,()=>{}),/continuity unavailable/)
      copyFileSync(backup,path)
    }
    quarantine('first.before')
    copyFileSync(path,join(root,'before-revoke'))
    owner=reopen(1)
    assert.throws(()=>owner.challenge(first.binding,{...command,requestId:'first'}),/consumed/)
    owner.revoke(first.binding)
    owner.close()
    quarantine('before-revoke')
    const second=launch('second',3)
    assert.deepEqual(second.sent,[['second','second']])
    assert.notEqual(second.binding.key,first.binding.key)
    assert.equal(second.binding.epoch,3)
    quarantine('before-revoke')
    owner=reopen(1)
    assert.deepEqual(owner.preflight([first.binding,second.binding]),[false,true])
    assert.throws(()=>owner.challenge(first.binding,command),/inactive/)
    assert.throws(()=>owner.challenge(second.binding,command),/denied/)
    assert.throws(()=>owner.revoke(first.binding),/inactive/)
    owner.close()
    owner=reopen(3)
    assert.throws(()=>owner.challenge(second.binding,{...command,requestId:'first'}),/consumed/)
    assert.deepEqual(owner.inventory(),[second.binding])
    assert.deepEqual(sent,[])
  })
  test('W19 lost witness acknowledgment quarantines the local reservation before dispatch',t=>{
    const {root,path,cleanup}=setup()
    const store=localAnchor(join(root,'head.sqlite')),sent=[]
    let lost=false
    const owner=open(path,{current:store.current,replace(...args){
      const ok=store.replace(...args)
      if(lost)throw Error('reply lost')
      return ok
    }},true,1,sent)
    t.after(()=>{owner.close();store.close();cleanup()})
    const {binding,prove}=install(owner,'first')
    const pending=owner.challenge(binding,command)
    lost=true
    assert.throws(()=>prove(pending),/reply lost/)
    assert.throws(()=>owner.inventory(),/closed/)
    assert.throws(()=>open(path,store,false,1,sent),/continuity mismatch/)
    assert.deepEqual(sent,[])
  })
}
