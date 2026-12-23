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
  for (const stale of [backup,replica]) {
    copyFileSync(stale,file)
    const restored = new Memory(config)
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
