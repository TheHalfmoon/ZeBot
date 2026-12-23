import test from 'node:test'
import assert from 'node:assert/strict'
import {Registry} from '../packages/devices/index.ts'

test('Revocation fences pending work even after same-name replacement', () => {
  const registry = new Registry()
  const old = registry.admit('owner','phone','first','Desk')
  const pending = registry.bind(old)
  assert.throws(()=>registry.admit('owner','phone','second','Desk'))
  assert.throws(()=>registry.revoke({...old,epoch:2}))
  assert.equal(pending(), true)
  registry.revoke(old)
  assert.throws(()=>registry.revoke(old))
  assert.throws(()=>registry.admit('owner','phone','first','Desk'))
  assert.throws(()=>registry.admit('other','phone','second','Desk'))
  const next = registry.admit('owner','phone','second','Desk')
  assert.equal(next.epoch,3)
  assert.equal(pending(),false)
  assert.throws(()=>registry.bind(old))
  assert.throws(()=>registry.bind({...next,instance:'first'}))
  assert.equal(registry.bind(next)(),true)
  assert.throws(()=>registry.admit('owner','another','second','Desk'))
})
