import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openOwner} from '../apps/owner/index.ts'
import {reportAction} from '../packages/report/durable.ts'

test('W06 remove fixture grant and artifact without allowing replay',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-rollback-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const request={root,id:'trial',language:'en',date:'2026-12-23',input:'fixtures/report-01.json'}
  assert.equal(reportAction('save',request).state,'verified')
  const owner=openOwner({database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
    workspace:'report-workspace',ownerKey:'report-local',profile:'profile-synthetic'})
  try{
    assert.equal(owner.revokeGrant('grant-trial').ok,true)
    assert.equal(owner.grantUsable('grant-trial'),false)
  }finally{owner.close()}
  unlinkSync(join(root,'reports','report-trial.json'))
  for(const action of ['open','recover','save'])assert.throws(()=>reportAction(action,request))
})
