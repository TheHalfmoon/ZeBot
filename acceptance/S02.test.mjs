import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrganizationPolicyFixture} from '../apps/connections/organization.ts'

test('AS02 synthetic org fixture isolates admin vs member policy and blocks untrusted app scope escalation', () => {
  const org = createOrganizationPolicyFixture({orgId: 'org-synth-1', adminPrincipal: 'admin-1'})
  org.addMember({principal: 'member-1', role: 'member', allowedScopes: ['mail.read']})
  org.registerAdminAccount({
    accountId: 'acct-admin-billing',
    ownerPrincipal: 'admin-1',
    label: 'Org Billing Secret Account',
    scopes: ['billing.admin', 'mail.read'],
  })

  // Member can read within allowed scope.
  const okRead = org.authorizeRequest({
    principal: 'member-1',
    requestedScope: 'mail.read',
    source: 'trusted-workspace',
  })
  assert.equal(okRead.allowed, true)

  // Negative control: untrusted interactive app attempting scope escalation is denied with zero admin metadata leaked.
  const escalated = org.authorizeRequest({
    principal: 'member-1',
    requestedScope: 'billing.admin',
    source: 'untrusted-interactive-app',
  })
  assert.equal(escalated.allowed, false)
  assert.equal(escalated.reason, 'scope_escalation_denied')
  assert.equal(JSON.stringify(escalated).includes('Org Billing Secret Account'), false)
  assert.equal(JSON.stringify(escalated).includes('acct-admin-billing'), false)
})
