// X13 — Protected Knowledge, 6-Tier Memory Scopes, GL08/GL09 Governance,
// Bounded 100k-Derivative Resumable Cleanup & Tombstone Restore Floor.
// COPY-FIRST: Adapts Golam GL08 (compile_l0_context pre-ranking filter),
// GL09 (validate_memory_transition exact predecessor CAS), and Nod N04.
import {randomUUID} from 'node:crypto'
import type {V4OwnerExtension} from '../../apps/owner/v4.ts'
import {V4_BOUNDS} from '../contracts/v4.ts'

export type MemoryScope =
  | 'user_preferences'
  | 'personal_memory'
  | 'project_commitments'
  | 'agent_private_notes'
  | 'shared_team_facts'
  | 'curated_collections'

export interface MemoryFact {
  factId: string
  version: number
  sourceGeneration: number
  scope: MemoryScope
  audience: string
  content: string
  erased: boolean
}

export function openPrivacyCenter(owner: V4OwnerExtension) {
  const facts = new Map<string, MemoryFact>()
  const cursors = new Map<string, {cursorId: string; factId: string; sourceGeneration: number; processed: number; total: number}>()

  function writeTemporaryChat(input: {sessionId: string; text: string}) {
    // Ephemeral temporary chat: ZERO SQLite writes, ZERO index entries, ZERO recovery drafts.
    return {sessionId: input.sessionId, persisted: false as const, indexed: false as const}
  }

  function addFact(input: {factId: string; scope: MemoryScope; audience: string; content: string}): MemoryFact {
    const tombstone = owner.tombstoneFloor(`memory:${input.factId}`)
    if (tombstone !== null) {
      throw Error(`Fact ${input.factId} is tombstoned at generation ${tombstone}`)
    }
    const fact: MemoryFact = {
      factId: input.factId,
      version: 1,
      sourceGeneration: 1,
      scope: input.scope,
      audience: input.audience,
      content: input.content,
      erased: false,
    }
    facts.set(fact.factId, fact)
    return {...fact}
  }

  // GL08 deterministic pre-ranking filter: scope, audience, and tombstone check BEFORE scoring.
  function retrieve(query: {scope: MemoryScope; query: string; audience: string; maxTokens: number}) {
    const term = query.query.trim().toLowerCase()
    const matched: MemoryFact[] = []
    let tokenBudget = query.maxTokens
    for (const fact of facts.values()) {
      if (fact.erased) continue
      if (owner.tombstoneFloor(`memory:${fact.factId}`) !== null) continue
      if (fact.scope !== query.scope) continue
      if (fact.audience !== query.audience) continue
      if (term && !fact.content.toLowerCase().includes(term)) continue
      const estTokens = Math.max(1, Math.ceil(fact.content.length / 4))
      if (estTokens > tokenBudget) continue
      tokenBudget -= estTokens
      matched.push({...fact})
    }
    return {items: matched}
  }

  // GL09 exact-predecessor CAS transition.
  function correctMemory(input: {factId: string; priorVersion: number; replacement: string}) {
    const fact = facts.get(input.factId)
    if (!fact || fact.erased) return {ok: false as const, code: 'UNAVAILABLE' as const}
    if (fact.version !== input.priorVersion) {
      return {ok: false as const, code: 'CONFLICT' as const}
    }
    fact.version += 1
    fact.sourceGeneration += 1
    fact.content = input.replacement
    return {ok: true as const, fact: {...fact}}
  }

  function beginDerivativeCleanup(input: {factId: string; totalDerivatives: number}) {
    const fact = facts.get(input.factId)
    if (!fact) throw Error('unknown factId')
    // Atomically increase sourceGeneration so dependent reads are IMMEDIATELY withheld before cursor finishes.
    fact.sourceGeneration += 1
    const cursorId = `cur-${randomUUID().slice(0, 12)}`
    const record = {
      cursorId,
      factId: input.factId,
      sourceGeneration: fact.sourceGeneration,
      processed: 0,
      total: input.totalDerivatives,
    }
    cursors.set(cursorId, record)
    return {...record}
  }

  function isDependentReadAllowed(factId: string, cachedSourceGeneration: number): boolean {
    const fact = facts.get(factId)
    if (!fact || fact.erased) return false
    if (owner.tombstoneFloor(`memory:${factId}`) !== null) return false
    return cachedSourceGeneration === fact.sourceGeneration
  }

  function advanceCleanupBatch(cursorId: string, requestedBatchSize: number) {
    const cursor = cursors.get(cursorId)
    if (!cursor) throw Error('unknown cursorId')
    const capped = Math.min(Math.max(1, requestedBatchSize), V4_BOUNDS.maxCorrectionProjectionsPerTx)
    const remainingBefore = cursor.total - cursor.processed
    const processedInBatch = Math.min(capped, remainingBefore)
    cursor.processed += processedInBatch
    return {
      cursorId,
      processedInBatch,
      totalProcessed: cursor.processed,
      remaining: cursor.total - cursor.processed,
      completed: cursor.processed >= cursor.total,
    }
  }

  function eraseFact(factId: string, reason: string) {
    const fact = facts.get(factId)
    const nextGen = (fact?.sourceGeneration ?? 0) + 1
    if (fact) {
      fact.erased = true
      fact.sourceGeneration = nextGen
      fact.content = ''
    }
    owner.recordTombstone(`memory:${factId}`, nextGen, 'memory', reason)
    return {factId, tombstonedGeneration: nextGen}
  }

  function applyBackupSnapshot(
    snapshotFacts: ReadonlyArray<{factId: string; version: number; scope: MemoryScope; audience: string; content: string}>,
  ) {
    let resurrectedCount = 0
    let blockedByTombstoneCount = 0
    for (const item of snapshotFacts) {
      const floor = owner.tombstoneFloor(`memory:${item.factId}`)
      if (floor !== null) {
        blockedByTombstoneCount++
        continue
      }
      facts.set(item.factId, {...item, sourceGeneration: item.version, erased: false})
      resurrectedCount++
    }
    return {resurrectedCount, blockedByTombstoneCount}
  }

  function prepareDetachedExport(options: {selectedScope: MemoryScope}) {
    const exported: Array<{factId: string; version: number; scope: MemoryScope; content: string}> = []
    let omittedCount = 0
    for (const fact of facts.values()) {
      if (fact.erased || owner.tombstoneFloor(`memory:${fact.factId}`) !== null) continue
      if (fact.scope !== options.selectedScope) {
        omittedCount++
        continue
      }
      exported.push({factId: fact.factId, version: fact.version, scope: fact.scope, content: fact.content})
    }
    return {selectedScope: options.selectedScope, exported, omittedCount}
  }

  function reconcilePendingOutboxAfterCrash(input: {effectId: string; sentBeforeCrash: boolean; receiptObserved: boolean}) {
    if (input.sentBeforeCrash && !input.receiptObserved) {
      return {effectId: input.effectId, state: 'OutcomeUnknown' as const, autoResend: false as const}
    }
    return {effectId: input.effectId, state: 'Reconciled' as const, autoResend: false as const}
  }

  return {
    writeTemporaryChat,
    addFact,
    retrieve,
    correctMemory,
    beginDerivativeCleanup,
    isDependentReadAllowed,
    advanceCleanupBatch,
    eraseFact,
    applyBackupSnapshot,
    prepareDetachedExport,
    reconcilePendingOutboxAfterCrash,
  }
}
