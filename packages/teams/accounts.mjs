// Owner-only bridge. Reuse the W04 editor's opaque choices, W11 desktop
// identity mapping, team authorization, usage holds and credential leases.
// The owner supplies all session material and the approved local test registry.
import {randomUUID} from 'node:crypto'
import {desktopProviderEditor,desktopProviderTeam} from './providers.ts'

function deny(){throw Error('Provider unavailable')}

export function desktopAccounts({db,workspace,access,store,profiles,label}){
  const roster=structuredClone(profiles)
  const byId=new Map(roster.map(p=>[p.id,p]))
  const mains=roster.filter(p=>p.role==='main')
  if(mains.length!==1||byId.size!==roster.length)deny()
  const root=mains[0]
  let current,closed=false
  function reset(){
    const previous=current
    current=undefined
    previous?.team?.close()
  }
  function focused(entry){
    if(closed||current!==entry||store.providerIdentity(entry.id)!==entry.key)deny()
  }
  async function check(entry){
    const {id,key,revision}=entry
    if(!revision)deny()
    // Use a separate read so the hidden release check cannot mint options
    // or revive the original editor's clear/selection authority.
    const view=desktopProviderEditor(db,workspace,access,store,id,label)({op:'view'})
    entry.revision=undefined
    entry.edit=undefined
    if(view.revision!==revision||!view.items.some(item=>item.selected))deny()
    const path=id===root.id?[id]:[root.id,id]
    // No unrelated account needs to be configured. Preserve the actual
    // owner delegation edge and remove other branches, never create one.
    const scoped=path.map(bot=>{
      const profile=byId.get(bot)
      return {...profile,delegates:profile.delegates.filter(child=>path.includes(child)),
        persona:'Fixture',instructions:'Check connection',language:'en',
        permissions:[],connections:[],tools:[]}
    })
    const request='check-'+randomUUID()
    const local={...access,
      configure(...args){
        focused(entry)
        return access.configure(...args)
      },
      key(...args){
        focused(entry)
        const credential=access.key(...args)
        const value=typeof credential==='string'?credential:credential?.value
        if(args[2]!==key||typeof value!=='string'||!value.startsWith('synthetic-'))deny()
        return credential
      },
      prompt(input){
        focused(entry)
        const result=access.prompt(input)
        if(result.text!=='Synthetic connection check'||result.reservedInput!==10)deny()
        return {text:'Synthetic connection check',reservedInput:10}
      },
      release(q,text){
        focused(entry)
        if(q.request!==request||text!=='Verified')deny()
        access.release(q,text)
        return 'verified'
      }
    }
    const team=desktopProviderTeam(db,workspace,local,store,scoped)
    entry.team=team
    try{
      focused(entry)
      const result=await team.run({path,request,intent:'check',dataClass:'synthetic',
        tokens:30,evidence:[],expires:Date.now()+20000})
      focused(entry)
      if(result.bot!==key||result.artifacts[0]!=='verified')deny()
      return {checked:true}
    }finally{
      team.close()
      entry.team=undefined
    }
  }
  return {reset,close(){closed=true;reset()},async run(botId,command){
    if(current?.id!==botId)reset()
    try{
      if(closed||!byId.has(botId)||!command||Object.getPrototypeOf(command)!==Object.prototype)deny()
      if(current?.team)deny()
      if(command.op==='view'){
        reset()
        current={id:botId,key:store.providerIdentity(botId),
          edit:desktopProviderEditor(db,workspace,access,store,botId,label)}
      }
      const entry=current
      if(!entry?.edit)deny()
      focused(entry)
      if(command.op==='check'){
        if(Reflect.ownKeys(command).length!==1||!Object.hasOwn(command,'op'))deny()
        return await check(entry)
      }
      const result=entry.edit(command)
      focused(entry)
      entry.revision=result.configured?result.revision:undefined
      return result
    }catch{deny()}
  }}
}
