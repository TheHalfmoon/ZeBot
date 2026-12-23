// Adapted from Zain ModelRouteBudgetTracker (C11). Use the owner's SQLite writer.
// Keep uncertain charges at the reserved ceiling even after process restart.
import type {DatabaseSync} from 'node:sqlite'

export function amount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid budget')
  return value
}

type Limit = {id:string, maxTokensPerSession:number, maxCost:number}
export class ModelRouteBudgetTracker {
  #db:DatabaseSync
  #workspace:string
  constructor(db:DatabaseSync, workspace:string) {
    this.#db=db
    this.#workspace=workspace
    db.exec(`CREATE TABLE IF NOT EXISTS team_holds(
      workspace TEXT NOT NULL, request TEXT NOT NULL, status TEXT NOT NULL,
      tokens INTEGER NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY(workspace,request)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS team_scopes(
      workspace TEXT NOT NULL, bot TEXT NOT NULL, request TEXT NOT NULL,
      PRIMARY KEY(workspace,bot,request)
    ) STRICT`)
  }

  reserve(request:string, limits:Limit[], tokens:number, cost:number) {
    const db=this.#db, workspace=this.#workspace
    if (!amount(tokens)) throw Error('Invalid token ceiling')
    amount(cost)
    db.exec('BEGIN IMMEDIATE')
    try {
      const usage=db.prepare(`SELECT coalesce(sum(tokens),0) tokensUsed, coalesce(sum(cost),0) costUsed
        FROM team_scopes JOIN team_holds USING(workspace,request) WHERE workspace=? AND bot=?`)
      for (const limit of limits) {
        const row=usage.get(workspace,limit.id)!
        if (tokens > amount(limit.maxTokensPerSession)-Number(row.tokensUsed) ||
            cost > amount(limit.maxCost)-Number(row.costUsed)) throw Error('Route budget exhausted')
        db.prepare('INSERT INTO team_scopes VALUES(?,?,?)').run(workspace,limit.id,request)
      }
      db.prepare("INSERT INTO team_holds VALUES(?,?,'held',?,?)").run(workspace,request,tokens,cost)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return (used:number,charged:number) => {
      if (amount(used)>tokens || amount(charged)>cost) throw Error('Provider exceeded ceiling')
      const result=db.prepare(`UPDATE team_holds SET status='settled',tokens=?,cost=?
        WHERE workspace=? AND request=? AND status='held'`).run(used,charged,workspace,request)
      if (result.changes!==1) throw Error('Settlement conflict')
    }
  }
}
