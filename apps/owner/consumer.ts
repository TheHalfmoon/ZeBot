// Outbox consumer for the durable owner.
// Adapted from Zain C14 apps/server/src/orchestration-v2/EffectOutbox.ts
// (pinned blob c20a76125e06431a708ad635eb47947e5add8069): an effect that was
// consumed and was still running when the process was lost becomes
// unknown_outcome and waits for reconciliation. CoreBridge activation and the
// Build-only effect union are removed. An effect that was sent is never
// reissued automatically, including after its claim lease expires.
// Inherited T3 Code MIT notice: apps/owner/notices/T3-Code-LICENSE.txt.
import type {Store} from './store.ts'

export const CLAIM_MS = 10_000
export const EXECUTOR_PERMIT_MS = 2_000
export const MAX_OUTSTANDING_ADAPTER_REQUESTS = 16

// Priority order from contracts.md: stop, revoke, decision, interactive work, schedule, indexing.
export const PRIORITY = {stop: 0, revoke: 1, decision: 2, interactive: 3, schedule: 4, indexing: 5} as const

export type Evidence =
  | {result: 'present'; digest: string}
  | {result: 'absent'; authoritative: boolean}
  | {result: 'unknown'}

/**
 * C14 process-loss rule: consumed effects that were running become unknown.
 * Here a sent effect without a receipt enters held, which is the unknown outcome.
 */
export function holdSentWithoutReceipt(store: Store): string[] {
  const rows = store.all(`
    SELECT e.id FROM effect e
    WHERE e.state = 'sent'
      AND NOT EXISTS (SELECT 1 FROM receipt r WHERE r.effect = e.id AND r.attempt = e.attempt)
    ORDER BY e.id`)
  const ids = rows.map((row) => String(row.id))
  for (const id of ids) store.run("UPDATE effect SET state = 'held' WHERE id = ? AND state = 'sent'", id)
  return ids
}

/** Expired claims on work that was never sent may be reclaimed. Sent work is never reclaimed. */
export function releaseExpiredUnsentClaims(store: Store, now: number): void {
  store.run(`
    UPDATE outbox SET claimUntil = NULL
    WHERE claimUntil IS NOT NULL AND claimUntil <= ?
      AND effect IN (SELECT id FROM effect WHERE state = 'reserved')`, now)
}

/** Requests handed to an adapter that have not returned a receipt or entered a hold. */
export function outstandingRequests(store: Store): number {
  return Number(store.get("SELECT count(*) AS n FROM effect WHERE state = 'sent'")?.n ?? 0)
}

export function classifyEvidence(evidence: Evidence): 'verified' | 'absent' | 'unknown' {
  if (evidence.result === 'present' && /^[0-9a-f]{64}$/.test(evidence.digest)) return 'verified'
  if (evidence.result === 'absent' && evidence.authoritative === true) return 'absent'
  return 'unknown'
}
