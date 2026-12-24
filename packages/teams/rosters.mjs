// W11 desktop.mjs saved/restore adaptation. Reuse the local bot validation
// and five-field configuration fingerprint. See README.md and T3-Code-LICENSE.txt.
// A roster is only a selection. The desktop owner supplies the current bots.
import {hash,randomUUID} from 'node:crypto'

function reject(code='INVALID_REQUEST'){
  throw Object.assign(Error(code),{code})
}
const validId=id=>typeof id==='string'&&/^[\w-]{1,96}$/.test(id)
function members(ids,lead,paused){
  if(!Array.isArray(ids)||!ids.length||ids.length>16||new Set(ids).size!==ids.length||
    !Array.isArray(paused)||paused.length>=ids.length||new Set(paused).size!==paused.length||
    !ids.includes(lead)||paused.includes(lead))reject()
  for(const id of ids)if(!validId(id))reject()
  for(const id of paused)if(!ids.includes(id))reject()
}
function bindings(ids,bots,code){
  if(!Array.isArray(bots))reject()
  return ids.map(id=>{
    const matching=bots.filter(bot=>bot?.id===id)
    const b=matching[0]
    if(matching.length!==1||b.disabled||b.enabled===false||b.disconnected||
      typeof b.name!=='string'||!b.name.trim()||b.name.length>80||
      typeof b.instructions!=='string'||b.instructions.length>8192||
      !['ollama','ollama-local','lmstudio'].includes(b.provider)||typeof b.model!=='string'||
      !/^[\w][\w.:+/@-]{0,255}$/.test(b.model)||/oskey:|cloud|ollama\.com|\.\.|:\/\//i.test(b.model))reject(code)
    return hash('sha256',JSON.stringify([b.id,b.name,b.instructions,b.provider,b.model]))
  })
}
const fields={
  rosterList:['op'],rosterRead:['op','id'],rosterDelete:['op','id','revision'],
  rosterSave:['op','title','ids','lead','paused','id','revision']
}

export function openRosters(db){
  db.exec(`CREATE TABLE IF NOT EXISTS rosters(
    id TEXT PRIMARY KEY,title TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),
    ids TEXT NOT NULL,lead TEXT NOT NULL,paused TEXT NOT NULL,bindings TEXT NOT NULL
  ) STRICT`)
  function read(id,bots,expected){
    const row=db.prepare('SELECT * FROM rosters WHERE id=?').get(id)
    if(!row||expected!==undefined&&row.revision!==expected)reject('STALE')
    const ids=JSON.parse(row.ids),paused=JSON.parse(row.paused)
    members(ids,row.lead,paused)
    if(JSON.stringify(bindings(ids,bots,'STALE_TEAM'))!==row.bindings)reject('STALE_TEAM')
    return {id,title:row.title,revision:row.revision,ids,lead:row.lead,paused}
  }
  return function run(command,bots){
    if(!command||typeof command!=='object'||Array.isArray(command))reject()
    const {op,id,revision,ids,lead,paused,title}=command
    if(typeof op!=='string'||!Object.hasOwn(fields,op)||
      Object.keys(command).some(k=>!fields[op].includes(k)))reject()
    if(op==='rosterList')return db.prepare('SELECT id,title,revision FROM rosters ORDER BY rowid DESC')
      .all().map(row=>({...row}))
    if(op==='rosterRead'){
      if(!validId(id))reject()
      return read(id,bots)
    }
    const create=op==='rosterSave'&&id===undefined&&revision===undefined
    if(!create&&(!validId(id)||!Number.isSafeInteger(revision)||revision<1))reject()
    // Permit removal even after a member is disconnected or deleted.
    if(op==='rosterDelete'){
      if(db.prepare('DELETE FROM rosters WHERE id=? AND revision=?').run(id,revision).changes!==1)reject('STALE')
      return true
    }
    if(typeof title!=='string'||!title.trim()||title.length>80||title.includes('\0'))reject()
    members(ids,lead,paused)
    if(!create)read(id,bots,revision)
    const args=[title.trim(),JSON.stringify(ids),lead,JSON.stringify(paused),JSON.stringify(bindings(ids,bots))]
    const key=create?randomUUID():id
    if(create){
      db.prepare('INSERT INTO rosters(title,ids,lead,paused,bindings,id,revision) VALUES(?,?,?,?,?,?,1)')
        .run(...args,key)
    }else{
      if(revision===Number.MAX_SAFE_INTEGER)reject()
      const updated=db.prepare(`UPDATE rosters SET title=?,ids=?,lead=?,paused=?,bindings=?,revision=revision+1
        WHERE id=? AND revision=?`).run(...args,key,revision)
      if(updated.changes!==1)reject('STALE')
    }
    return {id:key,title:title.trim(),revision:create?1:revision+1,ids:[...ids],lead,paused:[...paused]}
  }
}
