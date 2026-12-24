// Independent read path for receipt lookup and journal verification.
// Adapted from Zain C16 apps/server/src/orchestration-v2/RunReceiptReconciler.ts
// (pinned blob a5a85e04c8c04c50010dae2ab821b752a3b7c124): reconciliation reads
// stored receipts through a separate path and treats missing evidence as
// unresolved. The Build-only ledger is replaced by this read-only connection.
// Inherited T3 Code MIT notice: apps/owner/notices/T3-Code-LICENSE.txt.
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'

type Row = Record<string, unknown>

export interface StoredReceipt {
  effect: string
  attempt: number
  source: string
  receiptRef: string
  digest: string
  disposition: string
}

export function eventHash(fields: {
  seq: number; id: string; run: string | null; rev: number; kind: string
  cause: string | null; at: number; payloadRef: string | null; prevHash: string
}): string {
  return createHash('sha256').update(JSON.stringify([
    fields.seq, fields.id, fields.run, fields.rev, fields.kind, fields.cause, fields.at, fields.payloadRef, fields.prevHash,
  ])).digest('hex')
}

export class Reader {
  private readonly db: DatabaseSync

  constructor(database: string) {
    this.db = new DatabaseSync(database, {readOnly: true, allowExtension: false})
    this.db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=250;')
  }

  receipts(effect: string): StoredReceipt[] {
    return this.db.prepare(
      'SELECT effect, attempt, source, receiptRef, digest, disposition FROM receipt WHERE effect = ? ORDER BY attempt, source',
    ).all(effect) as unknown as StoredReceipt[]
  }

  command(principal: string, id: string): {id: string; principal: string; digest: string; run: string; seq: number} | undefined {
    const row = this.db.prepare('SELECT id, principal, digest, replyRef AS run, seq FROM command WHERE principal = ? AND id = ?')
      .get(principal, id) as Row | undefined
    if (!row) return undefined
    return {id: String(row.id), principal: String(row.principal), digest: String(row.digest), run: String(row.run), seq: Number(row.seq)}
  }

  events(): Row[] {
    return this.db.prepare('SELECT seq, id, run, rev, kind, cause, at, payloadRef, hash, prevHash FROM event ORDER BY seq').all() as Row[]
  }

  verifyJournal(): {ok: boolean; events: number; brokenAt?: number} {
    const rows = this.events()
    let previous = '0'.repeat(64)
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index]!
      const seq = Number(row.seq)
      const expected = eventHash({
        seq,
        id: String(row.id),
        run: row.run === null ? null : String(row.run),
        rev: Number(row.rev),
        kind: String(row.kind),
        cause: row.cause === null ? null : String(row.cause),
        at: Number(row.at),
        payloadRef: row.payloadRef === null ? null : String(row.payloadRef),
        prevHash: String(row.prevHash),
      })
      if (seq !== index + 1 || row.prevHash !== previous || row.hash !== expected) return {ok: false, events: rows.length, brokenAt: seq}
      previous = String(row.hash)
    }
    return {ok: true, events: rows.length}
  }

  effectState(effect: string): string | undefined {
    const row = this.db.prepare('SELECT state FROM effect WHERE id = ?').get(effect) as Row | undefined
    return row ? String(row.state) : undefined
  }

  close(): void {
    this.db.close()
  }
}
