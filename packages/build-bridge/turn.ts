// C09 composer guard and C16 receipt reconciliation, Zain dac15f2d.
// Persist the pending dispatch identity before handback. A missing link
// means unknown outcome. Never infer non-submission from an empty lookup.
import type {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'

export type Scope={request:string,thread:string,project:string,base:string,expires:number}
// C09 useComposerSend: copy the text-only send guard, substituting a
// trusted owner snapshot for React refs and omitting presentation.
export type Composer={isEditing:boolean,pendingApprovals:readonly unknown[],hasNonPromptContent:boolean}
export function blocked(draft:Composer){
  return draft.isEditing||draft.pendingApprovals.length>0||draft.hasNonPromptContent
}
export type Coordinator={role:string,profile:string,context:string}
export type Turn=Scope & {coordinator:Coordinator,child:string,branch:string,file:'checkout.json',task:'fix checkout',test:'discount-v1'}
export type Progress=Turn & {cursor:number,phase:'running'|'ready'}
export type Adapter={
  listProjects():{id:string,name:string}[]
  prepare(id:string):{project:string,base:string}
  submitTurn(turn:Turn):void
  status(child:string):Progress|undefined
  watch(child:string,cursor:number):Progress|undefined
  cancel(child:string):{child:string,cancelled:boolean}
  getPatch(child:string):Progress & {after:string}
}
export function validate(turn:Turn,update:Progress,minimum:number){
  const {cursor,phase,...binding}=update
  if(!isDeepStrictEqual(binding,turn)||!Number.isSafeInteger(cursor)||cursor<minimum||
      !['running','ready'].includes(phase))throw Error('Stale worker')
}

export function journal(db:DatabaseSync){
  db.exec(`CREATE TABLE IF NOT EXISTS build_turns(
    child TEXT PRIMARY KEY, binding TEXT NOT NULL, cursor INTEGER NOT NULL,
    state TEXT NOT NULL, result TEXT
  ) STRICT`)
  function read(child:string){
    const row=db.prepare('SELECT * FROM build_turns WHERE child=?').get(child)
    if(!row)throw Error('Unknown child')
    return {turn:JSON.parse(String(row.binding)) as Turn,cursor:Number(row.cursor),
      state:String(row.state),result:row.result?JSON.parse(String(row.result)):undefined}
  }
  return {read,
    begin(turn:Turn){
      const inserted=db.prepare("INSERT INTO build_turns VALUES(?,?,0,'pending',NULL) ON CONFLICT(child) DO NOTHING")
        .run(turn.child,JSON.stringify(turn))
      if(!isDeepStrictEqual(read(turn.child).turn,turn))throw Error('Changed approval')
      return inserted.changes===1
    },
    advance(child:string,cursor:number,state:'running'|'ready'|'cancelling'|'cancelled'|'verified',result?:unknown){
      const previous=read(child)
      const allowed={
        running:['pending','running'],ready:['pending','running','ready'],
        cancelling:['pending','running','ready'],cancelled:['cancelling'],verified:['ready']
      }
      if(!allowed[state].includes(previous.state)||cursor<previous.cursor||
        (previous.state==='ready'&&cursor!==previous.cursor)||
        (previous.state==='running'&&state==='ready'&&cursor===previous.cursor))
        throw Error('Stale turn')
      if(previous.state==='ready'&&state==='ready'&&previous.result){
        if(result!==undefined&&previous.result!==result)throw Error('Changed patch')
        return
      }
      const change=db.prepare(`UPDATE build_turns SET cursor=?,state=?,result=?
        WHERE child=? AND cursor=? AND state=? AND result IS ?`)
        .run(cursor,state,result?JSON.stringify(result):null,child,previous.cursor,previous.state,
          previous.result?JSON.stringify(previous.result):null)
      if(change.changes!==1)throw Error('Stale turn')
    }
  }
}
