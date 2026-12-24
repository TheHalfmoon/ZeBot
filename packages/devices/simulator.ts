// W19 synthetic onboarding. Optional read-only local W06 preview.
import {generateKeyPairSync,hash,randomUUID,sign} from 'node:crypto'
import {DeviceOwner} from './index.ts'

type Peer=ReturnType<DeviceOwner['inventory']>[number]
type Scope='status'|'bell'|'preview'
type Simulation={
  binding:Peer
  permissions:Map<Scope,string>
  bells:number
  prove:(challenge:string)=>Buffer
}
function scope(name:string):Scope{
  if(name!=='status'&&name!=='bell'&&name!=='preview') throw Error('invalid permission')
  return name
}

// The simulated peer keeps its ephemeral signing key. No caller-supplied
// request, transport, private key, device path or operation is accepted.
export class SimulatedDevices {
  #devices=new Map<string,Simulation>()
  #permit?:(device:string,operation:Scope)=>boolean
  constructor(permit?:(device:string,operation:Scope)=>boolean){
    this.#permit=permit
  }
  #preview?:typeof import('./preview.ts').preview
  static async withPreview(){
    const {preview}=await import('./preview.ts')
    const sim=new SimulatedDevices()
    sim.#preview=preview
    return sim
  }
  #next=1
  #session=randomUUID()
  #staged=new Set<string>()
  #owner=new DeviceOwner(':memory:','simulator','local',
    (request,peer)=>{
      const sim=this.#devices.get(peer.device)
      return sim?.binding===peer && request.clientSessionId===this.#session &&
        request.capability==='simulation' &&
        sim.permissions.get(scope(request.operation))===request.arguments &&
        (this.#permit===undefined||this.#permit(peer.device,scope(request.operation))===true)
    },
    (request,peer)=>{
      if(request.operation==='preview' && this.#preview) return this.#preview()
      if(request.operation==='bell'&&!this.#staged.has(request.requestId)) this.#lookup(peer.device).bells++
    })
  #lookup(id:string){
    const sim=this.#devices.get(id)
    if(!sim) throw Error('inactive device')
    return sim
  }
  #inspect({binding,permissions,bells}:Simulation){
    return Object.freeze({id:binding.device,name:binding.nickname,bells,
      fingerprint:hash('sha256',Buffer.from(binding.key,'base64')).slice(0,16),
      permissions:Object.freeze([...permissions.keys()].sort())})
  }
  register(name:string){
    if(typeof name!=='string'||!/^\p{L}[\p{L}\p{N}\p{M} _-]{0,39}$/u.test(name)||name!==name.trim())
      throw Error('invalid name')
    const {publicKey,privateKey}=generateKeyPairSync('ed25519')
    const device=String(this.#next++)
    const proof=this.#owner.pair({device,nickname:name,instance:randomUUID(),
      key:publicKey.export({format:'der',type:'spki'}).toString('base64')})
    const prove=(challenge:string)=>sign(null,Buffer.from(challenge),privateKey)
    const binding=proof.finish(prove(proof.bytes))
    const sim:Simulation={binding,permissions:new Map(),bells:0,prove}
    this.#devices.set(device,sim)
    return this.#inspect(sim)
  }
  list(){return this.#owner.inventory().map(peer=>this.#inspect(this.#lookup(peer.device)))}
  consent(id:string,permission:string,allow:boolean){
    const sim=this.#lookup(id)
    if(typeof allow!=='boolean') throw Error('invalid consent')
    if(permission==='preview'&&!this.#preview) throw Error('preview disabled')
    if(allow) sim.permissions.set(scope(permission),JSON.stringify({grant:randomUUID()}))
    else sim.permissions.delete(scope(permission))
    return this.#inspect(sim)
  }
  prepare(id:string,permission:string){
    return this.#prepare(id,permission,randomUUID())
  }
  #prepare(id:string,permission:string,requestId:string){
    const sim=this.#lookup(id)
    const proof=this.#owner.challenge(sim.binding,{requestId,clientSessionId:this.#session,
      capability:'simulation',operation:scope(permission),arguments:sim.permissions.get(scope(permission))??'{}'})
    const signature=sim.prove(proof.bytes)
    return ()=>{
      const preview=proof.finish(signature)
      return {...this.#inspect(sim),preview}
    }
  }
  // W19 selection and single-use proofs. Only local simulated counters can
  // defer their visible mutation until every signed request has passed.
  reviewCounters(ids:readonly string[]){
    if(!Array.isArray(ids)||ids.length<2||ids.length>12||new Set(ids).size!==ids.length)
      throw Error('invalid device selection')
    const selected=this.#owner.select(Array.from(ids,id=>this.#lookup(id).binding))
    const start=process.hrtime.bigint(),wall=Date.now()
    const targets=selected.map(peer=>{
      const sim=this.#lookup(peer.device)
      const grant=sim.permissions.get('bell')
      if(!grant)throw Error('dispatch denied')
      const requestId=randomUUID()
      const {id,name,fingerprint,bells}=this.#inspect(sim)
      return {sim,grant,requestId,view:Object.freeze({id,name,fingerprint,bells}),
        finish:this.#prepare(id,'bell',requestId)}
    })
    const current=()=>{
      // Apply W19's proof lifetime to the whole review, including time
      // spent verifying the later signatures before the local commit.
      const elapsed=Date.now()-wall
      if(elapsed<0||elapsed>=30000||process.hrtime.bigint()-start>=30000000000n)
        throw Error('expired selection')
      if(this.#owner.preflight(selected).includes(false)||targets.some(({sim,grant,view})=>
        sim.permissions.get('bell')!==grant||sim.bells!==view.bells))throw Error('stale selection')
    }
    let spent=false
    const finish=()=>{
      if(spent)throw Error('review spent')
      spent=true
      current()
      for(const target of targets){
        this.#staged.add(target.requestId)
        try{target.finish()}finally{this.#staged.delete(target.requestId)}
      }
      current()
      for(const {sim} of targets)sim.bells++
      return targets.map(({view,sim})=>({...view,bells:sim.bells}))
    }
    return {targets:Object.freeze(targets.map(t=>t.view)),finish}
  }
  probe(id:string,permission:string){
    return this.prepare(id,permission)()
  }
  testOnce(id:string,permission:string){
    const sim=this.#lookup(id)
    const operation=scope(permission)
    if(sim.permissions.has(operation))throw Error('permission already active')
    this.consent(id,operation,true)
    try{
      const {preview}=this.probe(id,operation)
      // Never include the temporary permission in the receipt.
      return {preview}
    }finally{
      sim.permissions.delete(operation)
    }
  }
  revoke(id:string){
    this.#owner.revoke(this.#lookup(id).binding)
    this.#devices.delete(id)
  }
  close(){
    this.#owner.close()
    this.#devices.clear()
  }
}
