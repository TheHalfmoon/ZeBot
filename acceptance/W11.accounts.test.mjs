import assert from 'node:assert/strict'
import test from 'node:test'
import {mkdirSync,rmSync,realpathSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openChat} from '../apps/shell/chat.mjs'
import {desktopAccounts} from '../packages/teams/accounts.mjs'
import {provision} from '../packages/teams/account-smoke.mjs'

// Use the same local W04 owner and protocol receivers as packaged smoke.
async function setup(t){
  const folder=join(tmpdir(),'ze-chat-'+randomBytes(16).toString('hex'))
  const root=join(folder,'profile')
  mkdirSync(root,{recursive:true})
  const chat=openChat(root)
  let owner,accounts
  t.after(async()=>{
    accounts?.close()
    await owner?.close()
    chat.close()
    rmSync(folder,{recursive:true,force:true,maxRetries:4})
  })
  owner=await provision(realpathSync.native(root),chat)
  accounts=desktopAccounts(owner)
  const [ze,peer]=owner.profiles.map(bot=>bot.id)
  const view=id=>accounts.run(id,{op:'view'})
  const choose=async(id,index=0)=>{
    const {revision,items}=await view(id)
    return accounts.run(id,{op:'select',revision,choice:items[index].id})
  }
  return {accounts,ze,peer,view,choose,owner}
}
const check={op:'check'}
test('W11 account controls expose opaque route choices and run only the fixed synthetic check',async t=>{
  const {accounts,ze,peer,view,choose,owner}=await setup(t)
  const first=await view(ze)
  assert.equal(first.items.length,1)
  assert.doesNotMatch(JSON.stringify(first),/oskey:|127\.0\.0\.1|synthetic-|endpoint|credential|principal/i)
  await assert.rejects(accounts.run(ze,check))
  await choose(ze)
  await assert.rejects(accounts.run(ze,{...check,prompt:'wrong'}))
  assert.deepEqual(await accounts.run(ze,check),{checked:true})
  await assert.rejects(accounts.run(ze,check))
  assert.equal((await view(peer)).items.length,2)
  await choose(peer,1)
  assert.deepEqual(await accounts.run(peer,check),{checked:true})
  assert.equal(owner.db.prepare("SELECT count(*) n FROM team_holds WHERE status='settled'").get().n,2)
  const selected=await view(peer)
  assert.equal(selected.items.filter(item=>item.selected).length,1)
  assert.equal((await accounts.run(peer,{op:'clear',revision:selected.revision})).configured,false)
  await assert.rejects(accounts.run(peer,check))
  assert.equal((await view(ze)).configured,true)
})
test('W11 switch, reset and shutdown fence old account choices',async t=>{
  const {accounts,ze,peer,view}=await setup(t)
  const {revision,items}=await view(ze)
  const select={op:'select',revision,choice:items[0].id}
  await view(peer)
  await assert.rejects(accounts.run(ze,select))
  const next=await view(ze)
  accounts.reset()
  await assert.rejects(accounts.run(ze,{...select,choice:next.items[0].id}))
  assert.equal((await view(ze)).configured,false)
  accounts.close()
  await assert.rejects(view(ze))
})
test('W11 check refuses a non-test credential before the receiver can publish',async t=>{
  const {accounts,ze,choose,owner}=await setup(t)
  await choose(ze)
  owner.access.key=()=> 'wrong-fixture'
  await assert.rejects(accounts.run(ze,check),{message:'Provider unavailable'})
  assert.equal(owner.db.prepare("SELECT count(*) n FROM team_holds WHERE status='settled'").get().n,0)
})
test('W11 resetting the focused account suppresses a late connection response',async t=>{
  const {accounts,ze,choose,owner}=await setup(t)
  let releases=0
  owner.access.release=()=>{releases++}
  await choose(ze)
  const pending=accounts.run(ze,check)
  accounts.reset()
  await assert.rejects(pending,{message:'Provider unavailable'})
  assert.equal(releases,0)
  assert.equal(owner.db.prepare("SELECT count(*) n FROM team_holds WHERE status='held'").get().n,1)
})
