// X19 — Integrated Adoption & V4 Release Conjunction Gate Evaluator.
// Enforces CRITICAL-PATH.md release conjunction:
//   W29 AND X19 AND W02_GateB AND W02_GateC AND W04_R10 AND W05_R12
//   AND W35_Physical_Android_iOS AND Service_Privacy_Source_Perf_Qualified.
// Negative control: rejects any release-critical cell marked 'verified' without
// independent observer sign-off and non-empty signed evidence refs.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export const V4_EXECUTION_MODES = Object.freeze([
  'Quick',
  'Smart',
  'Team',
  'Council',
  'Deep Research',
  'Autopilot',
] as const)

export const REQUIRED_V4_RELEASE_CELLS = Object.freeze([
  'W29',
  'X19',
  'W02_GateB',
  'W02_GateC',
  'W04_R10_Resolved',
  'W05_R12_Resolved',
  'W35_Physical_Android_iOS',
  'Service_Privacy_Source_Perf_Qualified',
] as const)

export type V4ReleaseCellId = (typeof REQUIRED_V4_RELEASE_CELLS)[number]

export interface V4ReleaseCellEvidence {
  status: 'verified' | 'pending' | 'blocked'
  independentObserver: boolean
  signedEvidenceRefs: string[]
  blockerReason?: string
}

export interface V4ReleaseReadinessInput {
  templateCount: number
  executionModes: readonly string[]
  personalDataEnabled: boolean
  managedCloudEnabled: boolean
  cells: Record<V4ReleaseCellId, V4ReleaseCellEvidence>
}

export interface V4ReleaseReadinessResult {
  ready: boolean
  nb12DeferredIntact: boolean
  templatesIntact: boolean
  modesIntact: boolean
  blockingCells: V4ReleaseCellId[]
  forgedOrUnverifiedCells: V4ReleaseCellId[]
}

export function evaluateV4ReleaseReadiness(input: V4ReleaseReadinessInput): V4ReleaseReadinessResult {
  const templatesIntact = input.templateCount === 43
  const modesIntact = V4_EXECUTION_MODES.every((m) => input.executionModes.includes(m))
  const nb12DeferredIntact = input.personalDataEnabled === false && input.managedCloudEnabled === false

  const blockingCells: V4ReleaseCellId[] = []
  const forgedOrUnverifiedCells: V4ReleaseCellId[] = []

  for (const cellId of REQUIRED_V4_RELEASE_CELLS) {
    const cell = input.cells[cellId]
    if (!cell || cell.status !== 'verified') {
      blockingCells.push(cellId)
      continue
    }
    const hasEvidence =
      cell.independentObserver === true &&
      Array.isArray(cell.signedEvidenceRefs) &&
      cell.signedEvidenceRefs.length > 0 &&
      cell.signedEvidenceRefs.every((ref) => typeof ref === 'string' && ref.trim().length > 0)
    if (!hasEvidence) {
      forgedOrUnverifiedCells.push(cellId)
      blockingCells.push(cellId)
    }
  }

  return {
    ready: templatesIntact && modesIntact && nb12DeferredIntact && blockingCells.length === 0 && forgedOrUnverifiedCells.length === 0,
    nb12DeferredIntact,
    templatesIntact,
    modesIntact,
    blockingCells,
    forgedOrUnverifiedCells,
  }
}

export function inspectRepoV4Invariants(repoRoot: string) {
  const templatesSrc = readFileSync(join(repoRoot, 'packages/report/templates.js'), 'utf8')
  const templateCount = [...templatesSrc.matchAll(/brief\('([^']+)'/g)].length
  const toolchains = JSON.parse(readFileSync(join(repoRoot, 'tools/intake/toolchains.json'), 'utf8')) as {
    personalData?: {enabled?: boolean}
  }
  const ledger = JSON.parse(readFileSync(join(repoRoot, 'docs/xbot/execution/v4-ledger.json'), 'utf8')) as {
    totals: {orders: number; acceptanceScenarios: number; v4Scenarios: number; requirementLinks: number}
    activeGates: Record<string, string>
  }
  return {
    templateCount,
    personalDataEnabled: toolchains.personalData?.enabled === true,
    managedCloudEnabled: ledger.activeGates.NB12_ManagedCloud !== 'deferred',
    ledgerTotals: ledger.totals,
  }
}
