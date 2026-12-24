// W22 trusted synthetic owner only. C01/C44 via W07, H01 metadata reader.
// See README.md for donor pins and notices. No executor or content preprocessing.
import {createPublicKey,hash,sign,verify,type KeyObject} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {Teaching} from '../../packages/teach/index.ts'
import type {openSchedules} from '../../packages/schedules/index.ts'

type Catalog=ConstructorParameters<typeof Teaching>[3]
type Events=Parameters<Teaching['capture']>[0]
type Graph=ReturnType<Teaching['canvas']>
type Settings={
  db:DatabaseSync; workspace:string; profile:string; reviewer:KeyObject
  consent:()=>boolean; catalog:Catalog; present:(target:string)=>boolean
  schedules:ReturnType<typeof openSchedules>
}
type Bundle={workspace:string;profile:string;events:Events;graph:Graph}
const digest=(text:string)=>hash('sha256',text)
function check(value:unknown):asserts value{if(!value)throw Error('Skill review required')}
function diff(a:Bundle,b:Bundle){
  const changed:number[]=[]
  function step(bundle:Bundle,i:number){
    const event=bundle.events[i]
    return [event,bundle.graph.bindings.find(binding=>binding.target===event?.target)]
  }
  for(let i=0;i<Math.max(a.events.length,b.events.length);i++)
    if(JSON.stringify(step(a,i))!==JSON.stringify(step(b,i)))changed.push(i)
  return changed
}

