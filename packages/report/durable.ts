// W06. Dedicated synthetic profile under local operator control. Reuse W05
// command, outbox and independent receipt reader. Never accept IPC paths here.
import {hash} from 'node:crypto'
import {lstatSync,mkdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,relative,resolve} from 'node:path'
import {openOwner,Reader,type Owner} from '../../apps/owner/index.ts'
import {calculateReport,verifyReport,type ReportOptions} from './index.ts'
import {readInvoice} from './reader.ts'

type Action='prepare'|'cancel'|'save'|'recover'|'open'
type Request=ReportOptions & {root:string,id:string,input:string,approvalExpires?:number}
const principal='report-operator',channel='report-cli',source='report-writer'
const sha=(v:string|Buffer)=>hash('sha256',v)

function directory(path:string,create:boolean){
  if(create) mkdirSync(path,{recursive:true,mode:0o700})
  if(!lstatSync(path).isDirectory() || relative(path,realpathSync.native(path))!=='') throw Error('DIRECTORY')
}

// Independent arithmetic uses integer gross and discount sums separately.
// Certificate binds the exact output bytes, including language and date.
function observe(path:string,bytes:Buffer,digest:string,request:ReportOptions) {
  const raw=readInvoice(path)
  if(sha(raw)!==digest) throw Error('CHANGED')
  const report=JSON.parse(raw.toString('utf8')) as ReturnType<typeof calculateReport>
  if(!verifyReport(bytes,report,request)) throw Error('MISMATCH')
  return report
}

// A single worker owns the database for its lifetime. CLI invocations still close after each action.
type Profile={database?:string,owner?:Owner,dispatch?:Owner['dispatch']}
export function createReportSession(root:string,dispatch?:Owner['dispatch']){
  const profile:Profile={dispatch}
  let closed=false
  return {
    resume(){
      if(closed)throw Error('PROFILE')
      if(profile.owner)return true
      directory(root,false)
      const database=join(root,'data','owner.sqlite')
      try{
        for(const child of ['data','witness','reports'])directory(join(root,child),false)
        if(!lstatSync(database).isFile())throw Error('PROFILE')
      }catch(error){
        if((error as NodeJS.ErrnoException).code==='ENOENT'&&!lstatSync(database,{throwIfNoEntry:false}))return false
        throw error
      }
      profile.owner=openOwner({database,witnessDirectory:join(root,'witness'),workspace:'report-workspace',
        ownerKey:'report-local',profile:'profile-synthetic'})
      profile.database=database
      return true
    },
    authority():Owner{
      if(closed||!profile.owner)throw Error('PROFILE')
      return profile.owner
    },
    run(action:Action,request:Request){
      if(closed || request.root!==root)throw Error('PROFILE')
      return perform(action,request,profile)
    },
    close(){closed=true;profile.owner?.close()}
  }
}
export function reportAction(action:Action,request:Request){return perform(action,request)}
function perform(action:Action,request:Request,profile?:Profile) {
  const {id,language,date,signal}=request
  if(!['prepare','cancel','save','recover','open'].includes(action) ||
     typeof id!=='string'||!/^[a-z0-9_-]{1,48}$/.test(id) || !request.root ||
     /^[\\/]{2}/.test(request.root)) throw Error('REQUEST')
  signal?.throwIfAborted()
  const bytes=readInvoice(request.input)
  const preview=calculateReport(bytes,request)
  if(!verifyReport(bytes,preview,request)) throw Error('MISMATCH')
  const encoded=JSON.stringify(preview)+'\n',digest=sha(encoded)
  const root=resolve(request.root),create=action==='save'||action==='prepare'
  directory(root,false)
  for(const child of ['data','witness','reports']) directory(join(root,child),create)
  const database=join(root,'data','owner.sqlite')
  if(!create && !lstatSync(database).isFile()) throw Error('MISSING')
  if(profile?.database && profile.database!==database) throw Error('PROFILE')
  const owner=profile?.owner??openOwner({database,witnessDirectory:join(root,'witness'),workspace:'report-workspace',
    ownerKey:'report-local',profile:'profile-synthetic'})
  if(profile){profile.database=database;profile.owner=owner}
  try {
    if(!owner.continuity().dispatchAllowed) throw Error('HOLD')
    const run='run-'+id,effect='effect-'+id,ref='report-'+id,grantRef='grant-'+id
    const path=join(root,'reports',ref+'.json')
    const content=JSON.stringify([preview.inputDigest,language,date,digest])
    if(create && !owner.lookupCommand(principal,id)){
      const accepted=owner.submit({principal,channel,originalId:id,commandId:id,content,run})
      if(!accepted.ok) throw Error(accepted.error.code)
    }
    const command=owner.lookupCommand(principal,id)
    if(command?.run!==run || command.digest!==sha(JSON.stringify([principal,channel,id,run,content]))) throw Error('CONFLICT')
    const before=owner.effect(effect)
    if(action==='cancel'){
      if(before && before.state!=='reserved') throw Error('TOO_LATE')
      if(!owner.stop(run,'user').ok) throw Error('STOP')
      return {state:'cancelled' as const}
    }
    if(owner.run(run)?.state==='cancelled') throw Error('CANCELLED')
    if(action==='prepare'){
      if(before) throw Error('ALREADY_SAVED')
      return {state:'prepared' as const,report:preview}
    }
    if(action==='save' && (!before || before.state==='reserved')){
      signal?.throwIfAborted()
      if(owner.grant(grantRef) && !owner.grantUsable(grantRef)){
        if(!owner.stop(run,'user').ok) throw Error('STOP')
        throw Error('RESTART')
      }
      const deadline=Math.min(Date.now()+60000,request.approvalExpires??Number.MAX_SAFE_INTEGER)
      if(!Number.isSafeInteger(deadline)||deadline<=Date.now())throw Error('EXPIRED')
      // Explicit local save grants exactly one command in this synthetic profile.
      if(!owner.addGrant({id:grantRef,subject:principal,scopeRef:ref,version:1,device:'local',
        expires:deadline}).ok) throw Error('GRANT')
      const reserved=owner.reserveEffect({run,id:effect,step:'write',rev:1,businessKey:ref,executor:source,
        actionHash:digest,grantRef})
      if(!reserved.ok) throw Error(reserved.error.code)
      if(signal?.aborted){owner.stop(run,'user');signal.throwIfAborted()}
      // Never adopt an existing artifact after a failed exclusive create.
      if(lstatSync(path,{throwIfNoEntry:false})) throw Error('OCCUPIED')
      const send=profile?.dispatch??owner.dispatch.bind(owner)
      const sent=send(effect,({permitUntil})=>{
        if(Date.now()>=Math.min(permitUntil,deadline)) throw Error('EXPIRED')
        writeFileSync(path,encoded,{flag:'wx',mode:0o600,flush:true})
        return {acknowledged:true,receipt:{source,receiptRef:ref,digest,disposition:'received'}}
      })
      if(!sent.sent) throw Error('HOLD')
    }
    const current=owner.effect(effect)
    if(!current || current.attempt!==1 || current.state==='cancelled') throw Error('UNCONFIRMED')
    const reader=new Reader(database)
    try {
      const report=observe(path,bytes,digest,request)
      let receipts=reader.receipts(effect)
      if(!receipts.length && current.state!=='settled' && action==='recover'){
        // Lost acknowledgement. Rebuild from the separately observed artifact.
        if(!owner.recordReceipt({effect,attempt:1,source,receiptRef:ref+'-recovered',digest,
          disposition:'received'}).ok) throw Error('HOLD')
        receipts=reader.receipts(effect)
      }
      const receipt=receipts[0]
      if(receipts.length!==1 || !receipt || receipt.attempt!==1 || receipt.digest!==digest ||
         receipt.source!==source || ![ref,ref+'-recovered'].includes(receipt.receiptRef) ||
         receipt.disposition!=='received') throw Error('UNCONFIRMED')
      if(action!=='open' && current.state!=='settled'){
        owner.reconcile(effect,()=>({result:'present',digest}))
      }
      if(reader.effectState(effect)!=='settled'||!reader.verifyJournal().ok) throw Error('HOLD')
      if(action!=='open' && owner.run(run)?.state!=='completed'){
        if(!owner.finalizeLocalReport(id,content,digest).ok||!reader.verifyJournal().ok) throw Error('HOLD')
      }
      return {state:'verified' as const,report,receipt}
    } finally {reader.close()}
  } finally {if(!profile)owner.close()}
}

