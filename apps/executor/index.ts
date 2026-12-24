// AUTH-1. Synthetic C03 DevicePlanner adaptation. See README.md and
// ../../packages/teams/T3-Code-LICENSE.txt. No native input or generic sender.
import {isDeepStrictEqual} from 'node:util'
import {hash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {preview as fixedReport} from '../../packages/devices/preview.ts'
import {readInvoice} from '../../packages/report/reader.ts'
import {verifyReport} from '../../packages/report/index.ts'
import {authorizedDevices} from '../../packages/devices/authorized.ts'
import {voiceSeats} from '../../packages/voice/index.ts'

type Access=Parameters<typeof authorizedDevices>[0]
const matrix={
  windows:['open-app','observe','file-preview','keyboard','pointer','report'],
  macos:['open-app','observe','file-preview','keyboard','pointer','report'],
  wayland:['observe','file-preview'],
  x11:['keyboard','pointer'],
  browser:['browser-review','observe']
} as const
type Platform=keyof typeof matrix
type Shape={seat:string,platform:Platform,session:string,account:string,app:string,window:string,
  tab:string,origin:string,generation:number,foreground:boolean,visible:boolean,protected:boolean,
  isolated:boolean,online:boolean,consent:boolean,portal:boolean,official:boolean,fileRevision:number}
type Binding={seat:string,platform:Platform,observe:()=>Shape}
const guide=Object.freeze({mode:'guide' as const})
function deny():never{throw Error('Synthetic seat inhibited')}

// Trusted fixture supplies metadata only. Project a closed set of fields:
// never enumerate a window, access a protected value or accept coordinates.
export function openExecutor(access:Access,{seat,platform,observe}:Binding){
  if(!Object.hasOwn(matrix,platform)||!/^[-a-zA-Z0-9_]{1,80}$/.test(seat))deny()
  const {now}=access
  const account=access.identity.account
  function shape(backgroundRead=false){
    const v=observe()
    if(v.seat!==seat||v.platform!==platform||v.account!==account||v.online!==true||
       (!backgroundRead&&(v.foreground!==true||v.visible!==true))||v.protected!==false||v.consent!==true||v.isolated!==true||
       v.app!=='report'||v.window!=='invoice'||v.session!=='fixture'||
       !Number.isSafeInteger(v.generation)||v.generation<1||!Number.isSafeInteger(v.fileRevision)||v.fileRevision<1||
       (platform==='wayland'&&v.portal!==true)||
       (platform==='browser'&&(v.tab!=='one'||v.origin!=='https://report.invalid')))deny()
    return Object.freeze({seat,platform,session:v.session,account:v.account,app:v.app,window:v.window,
      origin:v.origin,tab:v.tab,generation:v.generation,fileRevision:v.fileRevision,official:v.official,portal:v.portal})
  }
  type Target=ReturnType<typeof shape>
  // Sole background operation: verify the already written synthetic bytes.
  // No foreground operation, controller-supplied path or input is available.
  let report:{target:Target,bytes:string,count:number}|undefined
  type Proof=Readonly<{count:number,scope:string,target:Target,reportDigest?:string}>
  let held:{ticket:string,proof?:Proof}|undefined
  let enabled=false,closed=false,generation=0
  let pending:{preview:Readonly<{target:Target,action:string}>,execute:()=>void}|undefined
  let guard:((time:number)=>number)|undefined
  // W19 calls the authority clock at each grant check, including the final
  // check after consuming the single-use challenge. Bind that check to W42.
  const service=authorizedDevices({...access,now:()=>{
    const time=now()
    return guard?guard(time):time
  }})
  const peer=service.register('Synthetic report')
  const {scope,id,fingerprint}=peer
  const local=voiceSeats({now,permit:()=>enabled&&!closed,microphone:()=>seat,
    inhibit:()=>{pending=undefined;generation++},silence:()=>{}}).open(seat)
  function interrupt(reason:'pointer'|'keyboard'|'disconnect'|'stop'){
    if(closed)deny()
    pending=undefined
    held={ticket:''}
    held.ticket=local.hardwareStop()
    return {state:'inhibited',reason}
  }
  function count(){
    const target=service.list().find(item=>item.id===id)
    if(!target||target.fingerprint!==fingerprint)deny()
    return target.bells
  }
  function status(){
    const row=service.probe(id,'status')
    if(row.id!==id||row.fingerprint!==fingerprint)deny()
    return row.bells
  }
  function finishReport(){
    const saved=report
    if(!saved||held||!enabled||closed||guard)deny()
    const verifyTarget=()=>{
      if(!isDeepStrictEqual(shape(true),saved.target)||held||!enabled||closed||report!==saved)deny()
    }
    verifyTarget()
    if(status()!==saved.count)deny()
    const input=readInvoice(fileURLToPath(new URL('../../fixtures/report-01.json',import.meta.url)))
    if(!verifyReport(input,JSON.parse(saved.bytes),{language:'en',date:'2028-02-29'}))deny()
    verifyTarget()
    report=undefined
    return Object.freeze({scope,seat,state:'verified' as const,bytes:saved.bytes,digest:hash('sha256',saved.bytes)})
  }
  function preview(action:string){
    pending=undefined
    if(closed||held||!enabled||guard||report||!(matrix[platform] as readonly string[]).includes(action))return guide
    try{
      const target=shape()
      const input=action==='keyboard'||action==='pointer'
      if(!input&&target.official!==true)return guide
      const check=local.dispatchGuard(),issued=now(),epoch=generation
      const before=status()
      const bytes=action==='report'?JSON.stringify(fixedReport()):undefined
      const send=service.prepare(id,'bell')
      const preview=Object.freeze({mode:'preview' as const,scope,action,target,
        path:input?'isolated-canary':'official-canary',expires:issued+2000})
      function validate(time:number){
        if(!Number.isSafeInteger(time)||time<issued||time>=preview.expires||
          !isDeepStrictEqual(shape(),target))deny()
        // Observation can consume the remaining preview or grant lifetime.
        // W19 must check its lease and grant at this later instant too.
        const current=now()
        if(!Number.isSafeInteger(current)||current<time||current>=preview.expires||
          epoch!==generation||held||!enabled||closed)deny()
        check()
        return current
      }
      validate(now())
      pending={preview,execute(){
        guard=validate
        try{
          validate(now())
          if(count()!==before)deny()
          send()
          if(bytes!==undefined)report={target,bytes,count:before+1}
          if(status()!==before+1)deny()
        }finally{guard=undefined}
      }}
      return preview
    }catch{return guide}
  }
  return Object.freeze({
    scope,preview,observe:count,interrupt,finishReport,
    consent(allow:boolean){
      if(typeof allow!=='boolean'||closed||guard)deny()
      enabled=false
      generation++
      pending=undefined
      report=undefined
      if(held)delete held.proof
      service.consent(id,'bell',allow,'bell')
      service.consent(id,'status',allow,'status')
      enabled=allow
    },
    commit(input:unknown){
      const next=pending
      pending=undefined
      if(!next||input!==next.preview||held||guard)deny()
      try{
        next.execute()
        return Object.freeze({scope,seat,target:next.preview.target,action:next.preview.action,
          count:count(),state:'simulated' as const})
      }catch{
        if(!held&&!closed)interrupt('stop')
        deny()
      }
    },
    readback(){
      const h=held
      if(!h||!enabled||!h.ticket||closed)deny()
      delete h.proof
      const target=shape(),observed=status()
      if(held!==h||!isDeepStrictEqual(shape(),target))deny()
      if(report&&(observed!==report.count||!isDeepStrictEqual(report.target,target)))deny()
      return h.proof=Object.freeze({scope,target,count:observed,
        ...(report?{reportDigest:hash('sha256',report.bytes)}:{})})
    },
    handback(proof:unknown){
      const h=held
      if(!h?.proof||h.proof!==proof||!enabled||closed||guard||
        h.proof.reportDigest!==(report?hash('sha256',report.bytes):undefined)||
        !isDeepStrictEqual(shape(),h.proof.target)||status()!==h.proof.count||held!==h)deny()
      local.handback(h.ticket)
      if(held!==h)deny()
      held=undefined
    },
    close(){closed=true;pending=undefined;report=undefined;enabled=false;service.close()}
  })
}

if(import.meta.main){
  console.error('Guide only. Physical seat qualification unavailable.')
  process.exitCode=1
}
