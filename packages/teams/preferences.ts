// W11. Reuse C12 route identity and W11 SQLite reservation transaction boundaries.
// Store only registry references and a digest. No raw keys, endpoint or conversation.
import type {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {isKeyReference} from '../policy/keyring.ts'
import {costByCategory} from './reserve.ts'
import type {Route} from './index.ts'

function fingerprint(r:Route){
  costByCategory(r,0,0)
  const fields:(string|number)[]=[r.provider,r.version,r.instanceId,r.account,
    r.credential,r.model,r.endpoint,r.context,r.microUnitsPerToken]
  if(r.pricing)fields.push(r.pricing.revision,r.pricing.input,r.pricing.output)
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex')
}
type Selection=Route
type Authority={available:()=>readonly Route[],allowed:(workspace:string,bot:string,route:Route)=>boolean}

// Trusted owner only. A changed registry row requires fresh user selection.
// This lives beside the team budget tables in a dedicated synthetic profile.
export function preferences(db:DatabaseSync,workspace:string,authority:Authority){
  const slug=/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/
  if(!slug.test(workspace)) throw Error('Invalid workspace')
  db.exec(`CREATE TABLE IF NOT EXISTS bot_choices(
    workspace TEXT NOT NULL,bot TEXT NOT NULL,revision INTEGER NOT NULL,digest TEXT NOT NULL,
    PRIMARY KEY(workspace,bot)
  ) STRICT`)
  function route(bot:string,test:(r:Route)=>boolean){
    if(!slug.test(bot))throw Error('Invalid bot')
    const matches=authority.available().filter(r=>r.enabled===true && test(r))
    const r=structuredClone(matches[0])
    if(!r || matches.length!==1 || !isKeyReference(r.credential) ||
      authority.allowed(workspace,bot,structuredClone(r))!==true) throw Error('Unavailable selection')
    return r
  }
  return {
    // Keep a revision after disconnect so an old create/update cannot
    // silently reconnect. No registry lookup or vault key is needed to clear.
    binding(bot:string){
      if(typeof bot!=='string'||!slug.test(bot))throw Error('Invalid bot')
      const row=db.prepare('SELECT revision,digest FROM bot_choices WHERE workspace=? AND bot=?').get(workspace,bot)
      return {revision:row?Number(row.revision):0,configured:!!row&&row.digest!==''}
    },
    disconnect(bot:string,expected:number){
      if(typeof bot!=='string'||!slug.test(bot)||!Number.isSafeInteger(expected)||expected<1||
        !Number.isSafeInteger(expected+1))throw Error('Invalid disconnect')
      const result=db.prepare(`UPDATE bot_choices SET digest='',revision=revision+1
        WHERE workspace=? AND bot=? AND revision=? AND digest<>''`).run(workspace,bot,expected)
      if(result.changes!==1)throw Error('Stale selection')
      return {revision:expected+1,configured:false}
    },
    read(bot:string){
      const row=db.prepare('SELECT digest,revision FROM bot_choices WHERE workspace=? AND bot=?').get(workspace,bot)
      if(!row||row.digest==='')return undefined
      return {revision:Number(row.revision),selection:route(bot,r=>fingerprint(r)===row.digest)}
    },
    choose(bot:string,expected:number,choice:Selection){
      if(!Number.isSafeInteger(expected+1)||expected<0||!Number.isSafeInteger(expected)) throw Error('Invalid revision')
      const {instanceId,model,account,credential,provider}=structuredClone(choice)
      const selection=route(bot,r=>r.instanceId===instanceId && r.model===model &&
        r.account===account && r.credential===credential && r.provider===provider)
      const digest=fingerprint(selection)
      if(digest!==fingerprint(choice)) throw Error('Stale selection')
      const result=expected===0?
        db.prepare('INSERT OR IGNORE INTO bot_choices VALUES(?,?,1,?)').run(workspace,bot,digest):
        db.prepare('UPDATE bot_choices SET digest=?,revision=revision+1 WHERE workspace=? AND bot=? AND revision=?')
          .run(digest,workspace,bot,expected)
      if(result.changes!==1)throw Error('Stale selection')
      return {revision:expected+1,selection}
    }
  }
}
