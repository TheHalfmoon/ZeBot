// Owner-side projection of completed W06 interactions. History never grants authority.
import {join} from 'node:path'
import {openConversation} from '../../apps/shell/index.ts'
import type {createReportSession} from './durable.ts'

type Entry={
  action:'prepare'|'pause'|'resume'|'approve'|'save'|'cancel'
  fixture:'report-01'|'report-02'|'report-03'
  language:'en'|'ar'
  date:string
  slot:string
  total?:number
}
// Reconstruct a narrow DTO on both sides of storage. A damaged cache cannot
// disclose arbitrary keys, paths, capability references or free-form text.
function metadata({action,fixture,language,date,slot,total}:Entry):Entry{
  if(!['prepare','pause','resume','approve','save','cancel'].includes(action)||
     !['report-01','report-02','report-03'].includes(fixture)||!['en','ar'].includes(language)||
     typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.startsWith('0000')||
     new Date(date).toISOString().slice(0,10)!==date||
     typeof slot!=='string'||!/^\d{1,3}$/.test(slot)||slot.startsWith('0'))throw Error('Invalid activity')
  const entry={action,fixture,language,date,slot}
  if(!['prepare','approve','save'].includes(action))return entry
  if(!Number.isSafeInteger(total))throw Error('Invalid result')
  return {...entry,total}
}

export function reportThread(root:string,session:ReturnType<typeof createReportSession>,authorized:()=>boolean){
  let thread:ReturnType<typeof openConversation>|undefined
  function projection(){
    return thread??=openConversation({file:join(root,'report-thread.sqlite'),workspace:'report-workspace',
      principal:'report-operator',account:'report-operator',thread:'local-reports',owner:session.authority(),authorized})
  }
  return {
    close(){thread?.close()},
    history(){
      if(!authorized())throw Error('Denied')
      if(!session.resume())return {events:[]}
      const {events}=projection().recent()
      return {events:events.map(e=>{
        if(e.kind!=='progress')throw Error('Invalid activity')
        return metadata(JSON.parse(e.text))
      })}
    },
    record(value:Entry){
      const entry=metadata(value)
      const store=projection()
      const {seq}=store.recent()
      // Revisions identify observed interactions, never W08 decision revisions.
      const task=['report',entry.fixture,entry.language,entry.date,entry.slot].join('-')
      store.progress(seq,{task,revision:seq+1,text:JSON.stringify(entry),
        phase:['cancel','save','approve'].includes(entry.action)?'stopped':'waiting'})
    }
  }
}
