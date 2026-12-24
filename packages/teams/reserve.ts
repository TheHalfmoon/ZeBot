// Adapted from Zain ModelRouteBudgetTracker (C11). Use the owner's SQLite writer.
// Keep uncertain charges at the reserved ceiling even after process restart.
import type {DatabaseSync} from 'node:sqlite'

export function amount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid budget')
  return value
}

// C11 starts the clock at first authorization. Preserve that default and the
// highest observation across reconnects. A different window never frees a hold.
export const DEFAULT_MAX_DURATION_MS=30*60*1000

// Adapted from Zain usagePricing.costByCategory in integer micro-units.
export type Price={microUnitsPerToken:number,pricing?:{revision:number,input:number,output:number}}
export function costByCategory(route:Price,input:number,output:number) {
  const cap=amount(route.microUnitsPerToken)
  const rates=route.pricing
  if(rates===undefined)return amount(cap*amount(input+output))
  if(!amount(rates.revision)||amount(rates.input)>cap||amount(rates.output)>cap)
    throw Error('Invalid pricing')
  return amount(amount(input*rates.input)+amount(output*rates.output))
}

type Limit = {id:string, maxTokensPerSession:number, maxCost:number}
export class ModelRouteBudgetTracker {
  #db:DatabaseSync
  #workspace:string
  #scope:string
  constructor(db:DatabaseSync, workspace:string, scope='') {
    this.#scope=scope
    this.#db=db
    this.#workspace=workspace
    db.exec(`CREATE TABLE IF NOT EXISTS team_holds(
      workspace TEXT NOT NULL, request TEXT NOT NULL, status TEXT NOT NULL,
      tokens INTEGER NOT NULL, cost INTEGER NOT NULL, PRIMARY KEY(workspace,request)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS team_route_trace(
      workspace TEXT NOT NULL, request TEXT NOT NULL, instance TEXT NOT NULL, account TEXT NOT NULL,
      provider TEXT NOT NULL, model TEXT NOT NULL, version TEXT NOT NULL, PRIMARY KEY(workspace,request)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS team_scopes(
      workspace TEXT NOT NULL, bot TEXT NOT NULL, request TEXT NOT NULL,
      PRIMARY KEY(workspace,bot,request)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS team_windows(
      workspace TEXT NOT NULL, scope TEXT NOT NULL, started INTEGER NOT NULL, highest INTEGER NOT NULL,
      PRIMARY KEY(workspace,scope)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS team_requests(
      workspace TEXT NOT NULL, request TEXT NOT NULL, scope TEXT NOT NULL, PRIMARY KEY(workspace,request)
    ) STRICT`)
  }

  deadline(){
    if(!this.#scope) return Number.MAX_SAFE_INTEGER
    const now=amount(Date.now())
    const row=this.#db.prepare(`INSERT INTO team_windows VALUES(?,?,?,?)
      ON CONFLICT(workspace,scope) DO UPDATE SET highest=max(highest,excluded.highest)
      RETURNING started,highest`).get(this.#workspace,this.#scope,now,now)!
    const end=amount(Number(row.started)+DEFAULT_MAX_DURATION_MS)
    if(now<Number(row.highest)||now>=end)throw Error('Route budget expired')
    return end
  }

  reserve(request:string, limits:Limit[], tokens:number, cost:number, currentCap?:(id:string)=>number,
    trace?:{instanceId:string,account:string,provider:string,model:string,version:string}) {
    const db=this.#db, workspace=this.#workspace
    if (!amount(tokens)) throw Error('Invalid token ceiling')
    amount(cost)
    db.exec('BEGIN IMMEDIATE')
    try {
      const usage=db.prepare(`SELECT coalesce(sum(tokens),0) tokensUsed, coalesce(sum(cost),0) costUsed
        FROM team_scopes JOIN team_holds USING(workspace,request)
        LEFT JOIN team_requests USING(workspace,request)
        WHERE workspace=? AND bot=? AND
          (status='held' OR scope IS NULL OR scope='' OR scope=? OR ?='')`)
      for (const limit of limits) {
        const row=usage.get(workspace,limit.id,this.#scope,this.#scope)!
        // Read the mutable desktop cap under the same writer as the holds.
        const ceiling=amount(limit.maxTokensPerSession)
        const effective=currentCap?Math.min(ceiling,amount(currentCap(limit.id))):ceiling
        if (tokens > effective-Number(row.tokensUsed) ||
            cost > amount(limit.maxCost)-Number(row.costUsed)) throw Error('Route budget exhausted')
        db.prepare('INSERT INTO team_scopes VALUES(?,?,?)').run(workspace,limit.id,request)
      }
      db.prepare("INSERT INTO team_holds VALUES(?,?,'held',?,?)").run(workspace,request,tokens,cost)
      db.prepare('INSERT INTO team_requests VALUES(?,?,?)').run(workspace,request,this.#scope)
      if(trace)db.prepare('INSERT INTO team_route_trace VALUES(?,?,?,?,?,?,?)')
        .run(workspace,request,trace.instanceId,trace.account,trace.provider,trace.model,trace.version)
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
