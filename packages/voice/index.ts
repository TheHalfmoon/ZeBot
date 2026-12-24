// AUTH-1 C05 and C10 adaptations. Retain ../teams/T3-Code-LICENSE.txt.
// Planning only. The host supplies scoped, already validated Addat and Orcel snapshots.
// Never expose this as an action endpoint or accept target manifests from speech.
import {randomUUID} from 'node:crypto'
const phrases = new Map([
  ["ze check all devices", "all"], ["زي افحص كل الأجهزة", "all"],
  ["ze check phones", "phones"], ["زي افحص الجوالات", "phones"],
  ["ze check laptops", "laptops"], ["زي افحص اللابتوبات", "laptops"],
  ["ze stop all", "stop"], ["زي أوقف الكل", "stop"],
]);

type Owner={now:()=>number,permit:(id:string)=>boolean,microphone:(id:string)=>string,
  inhibit:(id:string)=>void,silence:(id:string)=>void}
type Preview={kind:'preview',target:string}
type Capture={controller:AbortController,mic:string,start:number,timer:ReturnType<typeof setTimeout>}
type Slot={generation?:symbol,capture?:Capture,result?:Preview,mic?:string,hold?:{ticket:string,time:number}}
function denied():never{throw Error('Voice unavailable')}
const limit=5*60*1000
function phrase(text:string){
  if(typeof text!=='string'||text.length>512)return
  return phrases.get(text.trim().toLowerCase())
}
export function voiceSeats(owner:Owner){
  const seats=new Map<string,Slot>()
  let highest=0,failed=false
  function now(){
    const n=owner.now()
    if(failed||!Number.isSafeInteger(n)||n<highest){failed=true;denied()}
    return highest=n
  }
  function reset(slot:Slot){
    const capture=slot.capture
    delete slot.capture
    delete slot.result
    delete slot.mic
    if(capture){
      clearTimeout(capture.timer)
      capture.controller.abort()
    }
  }
  function stop(entries:Map<string,Slot>){
    const tickets:Record<string,string>=Object.create(null)
    // Fence every seat before releasing input, including reentrant callbacks.
    for(const [id,slot] of entries){
      tickets[id]=randomUUID()
      slot.generation=Symbol()
      slot.hold={ticket:tickets[id],time:Infinity}
    }
    let missed=false
    for(const [id,slot] of entries){
      reset(slot)
      try{owner.inhibit(id)}catch{missed=true}
    }
    if(missed)denied()
    const time=now()
    for(const [id,slot] of entries)if(slot.hold?.ticket===tickets[id])slot.hold!.time=time
    return tickets
  }
  function open(id:string){
    if(typeof id!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(id))denied()
    const slot:Slot=seats.get(id)??{}
    seats.set(id,slot)
    function allowed(){
      if(slot.hold||failed||owner.permit(id)!==true)denied()
      const mic=owner.microphone(id)
      if(typeof mic!=='string'||!mic)denied()
      return mic
    }
    function hardwareStop(){return stop(new Map([[id,slot]]))[id]!}
    return {
      hardwareStop,
      dispatchGuard(){
        const generation=slot.generation
        function check(){
          if(owner.permit(id)!==true||failed||slot.hold||generation!==slot.generation)denied()
        }
        check()
        return check
      },
      handback(ticket:string){
        const h=slot.hold
        if(!h||h.ticket!==ticket||now()-h.time<3000||owner.permit(id)!==true||slot.hold!==h)denied()
        delete slot.hold
      },
      preview(){
        if(!slot.result)return null
        try{
          if(allowed()!==slot.mic)denied()
          return {...slot.result}
        }catch{reset(slot);return null}
      },
      press(){
        if(slot.capture)denied()
        reset(slot)
        const mic=allowed(),start=now()
        const controller=new AbortController()
        const cancel=()=>{if(slot.capture?.controller===controller)reset(slot)}
        const timer=setTimeout(cancel,limit)
        timer.unref()
        const capture={controller,mic,start,timer}
        slot.capture=capture
        function check(){
          try{
            if(slot.capture!==capture||now()-start>=limit||allowed()!==mic||controller.signal.aborted)denied()
          }catch{cancel();denied()}
        }
        try{owner.silence(id);check()}catch{cancel();denied()}
        return {signal:controller.signal,cancel,
          partial(text:string,echo=false){
            check()
            if(echo===false&&phrase(text)==='stop')return stop(new Map(seats))
          },
          final(text:string,confidence:number,echo=false){
            check()
            const target=phrase(text)
            if(echo===false&&target==='stop')return {kind:'stopped' as const,tickets:stop(new Map(seats))}
            clearTimeout(timer)
            // Retire the microphone even on clarification. Keep the slot busy
            // through abort callbacks. A reentrant Stop supersedes this result.
            controller.abort()
            if(slot.capture!==capture)denied()
            delete slot.capture
            if(allowed()!==mic)denied()
            if(echo!==false||!target||!Number.isFinite(confidence)||confidence<0.8||confidence>1)
              return {kind:'clarify' as const}
            slot.mic=mic
            slot.result={kind:'preview',target}
            return {...slot.result}
          }
        }
      }
    }
  }
  return {open,stopAll:()=>stop(new Map(seats))}
}
