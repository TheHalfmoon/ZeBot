// Trusted synthetic owner only. Build owns the isolated branch. This
// bridge has no checkout path, command runner or publication endpoint.
import {hash} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {routeIntent} from './intent.ts'
import {blocked,journal,validate,type Adapter,type Composer,type Scope,type Turn} from './turn.ts'
import {verify} from './verify.ts'
export {routeIntent}

type Owner={
  now():number
  composer():Composer
  allowed(scope:Scope):boolean
  original(scope:Scope):string
  review(evidence:NonNullable<ReturnType<typeof verify>>):boolean
}
const id=(s:string)=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s)
export function buildBridge(db:DatabaseSync,owner:Owner,adapter:Adapter|null){
  const ledger=journal(db)
  let stopped=false
  function check(scope:Scope){
    const now=owner.now()
    if(stopped||![scope.thread,scope.request,scope.project].every(id)||
       typeof scope.base!=='string'||!/^[a-f0-9]{64}$/.test(scope.base)||
       !Number.isSafeInteger(now)||!Number.isSafeInteger(scope.expires)||now>=scope.expires||
       owner.allowed(structuredClone(scope))!==true)throw Error('Unavailable')
  }
  function bind(scope:Scope){
    check(scope)
    if(!adapter||adapter.listProjects().filter(p=>p.id===scope.project).length!==1)throw Error('Unknown project')
    const current=adapter.prepare(scope.project)
    if(current.project!==scope.project||current.base!==scope.base)throw Error('Base changed')
    check(scope)
  }
  function resume(child:string){
    const {turn,cursor,state,result}=ledger.read(child)
    check(turn)
    if(state==='cancelled')return {state,child}
    if(!adapter)return {state:'pending',child}
    bind(turn)
    if(state==='verified')return result
    const linked=adapter.status(child)
    // C16 reconcileOrphanedRunReceipts: missing dispatch link holds
    // the original dispatch for reconciliation, never reissues it.
    if(!linked)return {state:'pending',child,reason:'ORPHANED_RECEIPT'}
    validate(turn,linked,cursor)
    const progress=adapter.watch(child,cursor)
    if(!progress)return {state:'pending',child}
    validate(turn,progress,linked.cursor)
    if(progress.phase!==linked.phase&&(linked.phase==='ready'||progress.cursor===linked.cursor))throw Error('Stale worker')
    bind(turn)
    ledger.advance(child,progress.cursor,'running')
    if(progress.phase==='running')return {state:'running',child,cursor:progress.cursor}
    const {after,...receipt}=adapter.getPatch(child)
    validate(turn,receipt,progress.cursor)
    if(receipt.phase!=='ready'||receipt.cursor!==progress.cursor)throw Error('Stale patch')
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
      const {turn,cursor}=ledger.read(child)
      check(turn)
      ledger.advance(child,cursor,'cancelled')
      adapter?.cancel(child)
    },
    start(text:string,input:Scope){
      const intent=routeIntent(text)
      if(intent!=='edit')return {state:intent}
      if(blocked(owner.composer()))return {state:'hold'}
      const {thread,request,project,base,expires}=input
      if(!project)return {state:'pick'}
      const scope={thread,request,project,base,expires}
      check(scope)
      const draft={state:'draft',task:'fix checkout',scope}
      if(!adapter)return draft
      for(const method of ['listProjects','prepare','submitTurn','watch','cancel','status','getPatch'] as const)
        if(typeof adapter[method]!=='function')return draft
      bind(scope)
      const child=hash('sha256',JSON.stringify([thread,request,project]))
      const turn:Turn={...scope,child,branch:'ze/'+child,file:'checkout.json',task:'fix checkout',test:'discount-v1'}
      if(ledger.begin(turn)){
        check(turn)
        try{adapter.submitTurn(structuredClone(turn))}catch{ /* Lookup only, even if the acknowledgment was lost. */ }
      }
      return {state:ledger.read(child).state,child}
    }
  }
}
