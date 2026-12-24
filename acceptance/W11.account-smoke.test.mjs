import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {mkdirSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openChat} from '../apps/shell/chat.mjs'
import {desktopAccounts} from '../packages/teams/accounts.mjs'
import {provision} from '../packages/teams/account-smoke.mjs'

test('W11 isolated desktop smoke receivers check credentials separately for each bot and account',async t=>{
  const base=join(realpathSync.native(tmpdir()),'ze-chat-'+randomBytes(16).toString('hex'))
  const root=join(base,'profile')
  mkdirSync(root,{recursive:true})
  const store=openChat(root)
  let fixture,accounts
  t.after(()=>{
    accounts?.close()
    fixture?.close()
    store.close()
    rmSync(base,{recursive:true,force:true,maxRetries:5})
  })
  await assert.rejects(provision(base,store),/Isolated/)
  const initial=store.run().current
  fixture=await provision(root,store)
  const {profiles,access,db}=fixture
  assert.deepEqual(store.run().current,initial)
  assert.deepEqual(profiles.map(p=>p.name),['Ze','Research'])
  assert.equal(new Set(access.available().map(r=>r.endpoint)).size,2)
  accounts=desktopAccounts(fixture)
  const run=(bot,op,fields={})=>accounts.run(bot.id,{op,...fields})
  const [ze,research]=profiles
  for(const [bot,expected] of [[ze,['North']],[research,['East','West']]]){
    for(const account of expected){
      const view=await run(bot,'view')
      assert.deepEqual(view.items.map(item=>item.account).sort(),expected)
      assert.doesNotMatch(JSON.stringify(view),/oskey:|synthetic-|127\.0\.0\.1/)
      const choice=view.items.find(item=>item.account===account).id
      await run(bot,'select',{revision:view.revision,choice})
      assert.deepEqual(await run(bot,'check'),{checked:true})
    }
  }
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='settled'").get().n,3)
  const key=access.key
  for(const wrong of ['north','east']){
    const route=access.available().find(r=>r.account===wrong)
    const token=key('alice','office',store.providerIdentity(wrong==='north'?ze.id:research.id),route)
    assert.match(token,/^synthetic-/)
    access.key=()=>token
    await run(research,'view')
    await assert.rejects(run(research,'check'),/Provider unavailable/)
  }
  assert.equal(db.prepare("SELECT count(*) n FROM team_holds WHERE status='held'").get().n,2)
  fixture.close()
  assert.equal(access.connections.lookup(access.connection),undefined)
})
