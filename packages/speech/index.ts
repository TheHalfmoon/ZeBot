// AUTH-1. Compose W20 C05/C10 with the C43 digest check. See README.md.
// Wispral copyright 2026 Halfmoon / the Wispral authors. Apache-2.0.
// Synthetic local frame sequence numbers only. No audio or execution port.
import {createHash} from 'node:crypto'
import {voiceSeats} from '../voice/index.ts'
import type {SimulatedDevices} from '../devices/simulator.ts'
import {previewTarget} from './preview.ts'

function deny():never{throw Error('Speech unavailable')}

// Adapt Wispral sha256_file_hex to bounded, already-local asset bytes.
function verify(bytes:Uint8Array,pin:string){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>1048576||
    typeof pin!=='string'||!/^[a-f0-9]{64}$/.test(pin))deny()
  const hash=createHash('sha256')
  for(let start=0;start<bytes.length;start+=65536)hash.update(bytes.subarray(start,start+65536))
  if(hash.digest('hex')!==pin)deny()
}
type Grant={generation:number,microphone:string,permission:boolean,muted:boolean,
  wakeOptIn:boolean,wakeApproved:boolean,echo:boolean}
type Host={
  device:()=>Grant,asset:()=>Uint8Array,pin:string,
  frame:(sequence:number)=>void
}
type Seat=ReturnType<ReturnType<typeof voiceSeats>['open']>
type Turn=ReturnType<Seat['press']>
type Mode='press'|'wake'
const canonical={all:'ze check all devices',phones:'ze check phones',laptops:'ze check laptops'}

// Explicit correction grammar for a trusted final transcript. A corrected
// destination is display-only. Only the trailing Stop can inhibit input.
const devices=new Map([
  ['the laptop','laptops'],['اللابتوب','laptops'],
  ['the desktop','desktop'],['جهاز المكتب','desktop'],
  ['the phone','phones'],['الجوال','phones']
])
function interruptedTarget(text:string){
  const match=/^(?:افتحه على|open it on) (.+?) (?:أقصد|i mean) (.+?) (?:ثم توقف|then stop)$/u.exec(text.trim().toLowerCase())
  if(!match||!devices.has(match[1]!))return null
  return devices.get(match[2]!)??null
}

// One trusted host per W20 seat. Capture is explicit. Wake requires a
// separate current OS approval and user opt-in even in the fixture.
export function localSpeech(seat:Seat,{device,asset,pin,frame}:Host){
  let closed=false,active:Turn|undefined
  let caption='',final=false,revision=0,confident=false
  let live:(()=>void)|undefined
  function mute(){
    revision++
    confident=false
    const turn=active
    active=undefined
    live=undefined
    caption=''
    final=false
    turn?.cancel()
  }
  function start(mode:Mode){
    if(closed||active||(mode!=='press'&&mode!=='wake'))deny()
    mute()
    const {microphone,generation}=device()
    const guard=seat.dispatchGuard()
    function allowed(){
      const g=device()
      if(closed||!Number.isSafeInteger(generation)||generation<1||g.generation!==generation||
        typeof microphone!=='string'||!microphone||g.microphone!==microphone||
        g.permission!==true||g.muted!==false||g.echo!==false||
        (mode==='wake'&&(g.wakeApproved!==true||g.wakeOptIn!==true)))deny()
      guard()
    }
    allowed()
    verify(asset(),pin)
    allowed()
    const turn=seat.press()
    let sequence=0
    active=turn
    live=allowed
    turn.signal.addEventListener('abort',()=>{
      // W20 keeps the slot reserved while publishing a terminal event.
      // Detach without cancelling that already-aborted turn a second time.
      if(active===turn){active=undefined;live=undefined;caption=''}
    },{once:true})
    function check(){
      if(active!==turn)deny()
      try{
        allowed()
        turn.partial('') // W20 rechecks the microphone, permission and clock
        if(active!==turn||turn.signal.aborted)deny()
      }catch{if(active===turn)mute();deny()}
    }
    check()
    function transcript(text:string){
      check()
      if(typeof text!=='string'||!text.trim()||text.length>512||
        /[\u0000-\u001f\u007f-\u009f\p{Cf}\u2028\u2029]/u.test(text)){mute();deny()}
    }
    return {
      signal:turn.signal,
      sample(){
        check()
        try{frame(++sequence)}catch{if(active===turn)mute();deny()}
      },
      partial(text:string){
        transcript(text)
        const stopped=turn.partial(text)
        if(stopped)return stopped
        check()
        caption=text
      },
      finish(text:string,confidence:number){
        transcript(text)
        const target=previewTarget(text)
        // Only the trusted capture path can inhibit. Text previews cannot.
        const interrupted=interruptedTarget(text)
        const previous=revision
        const result=turn.final(interrupted?'ze stop all':target?canonical[target]:text,confidence)
        if(result.kind==='stopped')return {...result,preview:interrupted}
        allowed()
        if(active||live||revision!==previous)deny()
        live=allowed
        caption=text
        final=true
        confident=Number.isFinite(confidence)&&confidence>=.8&&confidence<=1
        return result
      }
    }
  }
  return {
    start,mute,
    // A readback can only re-display the current caption. It never grants
    // consent. The owner must independently authorize every operation.
    readback(){
      const snapshot=revision
      function verify(){
        if(!live||!final||!confident||revision!==snapshot)deny()
        try{live()}catch{mute();deny()}
        if(revision!==snapshot)deny()
        return {text:caption,target:previewTarget(caption)}
      }
      verify()
      return verify
    },
    state(){
      try{live?.()}catch{mute()}
      return {capturing:!!active,caption,final,dir:'auto' as const,
        announcement:final?'polite':'off',target:final?seat.preview()?.target??null:null}
    },
    unload(){closed=true;mute()}
  }
}

type Visible={
  id:string,fingerprint:string,category:'phones'|'laptops',generation:number
}

// PD19. The owner supplies an explicitly selected W19 peer and a live
// focus observer. Only status is supported. No UI content is requested.
export function reviewStatus(speech:ReturnType<typeof localSpeech>,devices:Pick<SimulatedDevices,'prepare'>,
  approved:Pick<Visible,'id'|'fingerprint'|'category'>,visible:()=>Visible|null){
  const {id,fingerprint,category}=approved
  const read=speech.readback()
  const initial=visible()
  if(!initial||!Number.isSafeInteger(initial.generation)||initial.generation<1||
    !['phones','laptops'].includes(category))deny()
  const generation=initial.generation
  function check(current:Visible|null){
    if(!current||current.generation!==generation||current.id!==id||
      current.fingerprint!==fingerprint||current.category!==category||read().target!==category)deny()
  }
  check(initial)
  const status=devices.prepare(id,'status')
  let spent=false
  return ()=>{
    if(spent)deny()
    spent=true
    check(visible())
    const receipt=status()
    check(visible())
    if(receipt.id!==id||receipt.fingerprint!==fingerprint)deny()
    return {id,fingerprint,category,operation:'status' as const}
  }
}

// The host supplies reviewed local voice IDs only. No speech model is loaded.
export function voicePreferences(available:readonly string[]){
  const choices=new Set(available)
  const selected=new Map<string,string>()
  return {
    choose(bot:string,voice:string){
      if(typeof bot!=='string'||!/^[\w-]{1,64}$/.test(bot)||!choices.has(voice))deny()
      selected.set(bot,voice)
    },
    read(bot:string){return selected.get(bot)??null},
    // Isolate the display copy from the owner's routing and memory settings.
    project<T extends {id:string}>(bot:T){
      return {...structuredClone(bot),voice:selected.get(bot.id)??null}
    }
  }
}
