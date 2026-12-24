// W20 PD25. Adapt W19 PD27 for one trusted owner and one exclusive synthetic
// counter. The host routes local interruption here and separately collects
// renewed consent through W19. No speech callback can supply this authority.
import type {authorizedDevices} from '../devices/authorized.ts'
import type {voiceSeats} from './index.ts'

type Devices=ReturnType<typeof authorizedDevices>
type Target=ReturnType<Devices['register']>
type Seat=ReturnType<ReturnType<typeof voiceSeats>['open']>
type Proof=Readonly<{scope:string,fingerprint:string,bells:number}>
type Hold={ticket:string,proof?:Proof}

function denied():never{throw Error('Handoff held')}

export function prepareHandoff(seat:Seat,owner:Pick<Devices,'list'|'prepare'|'probe'|'consent'>,target:Target){
  const check=seat.dispatchGuard()
  const {id,scope,fingerprint}=target
  const before=owner.list().find(item=>item.id===id)
  if(!before||before.fingerprint!==fingerprint||!before.permissions.includes('status'))denied()
  const expected=before.bells+1
  const first=owner.prepare(id,'bell')
  let dispatched=false,closed=false
  let hold:Hold|undefined

  function observe(current:Hold,renewed:boolean){
    // A fresh peer challenge for a different, read-only operation. Neither
    // the local hold ticket nor the original send result proves delivery.
    const row=owner.probe(id,'status')
    if(current!==hold||closed||row.id!==id||row.fingerprint!==fingerprint||
       row.bells!==expected||row.permissions.includes('bell')!==renewed)denied()
  }
  return Object.freeze({
    dispatch(){
      if(dispatched||hold||closed)denied()
      dispatched=true // even an ambiguous outcome is never retried
      check()
      first()
    },
    interrupt(){
      // Fence the local continuation before abort callbacks and remote I/O.
      const current:Hold={ticket:''}
      hold=current
      current.ticket=seat.hardwareStop()
      if(hold!==current)return 'unconfirmed'
      try{
        const row=owner.consent(id,'bell',false)
        if(hold===current&&row.id===id&&row.fingerprint===fingerprint&&
          !row.permissions.includes('bell'))return 'acknowledged'
      }catch{ /* lost reply or unavailable owner: leave dependent work held */ }
      return 'unconfirmed'
    },
    readback(){
      const current=hold
      if(!dispatched||closed||!current?.ticket)denied()
      delete current.proof
      observe(current,false)
      return current.proof=Object.freeze({scope,fingerprint,bells:expected})
    },
    handback(proof:unknown){
      const current=hold
      // Object identity binds the observation to this process, attempt and
      // most recent stop. Reconnect never imports a serialized approval.
      if(closed||!current?.proof||proof!==current.proof)denied()
      observe(current,true)
      const next=owner.prepare(id,'bell')
      if(hold!==current||closed)denied()
      seat.handback(current.ticket)
      if(hold!==current||closed)denied()
      closed=true
      next()
    }
  })
}
