// Adapt W12.owner and W12.repair with W11's role fixtures. Local SQLite only.
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openOwner} from '../apps/owner/index.ts'
import {localAnchor} from '../packages/fencing/anchor.ts'
import {openOwnerMemory} from '../packages/memory/index.ts'
import {protectedResearch} from '../packages/research/protected.ts'

const plan={question:'Compare the two pages',targets:[1,2].map(page=>({claim:'amount',source:'report',page,line:1}))}
const actor=subject=>({workspace:'demo',subject})
const alice=actor('alice')
function setup(t){
  const root=mkdtempSync(join(tmpdir(),'w23-protected-'))
  for(const name of ['owner','proof'])mkdirSync(join(root,name))
  const owner=openOwner({database:join(root,'owner','owner.sqlite'),witnessDirectory:join(root,'proof'),
    workspace:'demo',ownerKey:'owner-key-1',profile:'profile-synthetic',wallClock:()=>1000})
  const db=new DatabaseSync(':memory:')
  const store=localAnchor(join(root,'anchor.sqlite'))
  const docs={report:['SAR 31.00','SAR 39.00'],private:['Sibling-only amount']}
  const grantFor=subject=>'memory-'+subject
  const config={workspace:'demo',file:join(root,'facts'),ledger:join(root,'ledger'),key:randomBytes(32),
    now:()=>1000,source:(_,id,page)=>docs[id]?.[page-1],anchor:{scope:'demo',store},grantFor:a=>grantFor(a.subject)}
  let memory=openOwnerMemory(owner,config)
  t.after(()=>{memory.close();config.key.fill(0);store.close();db.close();owner.close()
    rmSync(root,{recursive:true,force:true,maxRetries:4})})
  for(const subject of ['alice','research','sibling'])
    assert.ok(owner.addGrant({subject,id:grantFor(subject),scopeRef:'memory',device:'desktop',version:1,expires:5000}).ok)
  const save=(source,page,readers,previous)=>memory.save(alice,{source,page,kind:'knowledge',consent:true,
    expires:4000,text:docs[source][page-1],readers},previous)
  const ids=[1,2].map(page=>save('report',page,['research']))
  const sibling=save('private',1,['sibling'])
  const bots=['ze','research','sibling'].map((id,i)=>({
    id,name:id,role:['main','researcher','secretary'][i],persona:id,language:'en',voice:'default',
    instructions:'Review approved documents',tools:[],connections:[],permissions:[],revision:1,fallback:'off',
    delegates:i?[]:['research','sibling'],maxTokensPerSession:100,maxCost:0,
    selection:{instanceId:id,account:'account-'+id,provider:'local',model:'model-'+id,
      endpoint:'http://127.0.0.1/',credential:'oskey:'+id,context:32,version:'v1',enabled:true,microUnitsPerToken:0}
  }))
  const env={authorized:true,generation:1}
  const routes=structuredClone(bots.map(p=>p.selection))
  const open=(extra={})=>protectedResearch({db,owner,workspace:'demo',principal:'alice',researcher:'research',
    profiles:()=>bots,available:()=>routes,grantFor,authorize:()=>env.authorized,generation:()=>env.generation,
    memory,documents:new Map([['report',ids],['private',[sibling]]]),...extra})
  const backup=join(root,'cache')
  return {open,owner,env,bots,routes,ids,db,get memory(){return memory},
    correct(){docs.report[0]='SAR 42.00';save('report',1,['research'],{id:ids[0],rev:1})},
    backup(){
      memory.close()
      copyFileSync(config.file,backup)
      assert.equal(readFileSync(backup).includes('SAR 42.00'),false)
      memory=openOwnerMemory(owner,config)
      env.generation++
    },
    reconnect(){
      memory.close()
      copyFileSync(backup,config.file)
      memory=openOwnerMemory(owner,config)
      env.generation++
    }}
}
test('PB04 W11 pins one Researcher handoff and the W12 reader cannot inherit sibling access',async t=>{
  const f=setup(t)
  assert.throws(()=>f.open({researcher:'sibling'}))
  f.env.authorized=false
  assert.throws(()=>f.open())
  f.env.authorized=true
  const research=f.open()
  const ticket=await research.handoff('review',plan)
  assert.deepEqual(ticket,{request:'review',profile:'research',role:'researcher',generation:1})
  assert.deepEqual(f.db.prepare('SELECT bot FROM team_scopes WHERE request=? ORDER BY bot').all('review')
    .map(r=>r.bot),['research','ze'])
  assert.equal(f.db.prepare("SELECT count(*) n FROM team_holds WHERE status='settled'").get().n,1)
  const bundle=research.read(ticket,plan)
  assert.equal(bundle.profile,'research')
  assert.equal(bundle.role,'Researcher')
  assert.deepEqual(bundle.contradictions,['amount'])
  assert.throws(()=>research.read({...ticket},plan))
  assert.throws(()=>f.open().read(ticket,plan))
  await assert.rejects(research.handoff('review',plan))
  assert.equal(f.memory.summary(actor('sibling')),'Sibling-only amount')
  assert.doesNotMatch(f.memory.summary(actor('research')),/Sibling/)
  await assert.rejects(research.handoff('private',{...plan,targets:[{...plan.targets[0],source:'private'}]}))
  f.routes[1].account='other'
  assert.throws(()=>research.read(ticket,plan))
  f.routes[1].account='account-research'
  f.bots[1].revision++
  assert.throws(()=>research.read(ticket,plan))
})
test('PI09 corrected W12 span disappears across warm index, backup restore and old cache reconnect',async t=>{
  const f=setup(t)
  const research=f.open()
  const old=await research.handoff('old',plan)
  assert.equal(research.read(old,plan).spans[0].quote,'SAR 31.00')
  f.correct()
  assert.throws(()=>research.read(old,plan))
  const corrected=await research.handoff('updated',plan)
  const span=research.read(corrected,plan).spans[0]
  assert.deepEqual([span.page,span.quote,span.revision],[1,'SAR 42.00',2])
  f.backup()
  const live=f.open()
  const ticket=await live.handoff('fresh',plan)
  assert.equal(live.read(ticket,plan).spans[0].quote,'SAR 42.00')
  f.memory.eraseMany(alice,f.ids.map((id,i)=>({id,rev:i?1:2})))
  assert.throws(()=>live.read(ticket,plan))
  for(let n=0;n<3;n++){
    if(n)f.reconnect()
    for(const reader of [alice,actor('research')]){
      assert.deepEqual(f.memory.search(reader,'SAR'),[])
      assert.doesNotMatch(f.memory.summary(reader),/SAR/)
      assert.equal(f.memory.export(reader).some(row=>row.source==='report'),false)
      for(const id of f.ids)assert.equal(f.memory.notify(reader,id),undefined)
    }
    const current=f.open()
    assert.throws(()=>current.read(ticket,plan))
    await assert.rejects(current.handoff('stale'+n,plan))
  }
})
test('PB04 generation changes during handoff and owner grant revocation fence release',async t=>{
  const f=setup(t)
  const pending=f.open().handoff('pending',plan)
  f.env.generation++
  await assert.rejects(pending)
  const research=f.open()
  const ticket=await research.handoff('ready',plan)
  research.withdraw(ticket)
  assert.throws(()=>research.read(ticket,plan))
  const next=await research.handoff('next',plan)
  assert.ok(f.owner.revokeGrant('memory-research').ok)
  assert.throws(()=>research.read(next,plan))
  assert.throws(()=>f.open())
  assert.deepEqual(f.memory.export(actor('research')),[])
})
test('PI09 erasure during local dispatch prevents a stale receipt within the same generation',async t=>{
  const f=setup(t)
  const pending=f.open().handoff('inflight',plan)
  f.memory.erase(alice,f.ids[0],1)
  await assert.rejects(pending)
  assert.equal(f.env.generation,1)
  const current=f.open()
  const ticket=await current.handoff('surviving',plan)
  const bundle=current.read(ticket,plan)
  assert.deepEqual(bundle.spans.map(span=>span.page),[2])
  assert.deepEqual(bundle.omissions.map(o=>o.page),[1])
  assert.deepEqual(bundle.subtotals,[])
})
