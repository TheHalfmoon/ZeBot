import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {request} from 'node:http'
import {mkdirSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openChat} from '../apps/shell/chat.mjs'
import {desktopAccounts} from '../packages/teams/accounts.mjs'
import {provision} from '../packages/teams/account-smoke.mjs'

async function setup(t,options){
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
  fixture=await provision(root,store,options)
  const {profiles}=fixture
  assert.deepEqual(store.run().current,initial)
  assert.deepEqual(profiles.map(p=>p.name),['Ze','Research'])
  accounts=desktopAccounts(fixture)
  const run=(bot,op,fields={})=>accounts.run(bot.id,{op,...fields})
  const [ze,research]=profiles
  return {fixture,run,ze,research}
}

test('W11 isolated desktop smoke receivers check credentials separately for each bot and account',async t=>{
  const {fixture,run,ze,research}=await setup(t)
  const {access,db,store}=fixture
  assert.equal(new Set(access.available().map(r=>r.endpoint)).size,2)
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

test('W11 removed West holds 30 units, prevents another child dispatch and preserves North',async t=>{
  const {fixture,run,ze,research}=await setup(t,{faults:true})
  const {audit,db,store}=fixture
  async function select(bot,account,view){
    const {revision,items}=view??await run(bot,'view')
    const choice=items.find(item=>item.account===account).id
    await run(bot,'select',{revision,choice})
  }
  for(const [bot,account] of [[ze,'North'],[research,'East'],[research,'West']]){
    await select(bot,account)
    assert.deepEqual(await run(bot,'check'),{checked:true})
  }
  assert.deepEqual(audit(),{north:1,east:1,west:1,held:0,settled:24})
  await run(research,'view')
  await assert.rejects(run(research,'check'),/Provider unavailable/)
  const held={north:1,east:1,west:2,held:30,settled:24}
  assert.deepEqual(audit(),held)
  const refreshed=await run(research,'view')
  assert.deepEqual(refreshed.items.map(item=>[item.account,item.selected]),[['East',false]])
  await select(research,'East',refreshed)
  assert.ok((await run(research,'view')).items.some(item=>item.account==='East'&&item.selected))
  await assert.rejects(run(research,'check'),/Provider unavailable/)
  assert.deepEqual(audit(),held)
  assert.equal(db.prepare('SELECT sum(tokens) n FROM team_scopes JOIN team_holds USING(workspace,request) WHERE bot=?')
    .get(store.providerIdentity(research.id)).n,46)
  const {revision}=await run(research,'view')
  assert.equal((await run(research,'clear',{revision})).configured,false)
  assert.ok((await run(ze,'view')).items.some(item=>item.account==='North'&&item.selected))
  assert.deepEqual(await run(ze,'check'),{checked:true})
  assert.deepEqual(audit(),{north:2,east:1,west:2,held:30,settled:32})
})

test('W11 fault counters include rejected POSTs before credential or body validation',async t=>{
  const {fixture}=await setup(t,{faults:true})
  for(const {endpoint} of fixture.access.available()){
    const status=await new Promise((resolve,reject)=>{
      const req=request(endpoint,{method:'POST',agent:false},response=>{
        response.resume()
        resolve(response.statusCode)
      })
      req.on('error',reject)
      req.end('invalid')
    })
    assert.equal(status,403)
  }
  assert.deepEqual(fixture.audit(),{north:1,east:1,west:1,held:0,settled:0})
})
