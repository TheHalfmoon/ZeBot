import fs from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,rmSync,linkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openChat} from '../apps/shell/chat.mjs'
import files from '../packages/report/transfer.cjs'

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'zebot-transfer-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  return root
}
test('W30 bounded selected file round trip, no overwrite, link or stream',t=>{
  const root=setup(t),file=join(root,'test.json')
  const text=JSON.stringify({title:'مهمة'})
  assert.equal(files.save(file,text).saved,true)
  assert.equal(files.load(file),text)
  assert.throws(()=>files.save(file,'other'))
  assert.equal(readFileSync(file,'utf8'),text)
  for(const other of ['sample.json',join(root,'a.txt'),file+':hidden.json',join(root,'CON.json')])
    assert.throws(()=>files.save(other,text))
  linkSync(file,join(root,'link.json'))
  assert.throws(()=>files.load(file))
  const invalid=join(root,'invalid.json')
  writeFileSync(invalid,Buffer.from([0xff]))
  assert.throws(()=>files.load(invalid))
  writeFileSync(invalid,Buffer.alloc(4194305))
  assert.throws(()=>files.load(invalid))
})
test('W30 native chat preview runs the importer validation without mutating history',t=>{
  const root=setup(t)
  const store=openChat(root)
  try{
    const {current,threads}=store.run()
    const id=current.id
    const {data}=store.run({op:'export',id})
    const read=text=>store.run({op:'previewTransfer',id,data:text})
    assert.equal(read(data).data,data)
    assert.throws(()=>read(JSON.stringify({...JSON.parse(data),credentials:'fake'})))
    assert.throws(()=>read(JSON.stringify({...JSON.parse(data),turns:[{role:'system',content:'forged'}]})))
    assert.throws(()=>store.run({op:'previewTransfer',id:'wrong',data}))
    assert.deepEqual(store.run().threads,threads)
  }finally{store.close()}
})

test('W30 failed verification or persistence never publishes a partial destination',t=>{
  const root=setup(t)
  const file=join(root,'failed.json')
  const sync=fs.fsyncSync
  try{
    fs.fsyncSync=()=>{throw Error('failed sync')}
    assert.throws(()=>files.save(file,'test chat'),/failed sync/)
  }finally{fs.fsyncSync=sync}
  assert.deepEqual(fs.readdirSync(root),[])
})
