// Includes adapted Nod E06 test cases, Copyright 2026 n8n GmbH. See packages/memory/NOD-LICENSE.txt and NOD-NOTICE.txt.
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {copyFileSync, mkdtempSync, rmSync, readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Memory} from '../packages/memory/index.ts'
import {unsafe} from '../packages/memory/indexer.ts'

const {report, owner, peer} = JSON.parse(readFileSync('fixtures/W12.json','utf8'))
function setup(t) {
  const root = mkdtempSync(join(tmpdir(),'w12-'))
  const file = join(root,'data')
  const ledger = join(root,'protected')
  const members = new Set(['alice','bot','other'])
  const config = {
    profile:'synthetic', file, ledger, now:()=>config.time, time:1,
    active:({subject})=>members.has(subject),
    source:({subject},ref,page)=>subject==='alice' && ref==='report' ? report[page-1] : undefined
  }
  const store = new Memory(config)
  t.after(()=>{store.close(); rmSync(root,{recursive:true,force:true})})
  return {store,config,members,file,backup:join(root,'backup'),replica:join(root,'offline')}
}
const note = {source:'report',page:1,text:report[0],expires:50,consent:true,kind:'project'}
test('W12 audience index rechecks external edits, expiry, erasure and revocation',t=>{
  let writer
  t.after(()=>writer?.close())
  const {store,config,members}=setup(t)
  writer=new Memory(config)
  const shared={...note,readers:[peer.subject]}
  const id=writer.save(owner,shared)
  assert.equal(store.notify(peer,id),note.text)
  members.delete(peer.subject)
  assert.equal(store.notify(peer,id),undefined)
  members.add(peer.subject)
  writer.save(owner,note,{id,rev:1})
  assert.equal(store.notify(peer,id),undefined)
  const additional=writer.save(owner,shared)
  assert.equal(store.notify(peer,additional),note.text)
  writer.erase(owner,additional,1)
  assert.deepEqual(store.export(peer),[])
  assert.equal(store.notify(owner,id),note.text)
  config.time=50
  assert.deepEqual(store.export(owner),[])
  config.time=1
  assert.deepEqual(store.export(owner),[])
})
test('W12 a rejected batch restores every earlier fact and tombstone',t=>{
  const {store}=setup(t)
  assert.throws(()=>store.ownerView(owner))
  const first=store.save(owner,note)
  const second=store.save(owner,{...note,page:2,text:report[1]})
  const before=store.export(owner)
  const versions=[{id:first,rev:1},{id:second,rev:1}]
  for(const bad of [[],[versions[0],versions[0]],[versions[0],{id:second,rev:2}]]){
    assert.throws(()=>store.eraseMany(owner,bad))
    assert.deepEqual(store.export(owner),before)
  }
  store.eraseMany(owner,versions)
  assert.deepEqual(store.export(owner),[])
})
test('AW12 stale index, pre-delete data restore and offline reconnect',t=>{
  const {store,file,backup,replica,config} = setup(t)
  const id = store.save(owner,note)
  const keep = store.save(owner,{...note,page:2,text:report[1]})
  store.close()
  copyFileSync(file,backup)
  copyFileSync(file,replica)
  const writer = new Memory(config)
  writer.erase(owner,id,1)
  writer.close()
  for (const [stale,audienceIndex] of [[backup,false],[replica,true]]) {
    copyFileSync(stale,file)
    const restored = new Memory({...config,audienceIndex})
    try {
      assert.deepEqual(restored.search(owner,'31'),[])
      assert.equal(restored.notify(owner,id),undefined)
      assert.equal(restored.summary(owner),report[1])
      assert.deepEqual(restored.export(owner).map(x=>x.id),[keep])
      assert.throws(()=>restored.save(owner,note,{id,rev:1}))
    } finally {restored.close()}
    const db = new DatabaseSync(file,{readOnly:true})
    assert.equal(db.prepare('SELECT count(*) n FROM facts WHERE id=?').get(id).n,0)
    db.close()
  }
  rmSync(config.ledger)
  assert.throws(()=>new Memory(config),/continuity/)
})
test('PI source, consent, private scope, correction, revocation and retention',t=>{
  const {store,members,config} = setup(t)
  for(const bad of [{consent:false},{source:'invented'},{text:'fabricated'},{expires:0},{kind:'credentials'}])
    assert.throws(()=>store.save(owner,{...note,...bad}))
  const id=store.save(owner,note)
  assert.deepEqual(store.export(peer),[])
  assert.deepEqual(store.export({...owner,workspace:'elsewhere'}),[])
  assert.throws(()=>store.erase(peer,id,1))
  store.save(owner,{...note,page:2,text:report[1],readers:['bot']},{id,rev:1})
  assert.throws(()=>store.erase(owner,id,1))
  for(const query of ['invoice','total','42']) {
    const result=store.search(peer,query)
    assert.equal(result[0].page,2)
    assert.equal(result[0].text,report[1])
    assert.equal(result[0].rev,2)
  }
  assert.equal(store.notify(peer,id),report[1])
  assert.deepEqual(store.viewers(owner,id),['alice','bot'])
  members.delete('bot')
  assert.deepEqual(store.viewers(owner,id),['alice'])
  assert.deepEqual(store.export(peer),[])
  config.time=50
  assert.throws(()=>store.erase(owner,id,2))
  config.time=1
  assert.deepEqual(store.export(owner),[])
  assert.equal(store.summary(owner),'')
})
test('reject a bare password selected from a credential-bearing page',t=>{
  const {store,config}=setup(t)
  config.source=()=>'password: example-pass'
  assert.throws(()=>store.save(owner,{...note,text:'example-pass'}),/memory denied/)
  assert.deepEqual(store.export(owner),[])
})
test('PN12 retrieve ten private facts',t=>{
  const {store,config}=setup(t)
  config.source=(_,ref,page)=>'Preference '+page
  for(let page=1;page<=10;page++) store.save(owner,{...note,page,text:'Preference '+page,kind:'preference'})
  assert.equal(store.search(owner,'preference').length,10)
  assert.equal(store.search(peer,'preference').length,0)
})
test('E06 Nod personal secret controls',()=>{
  for (const text of [
    'Pays with card 4111 1111 1111 1111.',
    'Backup card 5555-5555-5555-4444',
    'Amex 378282246310005',
    'Old Visa 4222222222222',
    'Old Visa 4222 2222 22222',
    'Card 4111\n1111\n1111\n1111',
    'Card 4111\t1111\t1111\t1111',
    'Card 4111\r\n1111\r\n1111\r\n1111',
    'Card 4111  1111 - 1111  1111',
    'Card 4111 1111 1111 1111 12/27',
    'Ref 7 4111 1111 1111 1111',
    'Dashboard at https://owner:example-pass@example.com/admin',
    'Key sk-fixturefix\ntureABCD1234',
    'Token eyJfixture.fixture\n  .fixturesig',
  ])
    assert.equal(unsafe(text), true, text);
  for (const text of [
    'Favourite thread: https://x.com/example/status/1987654321098765432',
    'Talk recap: https://www.linkedin.com/feed/update/urn:li:activity:7254321098765432109/',
    'Order 12345678901234 arrives Friday.',
    'Cheers,\nSam',
  ])
    assert.equal(unsafe(text), false, text);
});