if(import.meta.main){
  const [action,root,id,language,date,input,inputDigest,...extra]=process.argv.slice(2)
  const ar=language==='ar'
  try {
    if(!action || !root || !id || !date || !input || (language!=='en' && !ar) || extra.length) throw Error('ARGS')
    const result=reportAction(action as Action,{root,id,language,date,input,inputDigest})
    if(process.env.ZEBOT_REPORT_JSON==='1') console.log(JSON.stringify(result))
    else if(result.state==='cancelled') console.log(ar?'أُلغي الطلب':'Request cancelled')
    else {
      console.log(result.state==='verified'?(ar?'حُفظ التقرير وتحققنا منه':'Saved and verified'):
        (ar?'معاينة فقط':'Preview only'),result.report.date,result.report.display)
      console.log(ar?'الفاتورة | الإجمالي − الخصم = الصافي (هللة)':'Invoice | gross − discount = net (halalas)')
      for(const row of result.report.citations) console.log(row.invoice,row.gross,'−',row.discount,'=',row.net,row.source)
      if(result.state==='verified') console.log(ar?'إيصال':'Receipt',result.receipt.receiptRef,result.receipt.digest)
    }
  } catch(error) {
    if(error instanceof Error && error.message==='RESTART'){
      console.error(ar?'انتهت صلاحية الحفظ. أُلغي الطلب. استخدم معرّفاً جديداً.':'Save permission expired. Request cancelled. Use a new report ID.')
      process.exitCode=1
    } else {
    console.error(ar?'تعذّر تأكيد التقرير. تحقّق من الطلب والملف ثم استخدم recover.':
      'Report unconfirmed. Check the request and file, then use recover.')
    console.error('node packages/report/durable.ts prepare|save|cancel|open|recover <existing-profile-folder> <id> en|ar YYYY-MM-DD <approved-invoice.json> [input-digest]')
    process.exitCode=1
    }
  }
}
