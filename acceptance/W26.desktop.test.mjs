// W39 private worker channel and W30 SQLite observer. No model or network.
import test from 'node:test'
import assert from 'node:assert/strict'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {openChat} from '../apps/shell/chat.mjs'

function profile(t){
  const root=mkdtempSync(join(tmpdir(),'ze-sheet-'))
  t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:4}))
  return root
}
const row={id:'price',label:'Price',minor:1234,unit:'SAR',annotation:'Keep my edit'}
const draft={title:'سعر',notes:'Private sheet note',rows:[row]}
const read=id=>({op:'sheet',action:'read',id})
const save=(id,base,notes=draft.notes)=>({op:'sheet',action:'save',id,base,draft:{...draft,notes}})

test('W26 local sheet persists independent versions and conflicts, stays out of transfers and disappears with its thread',t=>{
  const root=profile(t)
  let chat=openChat(root)
  try{
    const id=chat.run().current.id
    assert.deepEqual(chat.run(read(id)),{history:[],sheet:null})
    const first=chat.run(save(id,0))
    assert.match(first.sheet.digest,/^[a-f0-9]{64}$/)
    assert.deepEqual(first.sheet,{...draft,revision:1,digest:first.history[0].digest})
    const next=chat.run(save(id,1,'second'))
    const conflict=chat.run(save(id,1,'separate'))
    assert.equal(conflict.sheet.notes,'separate')
    assert.deepEqual(conflict.history.map(r=>[r.revision,r.base,r.conflict]),[[3,1,true],[2,1,false],[1,0,false]])
    assert.deepEqual(chat.run(read(id)).sheet,next.sheet)
    assert.deepEqual(chat.run({...read(id),version:1}).sheet,first.sheet)
    assert.throws(()=>chat.run(save(id,3)))
    assert.ok(!JSON.stringify([chat.run(),chat.context(),chat.run({op:'export',id})]).includes(draft.notes))
    chat.close();chat=openChat(root)
    assert.deepEqual(chat.run({...read(id),version:3}),conflict)
    const other=chat.run({op:'new'}).current.id
    assert.throws(()=>chat.run(read(id)))
    assert.throws(()=>chat.run(save(id,2)))
    assert.deepEqual(chat.run(read(other)),{history:[],sheet:null})
    assert.throws(()=>chat.run({...read(other),version:1}))
    const separate=chat.run(save(other,0))
    assert.notEqual(separate.sheet.digest,first.sheet.digest)
    chat.run({op:'select',id})
    chat.run({op:'delete'})
    assert.deepEqual(chat.run(read(other)),separate)
    assert.throws(()=>chat.run(read(id)))
  }finally{chat.close()}
  const db=new DatabaseSync(join(root,'conversations.sqlite'),{readOnly:true})
  try{
    assert.equal(db.prepare('SELECT count(*) n FROM artifact_revisions').get().n,1)
    for(const name of ['artifact_links','artifact_choices'])
      assert.equal(db.prepare('SELECT count(*) n FROM '+name).get().n,0)
  }finally{db.close()}
})
test('W26 only direct SAR rows, private active focus and exact operations',t=>{
  const chat=openChat(profile(t))
  try{
    const id=chat.run().current.id
    for(const patch of [{unit:'USD'},{minor:1.1},{citation:{source:'other',page:1,line:1}},{sum:['other']},
      {share:true},{annotation:'password=test'}])
      assert.throws(()=>chat.run({...save(id,0),draft:{...draft,rows:[{...row,...patch}]}}))
    const rows=Array.from({length:13},(_,i)=>({...row,id:'r'+i}))
    for(const bad of [{...read(id),action:'share'},{...read(id),version:0},{...read(id),base:1},
      {...save(id,0),version:2},save(id,-1),save(id,999),{...save(id,0),draft:{...draft,rows}}])
      assert.throws(()=>chat.run(bad))
    assert.equal(chat.run(read(id)).history.length,0)
    assert.equal(chat.run({...save(id,0),draft:{...draft,rows:rows.slice(0,12)}}).sheet.rows.length,12)
    chat.run({op:'archive'})
    assert.throws(()=>chat.run(read(id)))
    assert.throws(()=>chat.run(save(id,1)))
    chat.run({op:'archive'})
    const route={provider:'ollama',model:'local:sample'}
    const current=chat.run({op:'configure',...route}).current
    chat.run({op:'start',text:'test'})
    assert.throws(()=>chat.run(save(current.id,0)))
    chat.run({op:'finish',text:'done'})
    chat.run({op:'disconnect'})
    assert.throws(()=>chat.run(read(current.id)))
    const bot=chat.run({op:'bot',name:'Sample',...route}).current
    chat.run({op:'pauseBot',id:bot.botId,paused:true})
    assert.throws(()=>chat.run(save(bot.id,0)))
  }finally{chat.close()}
})
test('W26 fork checks authority twice and retains focus revision across sheet saves',async t=>{
  const root=profile(t)
  const worker=fork(new URL('../apps/shell/chat-worker.mjs',import.meta.url),[root],{
    windowsHide:true,execArgv:['--permission','--allow-fs-read='+process.cwd(),'--allow-fs-read='+root,'--allow-fs-write='+root]
  })
  let checks=0,serial=0
  async function send(command){
    const id=++serial
    worker.send({id,command})
    for(;;){
      const [frame]=await once(worker,'message',{signal:AbortSignal.timeout(10000)})
      if(frame.authorityCheck){
        checks++
        worker.send({authorityReply:frame.authorityCheck})
      }else{
        assert.equal(frame.id,id)
        return frame
      }
    }
  }
  try{
    const {current,revision}=(await send({op:'state'})).value
    const command={...save(current.id,0),revision}
    assert.equal((await send({...command,revision:'stale'})).error,'STALE')
    assert.equal((await send(read(current.id))).error,'STALE')
    const first=(await send(command)).value
    assert.equal(first.revision,revision)
    assert.equal(first.sheet.revision,1)
    const second=(await send(command)).value
    assert.equal(second.history[0].conflict,true)
    assert.deepEqual((await send({...read(current.id),revision})).value.sheet,first.sheet)
    assert.equal(checks,6)
    assert.equal((await send({op:'state'})).value.revision,revision)
    const changed=(await send({op:'new',revision})).value
    assert.equal((await send(command)).error,'STALE')
    assert.ok((await send({...command,revision:changed.revision})).error)
  }finally{
    if(worker.connected){
      const exited=once(worker,'exit')
      worker.disconnect()
      await exited
    }
  }
})

