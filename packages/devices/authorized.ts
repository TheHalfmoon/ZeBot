// Owner-only synthetic adapter. Reuse W04 session/key checks from
// packages/mcp/session.mjs connectAuthorized, W05 privateViewAllowed and
// W46 LeaseWindow. The CLI and packaged demo do not issue owner identities.
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {isId,type ConnectionRegistry,type IdentityRequest,type SessionTable,type VerifiedConnection} from '../policy/session.ts'
import type {Keyring} from '../policy/keyring.ts'
import type {CapabilityCeiling,GrantBook} from '../policy/grants.ts'
import type {openOwner} from '../../apps/owner/index.ts'
import type {LeaseWindow} from '../fencing/index.ts'
import {SimulatedDevices} from './simulator.ts'

// Issued by the trusted coordinator for one authenticated desktop session.
// Do not accept caller-supplied services, clocks, memberships or leases.
type Access={
  workspace:string,principal:string,generation:string,identity:IdentityRequest,
  connections:ConnectionRegistry,connection:VerifiedConnection,sessions:SessionTable,
  ring:Keyring,grants:GrantBook,ceiling:CapabilityCeiling,
  owner:Pick<ReturnType<typeof openOwner>,'privateViewAllowed'>,
  currentEpoch:(workspace:string)=>string|undefined,lease:LeaseWindow,now:()=>number
}

function denied():never{throw Error('Device access denied')}

export function authorizedDevices(access:Access){
  const {workspace,principal,generation,connections,connection,sessions,ring,grants,ceiling,
    owner,currentEpoch,lease,now}=access
  const identity=structuredClone(access.identity)
  if(![workspace,principal,generation].every(isId))denied()
  let closed=false
  function resolve(){
    if(closed||owner.privateViewAllowed(workspace,principal)!==true)denied()
    const epoch=currentEpoch(workspace)
    const resolved=sessions.resolve(identity,connections.lookup(connection),()=>epoch,ref=>ring.isUnlocked(ref))
    if(!resolved.ok)denied()
    const {session}=resolved
    if(session.workspace!==workspace||session.principal!==principal||session.generation!==generation||
      session.channel!=='desktop'||!ring.lookup(session.applicationKeyRef,principal).ok)denied()
    const time=now()
    if(!lease.allowed(time))denied()
    return {session,time}
  }
  const initial=structuredClone(resolve().session)
  function member(){
    const current=resolve()
    if(!isDeepStrictEqual(initial,current.session))denied()
    return current
  }
  // Device numbers repeat after restart. A fresh grant scope per installation
  // prevents a grant from following a reused number, nickname or session.
  const devices=new Map<string,{scope:string,permissions:Map<string,string>}>()
  function lookup(id:string){return devices.get(id)??denied()}
  function check(id:string,operation:string,grantId:string|undefined){
    const {session,time}=member()
    const result=grants.check({grantId,capability:'simulation',operation,
      scope:lookup(id).scope,subject:session.subject},session,time,session.epoch,ceiling)
    if(!result.ok||result.grant.version!=='1'||result.grant.state!=='active')denied()
    return true
  }
  // DeviceOwner calls this at challenge creation, before reservation and
  // again after consuming the request, immediately before synchronous send.
  const simulation=new SimulatedDevices((id,operation)=>check(id,operation,lookup(id).permissions.get(operation)))
  function prepare(id:string,operation:string){
    member()
    return simulation.prepare(id,operation)
  }
  return Object.freeze({
    register(name:string){
      member()
      const item=simulation.register(name)
      const scope=randomUUID()
      devices.set(item.id,{scope,permissions:new Map()})
      return Object.freeze({...item,scope})
    },
    list(){member();return simulation.list()},
    consent(id:string,operation:string,allow:boolean,grantId?:string){
      member()
      const {permissions}=lookup(id)
      if(allow){
        if(!isId(grantId))denied()
        check(id,operation,grantId)
      }
      const item=simulation.consent(id,operation,allow)
      if(allow)permissions.set(operation,grantId!)
      else permissions.delete(operation)
      return item
    },
    prepare,
    probe(id:string,operation:string){return prepare(id,operation)()},
    revoke(id:string){member();simulation.revoke(id);devices.delete(id)},
    close(){
      closed=true
      // Lease ownership belongs to the coordinator. Sibling adapters may still use it.
      devices.clear()
      simulation.close()
    }
  })
}
