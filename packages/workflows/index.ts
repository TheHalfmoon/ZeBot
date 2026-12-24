// W39 offline owner. Adapt W22 studio review and W07 teaching, retain W09
// civil time semantics. See README.md for COPY-FIRST units and notices.
import {createPublicKey,hash,sign,verify,type KeyObject} from 'node:crypto'
import {isDeepStrictEqual as same} from 'node:util'
import {studio} from '../../apps/skills/index.ts'
import {occurrence} from '../schedules/index.ts'

type Settings=Parameters<typeof studio>[0]
type Studio=ReturnType<typeof studio>
type Events=Parameters<Studio['record']>[0]
type Step=Omit<Events[number],'at'>
type Graph=ReturnType<Studio['canvas']>
type Trigger={kind:'manual'}|{kind:'event',source:string}|{kind:'weekly',date:string,time:string,zone:string}
type Canvas={trigger:Trigger,condition:Graph['condition'],nodes:Step[]}
type Body={schema:1,trigger:Trigger,lesson:{workspace:string,profile:string,events:Events,graph:Graph}}
type Options=Settings&{publisher:KeyObject,ceiling:{triggers:Trigger[],conditions:Graph['condition'][],nodes:Step[]}}
type Review=ReturnType<Studio['record']>
type Grant=ReturnType<Studio['approve']>
const digest=(text:string)=>hash('sha256',text)
function check(value:unknown):asserts value{if(!value)throw Error('Workflow review required')}
export function statement(text:string){return Buffer.from(JSON.stringify(['ze.workflow.v1',text]))}
function known<T>(value:T,list:T[]){
  const found=list.find(item=>same(item,value))
  check(found)
  return found
}
function words(input:string):Canvas{
  check(typeof input==='string'&&input.length<=16384)
  const match=/^(Manual|On ([a-zA-Z][\w-]{0,63})|Every week from (\d{4}-\d\d-\d\d) at (\d\d:\d\d) ([\w+/-]+))(?: if (control-\d+) is present)? then (.+)$/.exec(input)
  check(match)
  const [,,source,date,time,zone,target,actions]=match
  const trigger:Trigger=source?{kind:'event',source}:date?{kind:'weekly',date,time:time!,zone:zone!}:{kind:'manual'}
  const nodes=actions!.split(', ').map(value=>{
    const item=/^(fill|click|select|upload|review submit) (control-\d+)$/.exec(value)
    check(item)
    return {kind:(item[1]==='review submit'?'submit':item[1]) as Step['kind'],target:item[2]!}
  })
  return {trigger,condition:target?{kind:'present',target}:{kind:'manual'},nodes}
}

