import {DatabaseSync} from 'node:sqlite'
import {check,digest} from './slots.ts'

export type Marks={epoch:number,deletion:number,holds:string[],sequenceFloor?:number,readerFloor?:number}
export type State={active:number,floor:number,minReader:number,paused:number,permits:number,epoch:number,deletion:number,schema:number}
const migration='ALTER TABLE owner ADD COLUMN compatibility INTEGER NOT NULL DEFAULT 2'
export const cuts=['pause','drain','checkpoint','stage','alter','log','shadow','switch','commit','release']
export type Marker=(step:string)=>void
export function state(db:DatabaseSync){
  return db.prepare('SELECT * FROM owner WHERE id=1').get() as unknown as State
}
export function validate(db:DatabaseSync,witness:Marks){
  const s=state(db)
  check(s.epoch===witness.epoch&&s.deletion===witness.deletion&&s.permits===0)
  const sequenceFloor=witness.sequenceFloor??1
  check(Number.isSafeInteger(s.floor)&&s.floor>=sequenceFloor&&
    [1,2].includes(s.minReader)&&s.minReader>=(witness.readerFloor??1)&&[1,2].includes(s.active))
  const held=db.prepare("SELECT id FROM effect WHERE state='held' ORDER BY id").all().map(r=>r.id)
  check(JSON.stringify(held)===JSON.stringify(witness.holds)&&
    !db.prepare("SELECT id FROM effect WHERE state IS NULL OR state NOT IN ('held','verified')").get())
  const history=db.prepare('SELECT * FROM migrations').all()
  if(s.schema===1)check(history.length===0)
  else check(s.schema===2&&history.length===1&&history[0]!.version===2&&history[0]!.checksum===digest(migration)
    &&db.prepare('SELECT compatibility FROM owner').get()?.compatibility===2)
  // Keep this witness's lower bound separate from the installed high-water mark.
  return {...s,sequenceFloor}
}
export function migrate(db:DatabaseSync,schema:number,mark:Marker){
  const before=state(db)
  check(schema>=before.schema)
  if(schema===before.schema)return
  check(before.schema===1&&schema===2)
  db.exec(migration)
  mark('alter')
  db.prepare('INSERT INTO migrations VALUES(2,?)').run(digest(migration))
  db.exec('UPDATE owner SET schema=2')
  mark('log')
}
