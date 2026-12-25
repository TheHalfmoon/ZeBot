import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {
  V4_EXECUTION_MODES,
  REQUIRED_V4_RELEASE_CELLS,
  evaluateV4ReleaseReadiness,
  inspectRepoV4Invariants,
} from '../packages/release/v4-readiness.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

test('V4-X19 & V4-NB12 preserve 43 templates, 6 modes, NB12 deferral, and honest external release gates', () => {
  const repo = inspectRepoV4Invariants(root)
  assert.equal(repo.templateCount, 43)
  assert.equal(repo.personalDataEnabled, false)
  assert.equal(repo.managedCloudEnabled, false)
  assert.equal(repo.ledgerTotals.orders, 69)
  assert.equal(repo.ledgerTotals.acceptanceScenarios, 547)
  assert.equal(repo.ledgerTotals.v4Scenarios, 64)
  assert.equal(repo.ledgerTotals.requirementLinks, 2266)

  // Current honest state: engineering synthetic scope complete, external physical/commercial cells remain blocked.
  const currentCells = Object.fromEntries(
    REQUIRED_V4_RELEASE_CELLS.map((id) => [
      id,
      {status: 'blocked', independentObserver: false, signedEvidenceRefs: [], blockerReason: 'external hardware or qualification pending'},
    ]),
  )
  const current = evaluateV4ReleaseReadiness({
    templateCount: repo.templateCount,
    executionModes: V4_EXECUTION_MODES,
    personalDataEnabled: repo.personalDataEnabled,
    managedCloudEnabled: repo.managedCloudEnabled,
    cells: currentCells,
  })
  assert.equal(current.ready, false)
  assert.equal(current.templatesIntact, true)
  assert.equal(current.modesIntact, true)
  assert.equal(current.nb12DeferredIntact, true)
  assert.equal(current.blockingCells.length, REQUIRED_V4_RELEASE_CELLS.length)
})

test('V4-X19 negative control rejects marking even one unverified release-critical cell as passed', () => {
  const forgedCells = Object.fromEntries(
    REQUIRED_V4_RELEASE_CELLS.map((id) => [
      id,
      id === 'W04_R10_Resolved'
        ? {status: 'verified', independentObserver: false, signedEvidenceRefs: []} // unverified / forged pass!
        : {status: 'verified', independentObserver: true, signedEvidenceRefs: [`signed-${id}`]},
    ]),
  )
  const verdict = evaluateV4ReleaseReadiness({
    templateCount: 43,
    executionModes: V4_EXECUTION_MODES,
    personalDataEnabled: false,
    managedCloudEnabled: false,
    cells: forgedCells,
  })
  assert.equal(verdict.ready, false)
  assert.deepEqual(verdict.forgedOrUnverifiedCells, ['W04_R10_Resolved'])
  assert.deepEqual(verdict.blockingCells, ['W04_R10_Resolved'])

  // Only when ALL cells have independent signed evidence does the conjunction become ready.
  const allVerified = Object.fromEntries(
    REQUIRED_V4_RELEASE_CELLS.map((id) => [
      id,
      {status: 'verified', independentObserver: true, signedEvidenceRefs: [`signed-${id}`]},
    ]),
  )
  const full = evaluateV4ReleaseReadiness({
    templateCount: 43,
    executionModes: V4_EXECUTION_MODES,
    personalDataEnabled: false,
    managedCloudEnabled: false,
    cells: allVerified,
  })
  assert.equal(full.ready, true)
  assert.equal(full.blockingCells.length, 0)
})
