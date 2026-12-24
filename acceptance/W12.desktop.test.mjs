import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdirSync,cpSync,mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,copyFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openMemories,openDesktopMemories} from '../packages/memory/desktop.mjs'

const windows={skip:process.platform!=='win32'}
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'ze-memory-ui-'))
  let store
  t.after(()=>{store?.close();rmSync(root,{recursive:true,force:true,maxRetries:5})})
  function reopen(){
    store?.close()
    store=openMemories(root)
    return store
  }
  reopen()
  return {root,reopen,close:()=>store.close(),
    run:(command,bot='ze')=>store.run(command,bot).items,
    path:name=>join(root,readFileSync(join(root,'memory.active'),'utf8'),name)}
}

test('W12 desktop clears only the confirmed audience and exact revisions',windows,t=>{
  const {run,reopen}=setup(t)
  const add=(scope,text,bot)=>run({op:'add',scope,text},bot)
  const [other]=add('bot','Other private note','other')
  const [first]=add('bot','First private note')
  const clear=(scope,items)=>({op:'clear',scope,versions:items.map(({id,revision})=>({id,revision}))})
  const prior=clear('bot',[first])
  const both=add('bot','Second private note')
  const stale=clear('bot',both)
  assert.throws(()=>run(prior))
  assert.throws(()=>run(stale,'other'))
  const corrected=run({op:'edit',id:both[1].id,revision:1,text:'Corrected note'})
  const shared=add('shared','Shared note').find(m=>m.scope==='shared')
  const all=run({op:'list'})
  for(const request of [stale,clear('bot',[first,shared]),clear('shared',[other]),clear('shared',[])]){
    assert.throws(()=>run(request))
    assert.deepEqual(run({op:'list'}),all)
  }
  assert.deepEqual(run(clear('bot',corrected)),[shared])
  reopen()
  assert.deepEqual(run({op:'list'}),[shared])
  assert.deepEqual(run({op:'list'},'other'),[other,shared])
  assert.deepEqual(run(clear('shared',[shared])),[])
  reopen()
  assert.deepEqual(run({op:'list'},'other'),[other])
})
test('W12 desktop persists explicit corrections and isolates bot facts on reopen',windows,t=>{
  const {run,reopen,root,path,close}=setup(t)
  const text='Use English for the synthetic briefing.'
  const shared='موعد المشروع التجريبي يوم الأحد'
  const [privateRow]=run({op:'add',scope:'bot',text,days:2})
  assert.equal(privateRow.source,'manual')
  assert.equal(privateRow.revision,1)
  assert.ok(privateRow.expires>Date.now()+86400000)
  const all=run({op:'add',scope:'shared',text:shared})
  const team=all.find(row=>row.scope==='shared')
  assert.equal(all.length,2)
  close()
  for(const file of ['facts.sqlite','ledger.sqlite','key.dpapi','authority/owner.sqlite']){
    const bytes=readFileSync(path(file))
    assert.ok(!bytes.includes(text)&&!bytes.includes(shared))
  }
  reopen()
  assert.deepEqual(run({op:'list'}),all)
  assert.deepEqual(run({op:'list'},'research'),[team])
  const edit={op:'edit',id:privateRow.id,revision:1,text:'Use Arabic for the synthetic briefing.'}
  assert.throws(()=>run(edit,'research'))
  assert.throws(()=>run({...edit,scope:'shared'}))
  assert.throws(()=>run({op:'delete',id:privateRow.id,revision:1},'research'))
  const corrected=run(edit).find(row=>row.id===privateRow.id)
  assert.equal(corrected.revision,2)
  assert.equal(corrected.expires,privateRow.expires)
  assert.equal(corrected.text,edit.text)
  assert.throws(()=>run(edit))
  assert.throws(()=>run({op:'delete',id:privateRow.id,revision:1}))
  reopen()
  assert.deepEqual(run({op:'list'}).find(row=>row.id===privateRow.id),corrected)
  close()
  const backup=join(root,'snapshot')
  copyFileSync(path('facts.sqlite'),backup)
  reopen()
  run({op:'delete',id:team.id,revision:1},'research')
  assert.deepEqual(run({op:'list'}),[corrected])
  run({op:'delete',id:corrected.id,revision:2})
  close()
  copyFileSync(backup,path('facts.sqlite'))
  reopen()
  assert.deepEqual(run({op:'list'}),[])
  assert.deepEqual(run({op:'list'},'research'),[])
})