test('W26 exclusive workbook export binds an exact saved version and escapes labels',async t=>{
  const root=profile(t),chat=openChat(root)
  const {default:files}=await import('../packages/report/transfer.cjs')
  const {readFileSync}=await import('node:fs')
  try{
    const id=chat.run().current.id
    const request=save(id,0)
    request.draft.rows=[{...row,label:'=SUM(3) <tag> & <Cell>'}]
    const {sheet}=chat.run(request)
    const command={op:'sheet',id,action:'export',version:1,digest:sheet.digest,language:'ar'}
    chat.run(save(id,1,'later revision'))
    const {data}=chat.run(command)
    assert.match(data,/urn:schemas-microsoft-com:office:spreadsheet/)
    assert.match(data,/&lt;tag&gt; &amp; &lt;Cell&gt;/)
    assert.doesNotMatch(data,/later revision|ss:Formula|<tag>/)
    for(const patch of [{language:'xx'},{version:2},{digest:'wrong'},{version:undefined},{data:'replacement'}])
      assert.throws(()=>chat.run({...command,...patch}))
    const target=join(root,'report.xml')
    assert.throws(()=>files.save(target,data))
    assert.throws(()=>files.saveWorkbook(join(root,'report.json'),data))
    assert.equal(files.saveWorkbook(target,data).saved,true)
    assert.equal(readFileSync(target,'utf8'),data)
    assert.throws(()=>files.saveWorkbook(target,data))
    assert.throws(()=>files.load(target))
  }finally{chat.close()}
})
