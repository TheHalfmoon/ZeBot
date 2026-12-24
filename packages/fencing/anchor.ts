// W46 synthetic independent persistence boundary. Reuse witness.ts durable
// SQLite discipline and W05 compare-and-swap. The coordinator owns this DB.
// Never place it in the owner's backup or accept an endpoint from a client.
import {DatabaseSync} from 'node:sqlite'

export interface Anchor {
  current(workspace:string):string|undefined
  replace(workspace:string,previous:string|null,next:string):boolean
}

export function localAnchor(path:string){
  const db=new DatabaseSync(path,{allowExtension:false})
  try{
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS authority_heads(workspace TEXT PRIMARY KEY, token TEXT NOT NULL) STRICT`)
  }catch(error){db.close();throw error}
  return {
    current(workspace:string){
      return db.prepare('SELECT token FROM authority_heads WHERE workspace=?').get(workspace)?.token as string|undefined
    },
    replace(workspace:string,previous:string|null,next:string){
      if(!/^[a-f0-9]{64}$/.test(next)||next===previous)throw Error('invalid anchor')
      const result=previous===null?
        db.prepare('INSERT OR IGNORE INTO authority_heads VALUES (?,?)').run(workspace,next):
        db.prepare('UPDATE authority_heads SET token=? WHERE workspace=? AND token=?').run(next,workspace,previous)
      return result.changes===1
    },
    close(){db.close()}
  } satisfies Anchor & {close():void}
}
