// AW13. Keep the trusted fixed stdio path. Only the disposable test copy
// runs beside an adverse peer. No transport factory or path is exposed.
import test from 'node:test'
import assert from 'node:assert/strict'
import {copyFileSync,mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

for(const mode of ['version','expired','repeated','renamed','malformed','lost']){
  test('AW13 fixed stdio refuses '+mode+' without reconnect or replay',{skip:!process.env.ZEBOT_MCP_STAGE},async t=>{
    const dir=mkdtempSync(join(tmpdir(),'ze-stdio-'))
    t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:6}))
    const module=join(dir,'session.mjs')
    copyFileSync(new URL('../packages/mcp/session.mjs',import.meta.url),module)
    copyFileSync(new URL('./W13-stdio-peer.mjs',import.meta.url),join(dir,'peer.mjs'))
    writeFileSync(join(dir,'case.txt'),mode,{flag:'wx'})
    const {connectPeer}=await import(pathToFileURL(module).href)
    const open=()=>connectPeer({kind:'stdio'},()=>true)
    if(mode==='version')await assert.rejects(open())
    else{
      const session=await open()
      try{
        assert.ok(session.discover()['tools/echo'])
        await assert.rejects(session.invoke('tools/call','echo'))
        assert.notEqual(session.health().state,'ready')
        assert.throws(()=>session.discover())
        await assert.rejects(session.invoke('tools/call','echo'),/Denied/)
      }finally{await session.close()}
    }
    const methods=readFileSync(join(dir,'methods.txt'),'utf8').trim().split('\n')
    assert.equal(methods.filter(m=>m==='initialize').length,1)
    assert.equal(methods.filter(m=>m==='tools/call').length,mode==='lost'?1:0)
    assert.equal(methods.filter(m=>m==='tools/list').length,
      mode==='version'?0:mode==='malformed'?3:4)
  })
}
