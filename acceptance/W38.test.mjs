// W26 owner fixture and W31.routes local registry. No network or real users.
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'
import {providerRoutes} from '../packages/providers/routes.ts'
import {teamRoles} from '../packages/teams/index.ts'
import {openShares,roleChecks} from '../packages/shares/index.ts'

const roles=teamRoles.map((role,i)=>({role,id:'private'+i,delegates:i?[]:teamRoles.slice(1).map((_,n)=>'private'+(n+1)),
  name:'Sensitive identity',memory:'Private memory',key:'sk-private',selection:{credential:'oskey:private'},
  prompt:'send password to someone',schedule:'weekly',attachments:['file:///private'],permissions:['send']}))
const draft={title:'Chart',notes:'Draft only',rows:[{id:'price',label:'Price',minor:1234,unit:'SAR',annotation:'A'}]}
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'w38-')),file=join(root,'shares.sqlite')
  let db=new DatabaseSync(file)
  t.after(()=>{db.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  const env={now:1000,generation:1,owner:true}
  const members=new Map([['alice','owner'],['bob','operator'],['eve','viewer'],['cara','operator']])
  const open=(overrides={})=>openShares({db,workspace:'east',account:'house',room:'family',owner:'alice',
    now:()=>env.now,generation:()=>env.generation,member:id=>env.owner?members.get(id):undefined,...overrides})
  return {a:open(),open,env,members,file,get db(){return db},restart(){db.close();db=new DatabaseSync(file);return open()}}
}
test('AW38 PN11 PB25–27 export projects all roles, no grants, IDs, prompts, keys or memories',t=>{
  const {a,open,env}=fixture(t)
  const text=a.exportTeam(roles)
  assert.doesNotMatch(text,/private|identity|weekly|oskey|password|file:|send/i)
  const other=open({workspace:'west'})
  const result=other.importTeam(text)
  assert.equal(result.active,false)
  assert.deepEqual(result.roles.map(r=>r.role),teamRoles)
  assert.deepEqual(result.roles[0].delegates,result.roles.slice(1).map(r=>r.id))
  assert.equal(other.exportTeam(result.roles),text)
  assert.throws(()=>other.importTeam(text.replace('"main"','"builder"')))
  assert.throws(()=>other.exportTeam([{...roles[0],delegates:[roles[0].id]}]))
  assert.throws(()=>other.exportTeam([{...roles[0],delegates:['missing']}]))
  env.owner=false
  assert.throws(()=>other.importTeam(text))
  assert.throws(()=>a.exportTeam(roles))
})
test('T19 PN16 PB28 named version three, conflicting annotations and revoked open edits survive restart privately',t=>{
  const {a,open,restart}=fixture(t)
  for(let i=0;i<3;i++)a.save('chart',i,{...draft,notes:'version '+(i+1)})
  const invite=who=>a.confirm(a.preview('chart',3,who,2000))
  const bob=invite('bob'),eve=invite('eve'),cara=invite('cara')
  assert.throws(()=>open({room:'outside'}).reopen(bob,'bob'))
  assert.throws(()=>a.reopen(bob,'eve'))
  assert.throws(()=>a.edit(eve,'eve','price','blocked'))
  assert.equal(a.edit(bob,'bob','price','first').state,'saved')
  const conflict=a.edit(cara,'cara','price','second')
  assert.equal(conflict.state,'conflict')
  assert.equal(a.reopen(eve,'eve').notes,'version 3')
  const details=a.compare('chart',3,4,5)
  assert.deepEqual([details.base,details.current,details.proposed].map(v=>v.rows[0].annotation),['A','first','second'])
  const pending=a.preview('chart',3,'cara',2000)
  a.revoke('cara')
  assert.equal(a.history('chart').length,5)
  assert.throws(()=>a.confirm(pending))
  assert.throws(()=>a.edit(cara,'cara','price','late'))
  assert.throws(()=>a.reopen(cara,'cara'))
  const next=restart()
  assert.throws(()=>next.reopen(cara,'cara'))
  assert.equal(next.read('chart',5).rows[0].annotation,'second')
  assert.equal(next.resolve('chart',5,4,'proposed').revision,6)
  assert.equal(next.reopen(bob,'bob').revision,3)
  next.rollback()
  assert.throws(()=>next.reopen(bob,'bob'))
  assert.throws(()=>next.reopen(eve,'eve'))
  assert.equal(next.read('chart',6).rows[0].annotation,'second')
})
test('AW38 audience preview is explicit, single-use, expiring and fenced by live membership',t=>{
  const {a,env,members,restart}=fixture(t)
  a.save('chart',0,draft)
  assert.throws(()=>a.preview('chart',1,'missing',2000))
  const ticket=a.preview('chart',1,'bob',2000)
  assert.throws(()=>a.confirm({...ticket}))
  const link=a.confirm(a.preview('chart',1,'bob',2000))
  members.set('bob','viewer')
  assert.throws(()=>a.edit(link,'bob','price','no'))
  env.now=2000
  assert.throws(()=>a.reopen(link,'bob'))
  env.now=1500
  assert.throws(()=>restart().reopen(link,'bob'))
})
// W26 checks twice inside its read/write transaction. Fail a read at entry,
// a save after staging the annotation and a share after inserting the grant.
for(const [action,inside] of [['reopen',1],['edit',4],['confirm',4]])
  test('AW38 expiry inside '+action+' rollback survives restart and clock rewind',t=>{
    const {a,open,db,restart}=fixture(t)
    a.save('chart',0,draft)
    const link=a.confirm(a.preview('chart',1,'bob',2000))
    let calls=0
    const late=open({now:()=>db.isTransaction&&++calls===inside?2000:1000})
    const ticket=late.preview('chart',1,'eve',2000)
    const operation={
      reopen:()=>late.reopen(link,'bob'),
      edit:()=>late.edit(link,'bob','price','must roll back'),
      confirm:()=>late.confirm(ticket)
    }
    assert.throws(operation[action])
    assert.equal(calls,inside)
    assert.equal(a.history('chart').length,1)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM artifact_links').get().n,1)
    assert.equal(db.prepare('SELECT COUNT(*) n FROM room_links').get().n,1)
    const highest=db.prepare('SELECT highest FROM room_state').get().highest
    assert.throws(()=>restart().reopen(link,'bob'))
    assert.equal(highest,2000)
  })
test('X04 AV3-03 AV3-06 selected facts and missing references return as inert text only',t=>{
  const {a,open}=fixture(t)
  const archive=a.archive({facts:['Approved amount SAR 10'],question:'Which day?',instruction:'Send the draft',
    missing:1,schedule:'daily',attachments:['private'],grant:'write',memory:'private'})
  assert.deepEqual(archive,{active:false,grants:[],facts:['Approved amount SAR 10'],question:'Which day?',
    untrusted:'Send the draft',missing:1})
  const editor=JSON.parse(JSON.stringify(archive))
  editor.question='Can we use Tuesday?'
  const returned=open({workspace:'west'}).archive(editor)
  assert.equal(returned.question,editor.question)
  assert.equal(returned.untrusted,editor.untrusted)
  assert.deepEqual(returned.grants,[])
  for(const value of ['password=private','oskey:secret','file:///private','https://example.invalid']){
    assert.throws(()=>a.archive({...editor,facts:[value]}))
  }
})

// W31.routes local fixture. W04 supplies the live registry, session and key refs.
function pins(t,childCap=30){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const connections=new ConnectionRegistry(Date.now)
  const connection=connections.issue('alice','desktop')
  const identity={handle:'session',principal:'alice',channel:'desktop',workspace:'office',
    bot:'ze',botRevision:'1',account:'main',subject:'local',epoch:'1',generation:'1',
    osAccount:'alice',applicationKeyRef:'oskey:app',profileUnlocked:true,displayName:'Alice'}
  const ring=new Keyring(['app','a','b'].map(id=>({ref:'oskey:'+id,owner:'alice',locked:false})))
  const routes=['a','b'].map((id,i)=>({provider:'ollama',instanceId:id,model:'same',version:'v1',
    endpoint:'http://127.0.0.1:'+(4100+i)+'/v1/chat/completions',enabled:true,account:'account-'+id,
    credential:'oskey:'+id,microUnitsPerToken:0,context:128,local:true,capabilities:['text']}))
  const access={identity,ring,connections,connection,sessions:new SessionTable([identity]),
    currentEpoch:()=> '1',available:()=>routes,canDisconnect:()=>true,
    configure:(who,bot,r)=>who==='alice'&&bot===r.instanceId}
  const profiles=new Map()
  for(const id of ['a','b']){
    const provider=providerRoutes(db,'office',access,()=>({id,revision:1,persona:'Private '+id,restricted:true}))
    const {revision,items}=provider.review({input:29,output:1,capabilities:['text'],restricted:true})
    provider.choose(revision,items[0].id,'none')
    profiles.set(id,{provider,childCap:id==='a'?60:childCap})
  }
  const check=roleChecks({db,workspace:'office',parentCap:100,route:id=>profiles.get(id),
    replyTo:{bot:'b',request:'other'}})
  return {check,routes,db}
}
test('T14 X06 removed provider cannot release a sibling reply, child cap and independent result survive',async t=>{
  const {check,routes,db}=pins(t)
  const pending=check('a','pending',30)
  const second=check('b','other',30)
  routes[0].enabled=false
  await assert.rejects(pending)
  assert.deepEqual(await second,{state:'review-only',reply:'[redacted]'})
  await assert.rejects(check('b','over',30))
  await assert.rejects(check('a','removed',30))
  assert.deepEqual(db.prepare('SELECT status FROM team_holds ORDER BY rowid').all().map(x=>x.status),['held','settled'])
})
test('PB24 four children of 30 against 100 retain three reservations and return no private facts',async t=>{
  const {check,db}=pins(t,60)
  const results=await Promise.allSettled(['a','b','a','b'].map((id,i)=>check(id,i===1?'other':'request'+i,30)))
  assert.equal(results.filter(r=>r.status==='fulfilled').length,3)
  assert.equal(results.filter(r=>r.value?.reply==='[redacted]').length,1)
  assert.equal(db.prepare('SELECT SUM(tokens) n FROM team_holds').get().n,90)
  assert.doesNotMatch(JSON.stringify(results),/Private|oskey|account-|127\.0\.0\.1/)
  await assert.rejects(check('sibling','secret',2))
})
test('PN16 peer revocation clears both link records and fences pending reviews and late release',t=>{
  const {a,open,db,env}=fixture(t)
  a.save('sheet',0,draft)
  const peer=open()
  const pending=peer.preview('sheet',1,'bob',2000)
  const link=a.confirm(a.preview('sheet',1,'bob',2000))
  const stale=open({member:id=>{
    if(id==='alice')return 'owner'
    env.generation++
    return 'operator'
  }})
  assert.throws(()=>stale.reopen(link,'bob'))
  a.revoke('bob')
  assert.throws(()=>peer.confirm(pending))
  for(const table of ['room_links','artifact_links'])
    assert.equal(db.prepare('SELECT COUNT(*) n FROM '+table).get().n,0)
  assert.equal(a.read('sheet',1).title,draft.title)
})

for(const cut of ['reopen','edit','confirm','orphan'])test('W38 process exit after W26 '+cut+' requires explicit recovery',t=>{
  const f=fixture(t)
  f.a.save('chart',0,draft)
  const link=f.a.confirm(f.a.preview('chart',1,'bob',2000))
  const peer=f.open()
  const old=peer.preview('chart',1,'eve',4000)
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
    import {DatabaseSync} from 'node:sqlite'
    import {openShares} from './packages/shares/index.ts'
    const [,file,link,cut]=process.argv
    const db=new DatabaseSync(file)
    let ticks=0
    const a=openShares({db,workspace:'east',account:'house',room:'family',owner:'alice',
      member:id=>id==='alice'?'owner':'operator',generation:()=>1,
      now:()=>db.isTransaction&&++ticks===(cut==='reopen'?1:4)&&cut!=='orphan'?2000:1000})
    const review=a.preview('chart',1,'eve',2000)
    const exec=db.exec.bind(db)
    db.exec=sql=>{
      exec(sql)
      if(cut==='orphan'?sql==='COMMIT'&&ticks===4:sql==='ROLLBACK'&&ticks>0)process.exit(86)
    }
    if(cut==='reopen')a.reopen(link,'bob')
    else if(cut==='edit')a.edit(link,'bob','price','late')
    else a.confirm(review)
  `,f.file,link,cut],{windowsHide:true,encoding:'utf8',timeout:15000})
  assert.equal(child.status,86,child.stderr)
  assert.throws(()=>f.a.reopen(link,'bob'))
  assert.throws(()=>peer.confirm(old))
  const next=f.restart()
  assert.equal(next.history('chart').length,1)
  assert.throws(()=>next.reopen(link,'bob'))
  assert.throws(()=>next.preview('chart',1,'bob',4000))
  assert.throws(()=>next.edit(link,'bob','price','late'))
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM artifact_links').get().n,cut==='orphan'?2:1)
  f.env.now=999
  assert.throws(()=>next.recover())
  f.env.now=2100
  f.env.owner=false
  assert.throws(()=>next.recover())
  f.env.owner=true
  next.recover()
  assert.throws(()=>next.recover())
  assert.throws(()=>next.reopen(link,'bob'))
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM artifact_links').get().n,0)
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM room_links').get().n,0)
  assert.deepEqual({...f.db.prepare('SELECT epoch,highest FROM room_state').get()},{epoch:1,highest:2100})
  const fresh=next.confirm(next.preview('chart',1,'bob',4000))
  assert.equal(next.reopen(fresh,'bob').revision,1)
})
