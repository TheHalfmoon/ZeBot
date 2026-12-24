// Trusted synthetic owner only. Build owns the isolated branch. This
// bridge has no checkout path, command runner or publication endpoint.
import {hash} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {routeIntent} from './intent.ts'
import {blocked,journal,validate,type Adapter,type Composer,type Coordinator,type Scope,type Turn} from './turn.ts'
import {verify} from './verify.ts'
export {routeIntent}

type Owner={
  now():number
  composer():Composer
  coordinator():Coordinator
  allowed(scope:Scope,coordinator:Coordinator):boolean
  original(scope:Scope):string
  review(evidence:NonNullable<ReturnType<typeof verify>>):boolean
}
const id=(s:string)=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)
export function buildBridge(db:DatabaseSync,owner:Owner,adapter:Adapter|null){
  const ledger=journal(db)
  let stopped=false
  function check(scope:Scope & {coordinator?:Coordinator}){
    const now=owner.now()
    const {role,profile,context}=owner.coordinator()
    const coordinator={role,profile,context}
    if(stopped||![scope.thread,scope.request,scope.project].every(id)||
       role!=='Coding coordinator'||!id(profile)||context!=='isolated'||
       (scope.coordinator&&scope.coordinator.profile!==profile)||
       typeof scope.base!=='string'||!/^[a-f0-9]{64}$/.test(scope.base)||
       !Number.isSafeInteger(now)||!Number.isSafeInteger(scope.expires)||now>=scope.expires||
       owner.allowed(structuredClone(scope),{...coordinator})!==true)throw Error('Unavailable')
    return coordinator
  }
  function bind(scope:Scope & {coordinator:Coordinator},offerDraft=false){
    check(scope)
    try{
      if(!adapter||adapter.listProjects().filter(p=>p.id===scope.project).length!==1)throw Error('Unknown project')
      const current=adapter.prepare(scope.project)
      if(current.project!==scope.project||current.base!==scope.base)throw Error('Base changed')
    }catch(error){
      if(!offerDraft||!(error instanceof Error&&'code' in error&&
        ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENETUNREACH'].includes(String(error.code))))throw error
      check(scope)
      return false
    }
    check(scope)
    return true
  }
  function sendCancel(child:string,cursor:number){
    const pending={state:'cancelling',child}
    if(!adapter)return pending
    let reply
    try{reply=adapter.cancel(child)}catch{return pending}
    if(reply?.child!==child||reply.cancelled!==true)return pending
    ledger.advance(child,cursor,'cancelled')
    return {state:'cancelled',child}
  }
  function resume(child:string){
    const {turn,cursor,state,result}=ledger.read(child)
    check(turn)
    if(state==='cancelled')return {state,child}
    if(state==='cancelling')return sendCancel(child,cursor)
    if(!adapter)return {state:'pending',child}
    bind(turn)
    if(state==='verified')return result
    const linked=adapter.status(child)
    // C16 reconcileOrphanedRunReceipts: missing dispatch link holds
    // the original dispatch for reconciliation, never reissues it.
    if(!linked)return {state:'pending',child,reason:'ORPHANED_RECEIPT'}
    validate(turn,linked,cursor)
    if(state==='ready'&&(linked.phase!=='ready'||linked.cursor!==cursor))throw Error('Stale worker')
    ledger.advance(child,linked.cursor,linked.phase)
    const progress=adapter.watch(child,cursor)
    if(!progress)return {state:'pending',child}
    validate(turn,progress,linked.cursor)
    if(progress.phase!==linked.phase&&(linked.phase==='ready'||progress.cursor===linked.cursor))throw Error('Stale worker')
    ledger.advance(child,progress.cursor,progress.phase)
    bind(turn)
    if(progress.phase==='running')return {state:'running',child,cursor:progress.cursor}
    const {after,...receipt}=adapter.getPatch(child)
    validate(turn,receipt,progress.cursor)
    if(receipt.phase!=='ready'||receipt.cursor!==progress.cursor||typeof after!=='string')throw Error('Stale patch')
    ledger.advance(child,receipt.cursor,'ready',hash('sha256',after))
    const evidence=verify(turn,owner.original(structuredClone(turn)),after)
    bind(turn)
    if(!evidence||owner.review(structuredClone(evidence))!==true)return {child,state:'incomplete'}
    bind(turn)
    const verified={state:'verified',child,thread:turn.thread,evidence}
    ledger.advance(child,receipt.cursor,'verified',verified)
    return verified
  }
  return {
    resume,
    stop(){stopped=true},
    cancel(child:string){
      const {turn,cursor,state}=ledger.read(child)
      check(turn)
      if(state==='cancelled')return {state,child}
      if(state!=='cancelling')ledger.advance(child,cursor,'cancelling')
      return sendCancel(child,cursor)
    },
    start(text:string,input:Scope){
      const intent=routeIntent(text)
      if(intent!=='edit')return {state:intent}
      if(blocked(owner.composer()))return {state:'hold'}
      const {thread,request,project,base,expires}=input
      if(!project)return {state:'pick'}
      const scope={thread,request,project,base,expires}
      const coordinator=check(scope)
      const draft={state:'draft',task:'fix checkout',scope}
      if(!adapter)return draft
      for(const method of ['listProjects','prepare','submitTurn','watch','cancel','status','getPatch'] as const)
        if(typeof adapter[method]!=='function')return draft
      if(!bind({...scope,coordinator},true))return draft
      const child=hash('sha256',JSON.stringify([thread,request,project]))
      const turn:Turn={...scope,coordinator,child,branch:'ze/'+child,file:'checkout.json',task:'fix checkout',test:'discount-v1'}
      if(ledger.begin(turn)){
        check(turn)
        try{adapter.submitTurn(structuredClone(turn))}catch{ /* Lookup only, even if the acknowledgment was lost. */ }
      }
      return {state:ledger.read(child).state,child}
    }
  }
}
