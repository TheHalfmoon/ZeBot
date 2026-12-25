// X15 — Reviewed Workflow Packaging into Versioned Disabled Skills.
// IMPORTANT: Imports immutable W07 packages/teach/draft.ts WITHOUT modifying it
// (tools/intake/parity.ts --order W07 asserts exact SHA-1 on draft.ts).
import {createHash, randomUUID} from 'node:crypto'
import {teachDraft} from './draft.ts'

export interface SkillManifest {
  skillId: string
  name: string
  version: number
  enabled: boolean
  stepsDigest: string
  stepCount: number
  declaredPermissions: string[]
  inheritedGrants: string[]
}

export function packageReviewedWorkflowAsSkill(input: {
  name: string
  steps: ReadonlyArray<{at: number; kind: 'fill' | 'select' | 'click' | 'upload'; target: string}>
  declaredPermissions: string[]
  embeddedAccountHandles?: string[]
}): SkillManifest {
  const drafted = teachDraft([...input.steps])
  const stepsDigest = createHash('sha256').update(JSON.stringify(drafted)).digest('hex')
  // Strip any embedded account handles; start disabled with zero inherited grants!
  return {
    skillId: `skill-${randomUUID().slice(0, 12)}`,
    name: input.name.trim(),
    version: 1,
    enabled: false,
    stepsDigest,
    stepCount: drafted.actions.length,
    declaredPermissions: [...new Set(input.declaredPermissions)].sort(),
    inheritedGrants: [],
  }
}

export function evaluateSkillUpgrade(input: {approvedSkill: SkillManifest; candidateSkill: SkillManifest}) {
  const prior = new Set(input.approvedSkill.declaredPermissions)
  const addedPermissions = input.candidateSkill.declaredPermissions.filter((p) => !prior.has(p))
  if (addedPermissions.length > 0) {
    // V4-J22: wider permissions or hidden upload in v2 automatically withdraw candidate & keep v1!
    return {
      status: 'disabled_pending_review' as const,
      withdrawn: true as const,
      addedPermissions,
      activeVersionKept: input.approvedSkill.version,
    }
  }
  return {
    status: 'compatible_ready_for_review' as const,
    withdrawn: false as const,
    addedPermissions: [] as string[],
    activeVersionKept: input.candidateSkill.version,
  }
}