test('W12 desktop rejects source forgery and refuses missing keys without reprovisioning',windows,t=>{
  const {run,reopen,close,path}=setup(t)
  const add={op:'add',text:'A synthetic project',scope:'bot'}
  for(const patch of [{text:'password: synthetic'},{source:'report-01'},{scope:'all'},{days:0},{days:366},{id:'chosen'}])
    assert.throws(()=>run({...add,...patch}))
  assert.throws(()=>run(add,'../other'))
  assert.deepEqual(run({op:'list'}),[])
  close()
  assert.throws(()=>run(add))
  renameSync(path('key.dpapi'),path('previous.dpapi'))
  assert.throws(reopen)
  assert.equal(existsSync(path('key.dpapi')),false)
})

test('W12 an older data-only restore reports missing corrections without reviving deleted notes',windows,t=>{
  const base=mkdtempSync(join(tmpdir(),'ze-partial-'))
  const root=join(base,'profile'),prior=join(base,'prior'),current=join(base,'current')
  mkdirSync(root)
  let store=openDesktopMemories(root)
  t.after(()=>{store.close();rmSync(base,{recursive:true,force:true,maxRetries:5})})
  const facts=join(root,readFileSync(join(root,'memory.active'),'utf8'),'facts.sqlite')
  const run=(command,bot='ze')=>store.run(command,bot)
  const add=text=>run({op:'add',scope:'bot',text}).items.at(-1)
  const a=add('Old reminder'),b=add('Deleted reminder'),c=add('Current reminder')
  store.close()
  copyFileSync(facts,prior)
  store=openDesktopMemories(root)
  run({op:'edit',id:a.id,revision:1,text:'Updated reminder'})
  const expected=run({op:'delete',id:b.id,revision:1})
  store.close()
  copyFileSync(facts,current)
  copyFileSync(prior,facts)
  store=openDesktopMemories(root)
  const partial={items:[c],continuity:'separate',incomplete:true}
  assert.deepEqual(run({op:'list'}),partial)
  assert.deepEqual(run({op:'list'},'other'),{...partial,items:[]})
  assert.throws(()=>run({op:'clear',scope:'bot',versions:[{id:c.id,revision:1}]}))
  assert.deepEqual(run({op:'list'}),partial)
  store.close()
  copyFileSync(current,facts)
  store=openDesktopMemories(root)
  assert.equal(expected.incomplete,undefined)
  assert.deepEqual(run({op:'list'}),expected)
})

test('W12 Windows desktop refuses a full pre-deletion profile restore with its DPAPI envelope',windows,t=>{
  const base=mkdtempSync(join(tmpdir(),'ze-checkpoint-'))
  const root=join(base,'profile'),prior=join(base,'prior'),current=join(base,'current')
  mkdirSync(root)
  let store
  t.after(()=>{store?.close();rmSync(base,{recursive:true,force:true,maxRetries:5})})
  store=openDesktopMemories(root)
  const view=store.run({op:'add',scope:'bot',text:'Synthetic reminder for Tuesday'},'ze')
  assert.equal(view.continuity,'separate')
  const [item]=view.items
  store.close()
  cpSync(root,prior,{recursive:true})
  store=openDesktopMemories(root)
  assert.deepEqual(store.run({op:'list'},'ze').items,[item])
  store.run({op:'delete',id:item.id,revision:item.revision},'ze')
  store.close()
  renameSync(root,current)
  renameSync(prior,root)
  assert.throws(()=>openDesktopMemories(root))
  assert.throws(()=>openMemories(root))
  renameSync(root,prior)
  renameSync(current,root)
  store=openDesktopMemories(root)
  assert.deepEqual(store.run({op:'list'},'ze').items,[])
  store.close()
  const pointer=join(root,'memory.active')
  renameSync(pointer,pointer+'.old')
  assert.throws(()=>openDesktopMemories(root))
  renameSync(pointer+'.old',pointer)
  renameSync(root+'.memory-head.sqlite',join(base,'original'))
  assert.throws(()=>openDesktopMemories(root))
  assert.equal(existsSync(root+'.memory-head.sqlite'),false)
})

