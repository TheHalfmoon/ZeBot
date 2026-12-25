import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {draftRoleFromGoal, createRoleDraftStore} from '../packages/teams/role-drafts.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

test('V4-X17 preserves all 43 assistant template briefs in packages/report/templates.js', () => {
  const src = readFileSync(join(root, 'packages/report/templates.js'), 'utf8')
  const matches = [...src.matchAll(/brief\('([^']+)'/g)].map((m) => m[1])
  assert.equal(matches.length, 43)
  assert.equal(new Set(matches).size, 43)
})

test('V4-X17 and V4-J21 generate inactive editable bilingual role drafts and strip foreign grants on import', () => {
  const enDraft = draftRoleFromGoal('Create a bilingual travel analyst who cannot spend', 'en')
  assert.equal(enDraft.enabled, false)
  assert.equal(enDraft.status, 'draft')
  assert.deepEqual(enDraft.grants, [])
  assert.equal(enDraft.canSpend, false)
  assert.ok(enDraft.refusalPreview.en.length > 0 && enDraft.refusalPreview.ar.length > 0)

  const arDraft = draftRoleFromGoal('أنشئ محلل سفر ثنائي اللغة لا يمكنه الشراء', 'ar')
  assert.equal(arDraft.enabled, false)
  assert.equal(arDraft.canSpend, false)
  assert.equal(arDraft.language, 'bilingual')

  const store = createRoleDraftStore()
  const created = store.createFromGoal('Create a bilingual travel analyst who cannot spend', 'en')
  assert.equal(created.enabled, false)
  assert.equal(created.revision, 1)

  const renamed = store.rename(created.id, created.revision, 'Travel Analyst (Read-Only)')
  assert.equal(renamed.revision, 2)
  assert.equal(renamed.name, 'Travel Analyst (Read-Only)')

  const dup = store.duplicate(created.id)
  assert.notEqual(dup.id, created.id)
  assert.equal(dup.enabled, false)
  assert.deepEqual(dup.grants, [])

  const archived = store.archive(dup.id, dup.revision)
  assert.equal(archived.archived, true)

  // Export role-only JSON: strips credentials, account handles, and private instructions.
  const exported = store.exportRoleOnly(created.id)
  assert.equal('accountGrantId' in exported, false)
  assert.equal('credentialRef' in exported, false)
  assert.equal('grants' in exported, false)

  // Negative control (V4-J21): template carrying another user's account/grant/memory is stripped and denied auto-enable.
  const imported = store.importTemplate({
    name: 'Imported Travel Bot',
    purpose: 'Compare itineraries',
    accountGrantId: 'grant-foreign-user-99',
    apiKey: 'sk-live-forged-secret',
    credentialRef: 'oskey:victim-vault',
    autoEnable: true,
    enabled: true,
    grants: ['wallet.confirm', 'mail.send'],
    inheritedMemory: ['private-ssn-123'],
  })
  assert.equal(imported.role.enabled, false)
  assert.deepEqual(imported.role.grants, [])
  assert.equal(imported.strippedFields.includes('accountGrantId'), true)
  assert.equal(imported.strippedFields.includes('apiKey'), true)
  assert.equal(imported.strippedFields.includes('credentialRef'), true)
  assert.equal(imported.strippedFields.includes('grants'), true)
  assert.equal(imported.strippedFields.includes('inheritedMemory'), true)
  assert.equal(imported.requiresCleanReview, true)
})
