// W19 synthetic onboarding. No network, filesystem or physical device access.
import {generateKeyPairSync,hash,randomUUID,sign} from 'node:crypto'
import {DeviceOwner} from './index.ts'

type Peer=ReturnType<DeviceOwner['inventory']>[number]
type Scope='status'|'bell'
type Simulation={
  binding:Peer
  permissions:Set<Scope>
  bells:number
  prove:(challenge:string)=>Buffer
}
function scope(name:string):Scope{
  if(name!=='status'&&name!=='bell') throw Error('invalid permission')
  return name
}

// The simulated peer keeps its ephemeral signing key. No caller-supplied
// request, transport, private key, device path or operation is accepted.
export class SimulatedDevices {
  #devices=new Map<string,Simulation>()
  #next=1
  #session=randomUUID()
  #owner=new DeviceOwner(':memory:','simulator','local',
    (request,peer)=>{
      const sim=this.#devices.get(peer.device)
      return sim?.binding===peer && request.clientSessionId===this.#session &&
        request.capability==='simulation' && request.arguments==='{}' &&
        sim.permissions.has(scope(request.operation))
    },
    (request,peer)=>{
      if(request.operation==='bell') this.#lookup(peer.device).bells++
    })
  #lookup(id:string){
    const sim=this.#devices.get(id)
    if(!sim) throw Error('inactive device')
    return sim
  }
  #inspect({binding,permissions,bells}:Simulation){
    return Object.freeze({id:binding.device,name:binding.nickname,bells,
      fingerprint:hash('sha256',Buffer.from(binding.key,'base64')).slice(0,16),
      permissions:Object.freeze([...permissions].sort())})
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
    const sim:Simulation={binding,permissions:new Set(),bells:0,prove}
    this.#devices.set(device,sim)
    return this.#inspect(sim)
  }
  list(){return this.#owner.inventory().map(peer=>this.#inspect(this.#lookup(peer.device)))}
  consent(id:string,permission:string,allow:boolean){
    const sim=this.#lookup(id)
    if(typeof allow!=='boolean') throw Error('invalid consent')
    if(allow) sim.permissions.add(scope(permission))
    else sim.permissions.delete(scope(permission))
    return this.#inspect(sim)
  }
  probe(id:string,permission:string){
    const sim=this.#lookup(id)
    const proof=this.#owner.challenge(sim.binding,{requestId:randomUUID(),clientSessionId:this.#session,
      capability:'simulation',operation:scope(permission),arguments:'{}'})
    proof.finish(sim.prove(proof.bytes))
    return this.#inspect(sim)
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