test('W12 Windows desktop keeps existing unanchored profiles readable and clearly labeled',windows,t=>{
  const {run,root,close}=setup(t)
  const saved=run({op:'add',scope:'bot',text:'Legacy synthetic project'})
  close()
  const next=openDesktopMemories(root)
  try{
    assert.deepEqual(next.run({op:'list'},'ze'),{items:saved,continuity:'legacy'})
    assert.equal(existsSync(root+'.memory-head.sqlite'),false)
  }finally{next.close()}
})

test('W12 desktop resumes initial head publication and leaves abandoned first attempts isolated',windows,t=>{
  const base=mkdtempSync(join(tmpdir(),'ze-provision-'))
  const root=join(base,'profile')
  mkdirSync(root)
  let store
  t.after(()=>{store?.close();rmSync(base,{recursive:true,force:true,maxRetries:5})})
  const head=root+'.memory-head.sqlite'
  const abandoned=head+'.memory-v2-00000000-0000-0000-0000-000000000000'
  writeFileSync(abandoned,'partial')
  store=openDesktopMemories(root)
  store.close()
  assert.equal(readFileSync(abandoned,'utf8'),'partial')
  const staged=head+'.'+readFileSync(join(root,'memory.active'),'utf8')
  renameSync(head,staged)
  store=openDesktopMemories(root)
  assert.equal(store.run({op:'list'},'ze').continuity,'separate')
  assert.ok(existsSync(head)&&!existsSync(staged))
  assert.throws(()=>openDesktopMemories(root+':stream'))
})

test('W12 Windows explicit duration survives reopen and observed expiry survives clock reversal',windows,t=>{
  const parent=mkdtempSync(join(tmpdir(),'ze-expiry-'))
  const root=join(parent,'profile')
  mkdirSync(root)
  const start=Date.now(),day=86400000
  t.mock.timers.enable({apis:['Date'],now:start})
  let store=openDesktopMemories(root)
  t.after(()=>{store.close();rmSync(parent,{recursive:true,force:true,maxRetries:5})})
  const run=(command,bot='ze')=>store.run(command,bot).items
  const reopen=()=>{store.close();store=openDesktopMemories(root)}
  const [note]=run({op:'add',scope:'bot',text:'Preview the example schedule.'})
  const edit={op:'edit',id:note.id,revision:1,text:'Preview the revised example schedule.'}
  for(const days of [0,366,0.5,'7',null])assert.throws(()=>run({...edit,days}))
  t.mock.timers.tick(day)
  const [edited]=run(edit)
  assert.equal(edited.expires,start+30*day)
  const change={...edit,revision:2,days:7}
  assert.throws(()=>run(change,'other'))
  const [shorter]=run(change)
  assert.equal(shorter.expires,start+8*day)
  reopen()
  assert.deepEqual(run({op:'list'}),[shorter])
  assert.throws(()=>run(change))
  t.mock.timers.tick(7*day-1)
  assert.deepEqual(run({op:'list'}),[shorter])
  t.mock.timers.tick(1)
  assert.deepEqual(run({op:'list'}),[])
  t.mock.timers.setTime(start+day)
  reopen()
  assert.deepEqual(run({op:'list'}),[])
  assert.throws(()=>run({...change,revision:3,days:30}))
})