export function workflows(input:Options){
  const {publisher,reviewer,db,consent,present}=input
  check(publisher.type==='public'&&publisher.asymmetricKeyType==='ed25519')
  const ceiling=structuredClone(input.ceiling)
  const key=createPublicKey(reviewer)
  const local=studio(input)
  db.exec('CREATE TABLE IF NOT EXISTS workflow_history(version TEXT PRIMARY KEY,body TEXT,signature BLOB) STRICT')
  function history(version:string):Body{
    check(consent()===true)
    const row=db.prepare('SELECT body,signature FROM workflow_history WHERE version=?').get(version)
    check(row&&typeof row.body==='string'&&row.signature instanceof Uint8Array&&digest(row.body)===version&&
      verify(null,statement(row.body),key,row.signature))
    const body:Body=JSON.parse(row.body)
    const text=JSON.stringify(body.lesson)
    check(local.view(digest(text)).text===text)
    return body
  }
  function reset(){
    pending=undefined
    active=undefined
    simulated=false
    local.disable()
  }
  function validate({trigger,condition,nodes}:Canvas){
    known(trigger,ceiling.triggers)
    known(condition,ceiling.conditions)
    check(Array.isArray(nodes)&&nodes.length&&nodes.length<=200)
    nodes.forEach((node,i)=>{
      known(node,ceiling.nodes)
      check(node.kind!=='submit'||i===nodes.length-1)
    })
    check(trigger.kind==='manual'||trigger.kind==='weekly'||trigger.kind==='event')
    if(trigger.kind==='weekly')occurrence(trigger)
  }
  function canvasOf({trigger,lesson}:Body):Canvas{
    return {trigger,condition:lesson.graph.condition,nodes:lesson.events.map(({kind,target})=>({kind,target}))}
  }
  function stage(trigger:Trigger,review:Review,before?:Body,explicitRepair=false){
    const lesson:Body['lesson']=JSON.parse(review.text)
    const body:Body={schema:1,trigger,lesson}
    validate(canvasOf(body))
    const text=JSON.stringify(body)
    check(Buffer.byteLength(text)<=131072)
    const old=before?.lesson
    const diff=Object.freeze({
      trigger:!!before&&!same(before.trigger,trigger),
      condition:!!old&&!same(old.graph.condition,lesson.graph.condition),
      effects:!!old&&!same(old.events,lesson.events),
      targets:!!old&&!same(old.graph.bindings,lesson.graph.bindings)
    })
    if(explicitRepair)check(old&&!diff.trigger&&!diff.condition&&!diff.effects&&diff.targets)
    // A new recording or signed package may already match today's catalog.
    // Compare against the last local approval regardless of how it arrived.
    const changed=new Set(review.changedSteps)
    if(old){
      const binding=(bundle:Body['lesson'],target?:string)=>bundle.graph.bindings.find(b=>b.target===target)
      const predicate=lesson.graph.condition
      const predicateOnly=predicate.kind==='present'&&!lesson.events.some(e=>e.target===predicate.target)&&
        !same(binding(old,predicate.target),binding(lesson,predicate.target))
      for(let i=0;i<Math.max(old.events.length,lesson.events.length);i++){
        const prior=old.events[i],next=lesson.events[i]
        if(predicateOnly||!same(prior,next)||!same(binding(old,prior?.target),binding(lesson,next?.target)))changed.add(i)
      }
    }
    const ticket=Object.freeze({state:'review' as const,text,version:digest(text),diff,
      changedSteps:Object.freeze([...changed].sort((a,b)=>a-b)),repair:diff.targets,
      firstDue:trigger.kind==='weekly'?occurrence(trigger):undefined})
    pending={review,ticket}
    return ticket
  }
  type Ticket=ReturnType<typeof stage>
  let pending:{review:Review,ticket:Ticket}|undefined
  let active:{token:Grant,proof:Readonly<{version:string}>}|undefined
  let simulated=false
  const last=db.prepare('SELECT version FROM workflow_history ORDER BY rowid DESC LIMIT 1').get()
  let previous=last?String(last.version):undefined
  function prepare(make:(disabledSteps:number[])=>Ticket){
    reset()
    const disabledSteps:number[]=[]
    try{return make(disabledSteps)}
    catch{
      reset()
      return Object.freeze({state:'disabled' as const,disabledSteps:Object.freeze(disabledSteps)})
    }
  }
  function compile(value:Canvas,disabledSteps:number[]){
    const {trigger,condition,nodes}=value
    check(same(value,{trigger,condition,nodes})&&Array.isArray(nodes)&&nodes.length<=200)
    nodes.forEach((node,i)=>{if(!ceiling.nodes.some(n=>same(n,node)))disabledSteps.push(i)})
    validate(value)
    const before=previous?history(previous):undefined
    return stage(trigger,local.record(nodes.map(({kind,target},at)=>({kind,target,at})),condition),before)
  }
  function canvas(ticket:unknown){
    check(pending&&ticket===pending.ticket)
    try{
      local.canvas(pending.review)
      return canvasOf(JSON.parse(pending.ticket.text))
    }catch(error){reset();throw error}
  }
  return Object.freeze({
    disable:reset,canvas,
    text(value:string){return prepare(blocked=>compile(words(value),blocked))},
    visual(value:Canvas){return prepare(blocked=>compile(structuredClone(value),blocked))},
    record(trigger:Trigger,condition:Graph['condition'],events:Events){
      return prepare(()=>{
        const before=previous?history(previous):undefined
        return stage(structuredClone(trigger),local.record(events,condition),before)
      })
    },
    import(pack:{text:string,signature:Uint8Array}){
      return prepare(blocked=>{
        const {text,signature}=pack
        check(typeof text==='string'&&Buffer.byteLength(text)<=131072&&signature.byteLength===64&&
          verify(null,statement(text),publisher,signature))
        const body:Body=JSON.parse(text)
        check(body.schema===1&&Array.isArray(body.lesson.events)&&body.lesson.events.length<=200)
        const value=canvasOf(body)
        value.nodes.forEach((node,i)=>{if(!ceiling.nodes.some(n=>same(n,node)))blocked.push(i)})
        const actions=body.lesson.graph.actions
        check(Array.isArray(actions)&&actions.length<=200)
        actions.forEach(({kind,target},i)=>{
          if((kind==='submit'||!ceiling.nodes.some(n=>same(n,{kind,target})))&&!blocked.includes(i))blocked.push(i)
        })
        check(!blocked.length)
        validate(value)
        const before=previous?history(previous):undefined
        const review=local.import(JSON.stringify(body.lesson))
        if(review.state==='drifted')blocked.push(...(review.changedSteps??[]))
        check(review.state==='review'&&'text' in review)
        const ticket=stage(body.trigger,review,before)
        check(ticket.text===text)
        return ticket
      })
    },
    restore(version:string){
      return prepare(()=>{
        const body=history(version)
        const review=local.restore(digest(JSON.stringify(body.lesson)))
        check('text' in review)
        return stage(body.trigger,review,previous?history(previous):undefined)
      })
    },
    repair(version:string){
      return prepare(()=>{
        check(version===previous)
        const body=history(version)
        const review=local.repair(digest(JSON.stringify(body.lesson)))
        check('text' in review)
        return stage(body.trigger,review,body,true)
      })
    },
    simulate(ticket:unknown){
      simulated=false
      const {condition}=canvas(ticket)
      const pass=condition.kind==='manual'||present(condition.target)===true
      canvas(ticket)
      const graph:Graph=JSON.parse(pending!.ticket.text).lesson.graph
      simulated=pass
      return {state:!pass?'condition-false':graph.reviewSubmission?'submit-review':'preview',steps:pass?graph.actions:[]}
    },
    approve(ticket:unknown){
      canvas(ticket)
      const {review,ticket:current}=pending!
      check(!current.repair||simulated)
      if(current.repair){
        const {condition}=canvas(ticket)
        simulated=false
        check(condition.kind==='manual'||present(condition.target)===true)
        canvas(ticket)
      }
      pending=undefined
      try{
        const token=local.approve(review)
        const {text,version}=current
        // Move reapproved history to the end atomically, preserving signed bytes.
        db.prepare(`INSERT INTO workflow_history VALUES(?,?,?)
          ON CONFLICT(version) DO UPDATE SET rowid=excluded.rowid`).run(version,text,sign(null,statement(text),reviewer))
        history(version)
        previous=version
        const proof=Object.freeze({version})
        active={token,proof}
        return proof
      }catch(error){reset();throw error}
    },
    preview(proof:unknown){
      check(active&&active.proof===proof)
      try{
        const {version}=active.proof
        history(version)
        const result=local.run(active.token)
        check(active?.proof===proof)
        return {...result,version}
      }catch(error){reset();throw error}
    }
  })
}
