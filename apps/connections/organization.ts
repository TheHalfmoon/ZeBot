// S02 Synthetic Organization Policy & Interactive App Isolation Fixture.
// Isolates org admin vs member connector policy and denies untrusted interactive
// app scope escalation without disclosing admin account metadata.
import {isStableV4Id} from '../../packages/contracts/v4.ts'

export interface OrgMember {
  principal: string
  role: 'admin' | 'member'
  allowedScopes: string[]
}

export interface OrgAdminAccount {
  accountId: string
  ownerPrincipal: string
  label: string
  scopes: string[]
}

export interface OrgAuthDecision {
  allowed: boolean
  reason: 'authorized' | 'unknown_principal' | 'scope_escalation_denied' | 'untrusted_source_denied'
}

export function createOrganizationPolicyFixture(options: {orgId: string; adminPrincipal: string}) {
  if (!isStableV4Id(options.orgId) || !isStableV4Id(options.adminPrincipal)) {
    throw Error('orgId and adminPrincipal must be stable ASCII IDs')
  }
  const members = new Map<string, OrgMember>([
    [options.adminPrincipal, {principal: options.adminPrincipal, role: 'admin', allowedScopes: ['*']}],
  ])
  const adminAccounts = new Map<string, OrgAdminAccount>()

  function addMember(member: OrgMember): void {
    if (!isStableV4Id(member.principal)) throw Error('invalid principal ID')
    members.set(member.principal, {
      principal: member.principal,
      role: member.role,
      allowedScopes: [...member.allowedScopes],
    })
  }

  function registerAdminAccount(account: OrgAdminAccount): void {
    if (account.ownerPrincipal !== options.adminPrincipal) {
      throw Error('only org admin may register admin accounts')
    }
    adminAccounts.set(account.accountId, {...account, scopes: [...account.scopes]})
  }

  function authorizeRequest(req: {
    principal: string
    requestedScope: string
    source: 'trusted-workspace' | 'untrusted-interactive-app'
  }): OrgAuthDecision {
    const member = members.get(req.principal)
    if (!member) {
      return {allowed: false, reason: 'unknown_principal'}
    }
    const isAdminScope = [...adminAccounts.values()].some(
      (acct) => acct.scopes.includes(req.requestedScope) && !member.allowedScopes.includes(req.requestedScope),
    )
    if (member.role !== 'admin' && (isAdminScope || !member.allowedScopes.includes(req.requestedScope))) {
      // Never return admin account IDs or labels in denial responses!
      return {allowed: false, reason: 'scope_escalation_denied'}
    }
    if (req.source === 'untrusted-interactive-app' && member.role !== 'admin') {
      return {allowed: false, reason: 'untrusted_source_denied'}
    }
    return {allowed: true, reason: 'authorized'}
  }

  return {orgId: options.orgId, addMember, registerAdminAccount, authorizeRequest}
}