test('W12 loss of only the sealed data file permits explicit repair against surviving deletion authority',windows,t=>{
  const base=mkdtempSync(join(tmpdir(),'ze-memory-loss-'))
  const root=join(base,'profile')
  mkdirSync(root)
  let store=openDesktopMemories(root)
  t.after(()=>{store.close();rmSync(base,{recursive:true,force:true,maxRetries:5})})
  const home=join(root,readFileSync(join(root,'memory.active'),'utf8'))
  const facts=join(home,'facts.sqlite'),ledger=join(home,'ledger.sqlite'),key=join(home,'key.dpapi')
  const run=command=>store.run(command,'ze')
  const [a]=run({op:'add',scope:'bot',text:'Keep the example itinerary'}).items
  const b=run({op:'add',scope:'shared',text:'Discard the example reminder'}).items.at(-1)
  const {data}=store.recoveryFile()
  store.close()
  copyFileSync(ledger,join(base,'stale-ledger'))
  store=openDesktopMemories(root)
  run({op:'delete',id:b.id,revision:b.revision})
  store.close()
  renameSync(facts,join(base,'detached'))
  const refuse=()=>{
    assert.throws(()=>openDesktopMemories(root))
    assert.equal(existsSync(facts),false)
  }
  for(const path of [key,ledger,root+'.memory-head.sqlite']){
    renameSync(path,path+'.absent')
    refuse()
    renameSync(path+'.absent',path)
  }
  for(const path of [facts+'-journal',ledger+'-wal',facts+'-mj-test']){
    writeFileSync(path,'pending',{flag:'wx'})
    refuse()
    assert.equal(readFileSync(path,'utf8'),'pending')
    renameSync(path,join(base,path.slice(home.length+1)))
  }
  renameSync(ledger,join(base,'latest-ledger'))
  copyFileSync(join(base,'stale-ledger'),ledger)
  refuse()
  copyFileSync(join(base,'latest-ledger'),ledger)
  store=openDesktopMemories(root)
  assert.deepEqual(run({op:'list'}),{items:[],incomplete:true,continuity:'separate'})
  assert.throws(()=>store.recoveryFile())
  assert.deepEqual(store.recoveryFile(data),{restored:1})
  store.close()
  store=openDesktopMemories(root)
  assert.deepEqual(run({op:'list'}),{items:[a],continuity:'separate'})
})
test('W12 desktop repair accepts only missing live rows, keeps bot scopes and refuses direct renderer access',windows,t=>{
  const base=mkdtempSync(join(tmpdir(),'ze-repair-')),root=join(base,'profile')
  mkdirSync(root)
  let store=openDesktopMemories(root)
  t.after(()=>{store.close();rmSync(base,{recursive:true,force:true,maxRetries:5})})
  const run=(command,bot='ze')=>store.run(command,bot)
  const facts=join(root,readFileSync(join(root,'memory.active'),'utf8'),'facts.sqlite')
  const prior=join(base,'prior')
  const a=run({op:'add',scope:'bot',text:'Old reminder'}).items[0]
  store.close()
  copyFileSync(facts,prior)
  store=openDesktopMemories(root)
  run({op:'edit',id:a.id,revision:1,text:'Updated reminder'})
  const b=run({op:'add',scope:'shared',text:'Deleted reminder'}).items.at(-1)
  run({op:'add',scope:'bot',text:'Other reminder'},'other')
  const {data}=store.recoveryFile()
  assert.ok(!data.includes('reminder'))
  assert.equal(JSON.parse(data).rows.length,3)
  run({op:'delete',id:b.id,revision:1})
  store.close()
  copyFileSync(prior,facts)
  store=openDesktopMemories(root)
  assert.equal(run({op:'list'}).incomplete,true)
  assert.throws(()=>store.recoveryFile())
  assert.throws(()=>run({op:'privateMemoryFile',data}))
  for(const invalid of ['{}',data+'!',data.replace('repair.v1','repair.v2')])
    assert.throws(()=>store.recoveryFile(invalid))
  assert.deepEqual(store.recoveryFile(data),{restored:2})
  assert.deepEqual(store.recoveryFile(data),{restored:0})
  store.close()
  store=openDesktopMemories(root)
  const view=run({op:'list'})
  assert.equal(view.incomplete,undefined)
  assert.deepEqual(view.items.map(i=>i.text),['Updated reminder'])
  assert.deepEqual(run({op:'list'},'other').items.map(i=>i.text),['Other reminder'])
  assert.equal(JSON.parse(store.recoveryFile().data).rows.length,2)
})
