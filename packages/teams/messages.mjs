// W11 synthetic desktop owner. Reuse rosters.mjs read/bindings and W30
// apps/shell/chat.mjs page() ordering and credential screening. CI003/CI010
// require explicit audiences by stable ID. See README.md and T3-Code-LICENSE.txt.
import {sensitiveText} from '../memory/indexer.ts'

function reject(code='INVALID_REQUEST'){
  throw Object.assign(Error(code),{code})
}
const fields={
  messagePage:['op','id','revision','before'],
  messageList:['op','id','revision','before'],
  messagePost:['op','id','revision','text','recipients'],
  messageContext:['op','id','revision','recipients','seqs']
}
const positive=n=>Number.isSafeInteger(n)&&n>0

export function openMessages(db,rosters){
  db.exec(`CREATE TABLE IF NOT EXISTS team_messages(
    seq INTEGER PRIMARY KEY AUTOINCREMENT, roster TEXT NOT NULL,
    revision INTEGER NOT NULL, text TEXT NOT NULL, recipients TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS team_messages_history ON team_messages(roster,revision,seq);
  CREATE TRIGGER IF NOT EXISTS team_messages_delete AFTER DELETE ON rosters
    BEGIN DELETE FROM team_messages WHERE roster=OLD.id; END`)
  return function run(command,bots){
    if(!command||typeof command!=='object'||Array.isArray(command))reject()
    const {op,id,revision,text,recipients,before=Number.MAX_SAFE_INTEGER,seqs=[]}=command
    if(typeof op!=='string'||!Object.hasOwn(fields,op)||!positive(revision)||
       Object.keys(command).some(key=>!fields[op].includes(key)))reject()
    const roster=rosters({op:'rosterRead',id},bots)
    if(roster.revision!==revision)reject('STALE_TEAM')
    const active=roster.ids.filter(bot=>!roster.paused.includes(bot))
    function audience(ids){
      if(!Array.isArray(ids)||!ids.length||ids.length>active.length||new Set(ids).size!==ids.length)reject()
      for(const bot of ids)if(!active.includes(bot))reject('STALE_TEAM')
      return [...ids]
    }
    function message(row){
      return {seq:row.seq,author:'user',text:row.text,revision,recipients:audience(JSON.parse(row.recipients))}
    }
    if(op==='messageList'||op==='messagePage'){
      // Full history is for the local owner only. A new roster revision
      // must never inherit the previous membership's conversation.
      if(!positive(before))reject()
      const page=db.prepare(`SELECT seq,text,recipients FROM team_messages
        WHERE roster=? AND revision=? AND seq<? ORDER BY seq DESC LIMIT 51`)
        .all(id,revision,before)
      const rows=page.slice(0,50).reverse().map(message)
      return op==='messageList'?rows:{rows,older:page.length>50?rows[0].seq:null}
    }
    const targets=audience(recipients)
    if(op==='messagePost'){
      if(typeof text!=='string'||!text.trim()||text.length>4096||text.includes('\0')||
         !text.isWellFormed()||sensitiveText(text))reject()
      const row=db.prepare(`INSERT INTO team_messages(roster,revision,text,recipients)
        VALUES(?,?,?,?) RETURNING seq,text,recipients`).get(id,revision,text,JSON.stringify(targets))
      return message(row)
    }
    // The owner derives targets from the entire dispatch path, including
    // every reviewer who might read a generated answer. No implicit history.
    if(!Array.isArray(seqs)||seqs.length>16||new Set(seqs).size!==seqs.length)reject()
    if(!seqs.length)return []
    for(const seq of seqs)if(!positive(seq))reject()
    const rows=db.prepare(`SELECT seq,text,recipients FROM team_messages
      WHERE roster=? AND revision=? AND seq IN (SELECT value FROM json_each(?)) ORDER BY seq`)
      .all(id,revision,JSON.stringify(seqs))
    if(rows.length!==seqs.length)reject('STALE_TEAM')
    return rows.map(row=>{
      const item=message(row)
      if(targets.some(bot=>!item.recipients.includes(bot)))reject('STALE_TEAM')
      return {seq:item.seq,author:item.author,text:item.text}
    })
  }
}