import {localAnchor} from '../packages/fencing/anchor.ts'
test('W12 independent head refuses restoration of both pre-delete files, lost anchor and scope substitution',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-rollback-'))
  const store=localAnchor(join(root,'authority.sqlite'))
  t.after(()=>{store.close();rmSync(root,{recursive:true,force:true})})
  const file=join(root,'facts'),ledger=join(root,'proof')
  const config={file,ledger,profile:'synthetic',active:()=>true,source:()=>note.text,
    now:()=>1,anchor:{store,scope:'private'}}
  const initial=new Memory(config)
  const id=initial.save(owner,note)
  initial.close()
  for(const name of [file,ledger])copyFileSync(name,name+'.before')
  const live=new Memory(config)
  live.erase(owner,id,1)
  live.close()
  const reopened=new Memory(config)
  assert.deepEqual(reopened.export(owner),[])
  reopened.close()
  assert.throws(()=>new Memory({...config,anchor:undefined}))
  assert.throws(()=>new Memory({...config,anchor:{store,scope:'other'}}))
  for(const name of [file,ledger])copyFileSync(name+'.before',name)
  assert.throws(()=>new Memory(config),/denied/)
})
test('W12 independent head preserves observed expiry on a rejected operation',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-expiry-'))
  const store=localAnchor(join(root,'authority.sqlite'))
  let time=1
  const config={file:join(root,'facts'),ledger:join(root,'guard'),profile:'synthetic',
    active:()=>true,source:()=>note.text,now:()=>time,anchor:{scope:'home',store}}
  const data=new Memory(config)
  t.after(()=>{data.close();store.close();rmSync(root,{recursive:true,force:true})})
  data.save(owner,note)
  time=60
  assert.throws(()=>data.save(owner,note))
  data.close()
  time=1
  const reopened=new Memory(config)
  try{assert.deepEqual(reopened.export(owner),[])}finally{reopened.close()}
})

test('W12 failed external expiry commit fences the local profile across clock reversal and reopen',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-fence-'))
  const store=localAnchor(join(root,'head'))
  let time=1,available=true
  const boundary={current:store.current,replace:(...args)=>available&&store.replace(...args)}
  const config={file:join(root,'facts'),ledger:join(root,'guard'),profile:'synthetic',
    active:()=>true,source:()=>note.text,now:()=>time,anchor:{scope:'home',store:boundary}}
  const data=new Memory(config)
  t.after(()=>{data.close();store.close();rmSync(root,{recursive:true,force:true})})
  data.save(owner,note)
  time=60
  available=false
  assert.throws(()=>data.export(owner))
  data.close()
  time=1
  available=true
  assert.throws(()=>new Memory(config),/denied/)
})
