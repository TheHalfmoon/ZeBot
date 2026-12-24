import assert from 'node:assert/strict'
import {lstatSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

// Only the independent runner imports this file. It does not query the host DB,
// accept a receipt total or share the host's renderer or arithmetic.
export type Expectation='empty'|'held'|'verified'|'revoked'|'rejected'|'expired'|'cancelled'|'conflict'
export type Snapshot={state:string,writers:number,decisions:number}
export function observe(path:string, snapshot:Snapshot, expected:Expectation,unavailable=false){
  const files=readdirSync(path)
  assert.equal(snapshot.writers,1,'writer count')
  assert.equal(snapshot.decisions,expected==='empty'?0:1,'decision count')
  assert.ok(files.length<=1,'duplicate target effect')
  assert.equal(files.length,expected==='verified'||expected==='rejected'||unavailable?1:0,'artifact count')
  assert.equal(snapshot.state,expected,'wrong final state')
  for(const entry of files){
    const file=join(path,entry)
    assert.ok(lstatSync(file).isFile(),'artifact is not a regular file')
    const data=JSON.parse(readFileSync(file,'utf8'))
    assert.equal(data.effect,'evt1','wrong receipt binding')
    assert.equal(data.currency,'SAR')
    assert.deepEqual(data.net,[6500,3000])
    if(expected==='rejected')assert.equal(data.total,9501,'invalid planted fault')
    else assert.equal(data.total,9500,'wrong total')
  }
}
export function calibrate(){
  const root=mkdtempSync(join(tmpdir(),'ze-controls-'))
  const ok={state:'verified',decisions:1,writers:1}
  const plant=(file:string,total:number)=>writeFileSync(join(root,file),JSON.stringify({
    effect:'evt1',currency:'SAR',net:[6500,3000],total
  }))
  try{
    observe(root,{...ok,state:'held'},'held')
    assert.throws(()=>observe(root,ok,'verified'),/artifact count/)
    plant('first.json',9501)
    assert.throws(()=>observe(root,ok,'verified'),/wrong total/)
    plant('first.json',9500)
    observe(root,ok,'verified')
    assert.throws(()=>observe(root,{...ok,writers:2},'verified'),/writer/)
    assert.throws(()=>observe(root,{...ok,decisions:2},'verified'),/decision/)
    plant('second.json',9500)
    assert.throws(()=>observe(root,ok,'verified'),/duplicate/)
    return {verified:true,refused:5,accepted:2}
  }finally{rmSync(root,{recursive:true,force:true})}
}
