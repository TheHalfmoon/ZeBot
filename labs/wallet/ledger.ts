// C06 labWallet atomic() and amount adapted from the adjacent frozen simulator.
// C11 per-route cap accounting, now shared by workers. M01 same-unit arithmetic.
// Offline simulator only. See README.md for sources and notices.
import {DatabaseSync} from 'node:sqlite'

export function check(value:unknown):asserts value{
  if(!value)throw Error('Wallet simulation unavailable')
}
export function id(value:string){
  check(typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(value)&&!/\d{7}/.test(value))
  return value
}
export const timestamp=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<8640000000000000
export const valid=(n:number)=>Number.isSafeInteger(n)&&n>0&&n<=100_000_000
export function amount(n:number){check(valid(n));return n}
// Only normalized SAR halalas enter these operations. Never convert currencies.
export function add(a:number,b:number){
  const total=a+b
  check(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&Number.isSafeInteger(total))
  return total
}
export const subtract=(a:number,b:number)=>add(a,-b)

export function journal<T>(file:string,binding:string,initial:T,now:()=>number){
  const db=new DatabaseSync(file,{allowExtension:false})
  const close=()=>{if(db.isOpen)db.close()}
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS simulation(id INTEGER PRIMARY KEY,binding TEXT NOT NULL,high INTEGER NOT NULL,body TEXT NOT NULL) STRICT')
    db.prepare('INSERT OR IGNORE INTO simulation VALUES(1,?,0,?)').run(binding,JSON.stringify(initial))
    check(db.prepare('SELECT binding FROM simulation WHERE id=1').get()?.binding===binding)
  }catch(error){close();throw error}
  function atomic<R>(fn:(state:T,time:number,observeTime:()=>number)=>R){
    db.exec('BEGIN IMMEDIATE')
    try{
      const row=db.prepare('SELECT * FROM simulation WHERE id=1').get()!
      check(row.binding===binding)
      let high=Number(row.high)
      function observeTime(){
        const time=now()
        check(timestamp(time)&&time>=high)
        if(time>high)db.prepare('UPDATE simulation SET high=? WHERE id=1').run(time)
        high=time
        return time
      }
      const time=observeTime()
      const state=JSON.parse(String(row.body)) as T
      let result:R
      try{result=fn(state,time,observeTime)}
      catch(error){
        // Even a denied request must not reopen an elapsed quote by rewinding time.
        db.exec('COMMIT')
        throw error
      }
      const body=JSON.stringify(state)
      if(body!==row.body)db.prepare('UPDATE simulation SET body=? WHERE id=1').run(body)
      db.exec('COMMIT')
      return result
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  return {atomic,close}
}