export function studio({db,workspace,profile,reviewer,consent,catalog,present,schedules}:Settings){
  check(!db.isTransaction)
  check([workspace,profile].every(id=>typeof id==='string'&&/^[\w-]{1,64}$/.test(id)))
  check(reviewer.type==='private'&&reviewer.asymmetricKeyType==='ed25519')
  const key=createPublicKey(reviewer)
  const scope=digest(JSON.stringify([workspace,profile,key.export({type:'spki',format:'pem'})]))
  db.exec(`CREATE TABLE IF NOT EXISTS studio_owner(id INTEGER PRIMARY KEY,scope TEXT,epoch INTEGER);
    CREATE TABLE IF NOT EXISTS bundles(version TEXT PRIMARY KEY,body TEXT,signature TEXT);
    CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY,version TEXT,revision INTEGER,activation TEXT);`)
  db.prepare('INSERT OR IGNORE INTO studio_owner VALUES(1,?,0)').run(scope)
  check(db.prepare('SELECT scope FROM studio_owner WHERE id=1').get()?.scope===scope)
  // Only construction claims the latest generation. An older handle never adopts
  // another session's epoch, even when a trusted callback reopens the studio.
  const claim=db.prepare('UPDATE studio_owner SET epoch=epoch+1 WHERE id=1 AND scope=? RETURNING epoch').get(scope)
  check(claim&&Number.isSafeInteger(claim.epoch))
  let owned=Number(claim.epoch)
  // Keep W07's independent transactions scoped to this owner generation.
  const teaching=new Teaching(db,digest(JSON.stringify([scope,owned])),consent,catalog)
  let pending:ReturnType<typeof stage>|undefined
  let grant:{version:string,epoch:number,skillVersionId:string}|undefined
  let bound:{id:string,revision:number,activation:string,epoch:number}|undefined
  function epoch(){return Number(db.prepare('SELECT epoch FROM studio_owner WHERE id=1 AND scope=?').get(scope)?.epoch)}
  function current(){check(owned===epoch())}
  function disable(){
    check(!db.isTransaction)
    const next=db.prepare('UPDATE studio_owner SET epoch=epoch+1 WHERE id=1 AND scope=? AND epoch=? RETURNING epoch')
      .get(scope,owned)
    check(next&&Number.isSafeInteger(next.epoch))
    owned=Number(next.epoch)
    grant=undefined
    pending=undefined
    bound=undefined
    teaching.disable()
  }
  function allowed(){
    try{check(consent()===true)}catch(error){disable();throw error}
  }
  function statement(text:string){return Buffer.from(JSON.stringify(['ze.skill.v1',scope,text]))}
  function view(version:string){
    allowed()
    current()
    check(typeof version==='string'&&/^[a-f0-9]{64}$/.test(version))
    const row=db.prepare('SELECT body,signature FROM bundles WHERE version=?').get(version)
    check(row&&typeof row.body==='string'&&typeof row.signature==='string'&&digest(row.body)===version)
    check(verify(null,statement(row.body),key,Buffer.from(row.signature,'base64')))
    return {version,text:row.body}
  }
  function stage(events:Events,condition:Graph['condition'],before?:Bundle){
    allowed()
    check(Array.isArray(events)&&events.length<=200)
    const safe:Events[number][]=[]
    for(const {at,kind,target} of events){
      check(Number.isSafeInteger(at)&&at>=(safe.at(-1)?.at??0))
      safe.push({at,kind,target})
      if(kind==='submit')break
    }
    const draft=teaching.capture(safe,condition)
    current()
    const bundle={workspace,profile,events:safe,graph:draft.graph}
    const text=JSON.stringify(bundle)
    return Object.freeze({state:'review',text,version:digest(text),skillVersionId:draft.skillVersionId,
      epoch:owned,changedSteps:Object.freeze(before?diff(before,bundle):[])})
  }
  function prepare(text:string,repair=false){
    disable()
    allowed()
    try{
      check(typeof text==='string'&&Buffer.byteLength(text)<=131072)
      const old:Bundle=JSON.parse(text)
      check(old.workspace===workspace&&old.profile===profile)
      const review=stage(old.events,old.graph.condition,old)
      const candidate:Bundle=JSON.parse(review.text)
      // Only recorded binding coordinates may drift. Reject any extra field or operation.
      const bindings=candidate.graph.bindings.map((binding,index)=>{
        const prior=old.graph.bindings[index]!
        check(prior.target===binding.target&&prior.role===binding.role&&
          Number.isSafeInteger(prior.slot)&&prior.slot>=0&&Number.isSafeInteger(prior.revision)&&prior.revision>0)
        return {...binding,slot:prior.slot,revision:prior.revision}
      })
      check(JSON.stringify({...candidate,graph:{...candidate.graph,bindings}})===text)
      if(!repair&&review.text!==text)return {state:'drifted',changedSteps:review.changedSteps}
      pending=review
      return review
    }catch{return {state:'disabled'}}
  }
  function canvas(ticket:unknown){
    allowed()
    check(pending&&ticket===pending&&pending.epoch===epoch())
    const graph=teaching.canvas(JSON.stringify(JSON.parse(pending.text).graph))
    current()
    return graph
  }
  function inspect(token:unknown){
    allowed()
    check(grant&&token===grant&&grant.epoch===epoch())
    try{
      const {text}=view(grant.version)
      const graph=teaching.inspect(grant.skillVersionId).graph
      check(grant===token&&grant.epoch===epoch()&&JSON.stringify(JSON.parse(text).graph)===JSON.stringify(graph))
      return {graph,version:grant.version}
    }catch(error){disable();throw error}
  }
  function currentReview(){
    if(!grant||grant.epoch!==epoch())return undefined
    try{return inspect(grant).version}
    catch{allowed();return undefined}
  }
  type Tasks=ReturnType<typeof schedules.list>
  function weekly(tasks:Tasks,id:string){
    const task=tasks[0]
    return tasks.length===1&&task?.rule.id===id&&task.rule.repeat==='weekly'&&task.rule.kind==='read'&&
      task.state==='active'&&task.unconfirmed===false&&task.activation?task:undefined
  }
  function linked(tasks:Tasks,link:Record<string,unknown>,version:string|undefined){
    if(!grant||!bound||grant.epoch!==epoch()||bound.epoch!==grant.epoch||
      version!==grant.version||link.version!==version||link.id!==bound.id||
      link.revision!==bound.revision||link.activation!==bound.activation)return false
    const task=weekly(tasks,bound.id)
    return !!task&&task.rule.revision===bound.revision&&task.activation===bound.activation
  }
  function run(token:unknown){
    const {graph,version}=inspect(token)
    const active=graph.condition.kind==='manual'||present(graph.condition.target)===true
    inspect(token)
    return {version,state:!active?'condition-false':graph.reviewSubmission?'submit-review':'preview',
      steps:active?graph.actions:[]}
  }
  return Object.freeze({
    disable,view,canvas,run,
    // H01: list metadata only, fetch a single inactive signed bundle on demand.
    list(){
      allowed()
      const reviewed=currentReview()
      return db.prepare('SELECT version FROM bundles ORDER BY rowid').all().map(({version})=>({
        version,state:reviewed===version?'reviewed':'inactive'
      }))
    },
    compare(from:string,to:string){
      const a:Bundle=JSON.parse(view(from).text)
      const b:Bundle=JSON.parse(view(to).text)
      return {changedSteps:diff(a,b),conditionChanged:JSON.stringify(a.graph.condition)!==JSON.stringify(b.graph.condition),
        submissionChanged:a.graph.reviewSubmission!==b.graph.reviewSubmission}
    },
    record(events:Events,condition:Graph['condition']){
      disable()
      return pending=stage(events,condition)
    },
    import(text:string){return prepare(text)},
    repair(version:string){
      disable()
      return prepare(view(version).text,true)
    },
    restore(version:string){
      disable()
      return prepare(view(version).text)
    },
    approve(ticket:unknown){
      canvas(ticket)
      const review=pending!
      pending=undefined
      teaching.approve(review.skillVersionId)
      const signature=sign(null,statement(review.text),reviewer).toString('base64')
      current()
      db.prepare('INSERT OR IGNORE INTO bundles SELECT ?,?,? FROM studio_owner WHERE id=1 AND scope=? AND epoch=?')
        .run(review.version,review.text,signature,scope,review.epoch)
      view(review.version)
      check(owned===review.epoch)
      current()
      return grant=Object.freeze({version:review.version,epoch:review.epoch,skillVersionId:review.skillVersionId})
    },
    bind(token:unknown,id:string){
      const {version}=inspect(token)
      const task=weekly(schedules.list(),id)
      check(task?.activation&&grant&&grant===token&&grant.epoch===epoch())
      check(db.prepare('INSERT OR REPLACE INTO links SELECT ?,?,?,? FROM studio_owner WHERE id=1 AND scope=? AND epoch=?')
        .run(id,version,task.rule.revision,task.activation,scope,grant.epoch).changes===1)
      bound={id,revision:task.rule.revision,activation:task.activation,epoch:grant.epoch}
    },
    poll(token:unknown){
      const {version}=inspect(token)
      check(bound)
      const link=db.prepare('SELECT * FROM links WHERE id=?').get(bound.id)
      const tasks=schedules.list()
      check(link&&linked(tasks,link,version))
      // Hold the studio writer lock only while consuming the independent W09 slot.
      db.exec('BEGIN IMMEDIATE')
      let offers:ReturnType<typeof schedules.poll>
      try{
        current()
        offers=schedules.poll()
        db.exec('COMMIT')
      }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
      return offers.map(offer=>{
        check(offer.id===bound?.id&&offer.revision===link.revision&&offer.kind==='read')
        return {...run(token),slot:offer.slot}
      })
    },
    cleanup(){
      allowed()
      const tasks=schedules.list()
      const reviewed=currentReview()
      return db.prepare('SELECT * FROM links').all().map(link=>{
        const {id,version}=link
        const state=tasks.find(task=>task.rule.id===id)?.state??'missing'
        return {id,version,state,reviewRequired:!linked(tasks,link,reviewed)}
      })
    }
  })
}
