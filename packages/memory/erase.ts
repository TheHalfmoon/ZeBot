import type {DatabaseSync} from 'node:sqlite'

// Never restore this ledger with a data snapshot. A null digest is a permanent tombstone.
// SQLite's multi-file atomic commit requires rollback journals on both databases.
export function reconcile(db: DatabaseSync, now: number) {
  if (!Number.isSafeInteger(now) || now < 0) throw Error('invalid clock')
  db.prepare('UPDATE guard.clock SET high=max(high,?)').run(now)
  db.exec(`
    UPDATE guard.head SET digest=NULL WHERE expires <= (SELECT high FROM guard.clock) AND digest IS NOT NULL;
    DELETE FROM facts WHERE NOT EXISTS (
      SELECT 1 FROM guard.head h WHERE h.id=facts.id AND h.rev=facts.rev AND h.digest=checksum(facts.payload)
    )
  `)
  return db.prepare('SELECT high FROM guard.clock').get()!.high as number
}
