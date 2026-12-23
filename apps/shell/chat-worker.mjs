// W06 private fork channel. Only the main process supplies the profile.
import {SimulatedDevices} from '../../packages/devices/simulator.ts'
import {openTeam} from '../../packages/teams/desktop.mjs'
import {openDesktopMemories} from '../../packages/memory/desktop.mjs'
import {controller} from './controller.mjs'
import {desktopConnection} from '../../packages/mcp/desktop.mjs'
import {randomUUID} from 'node:crypto'
if(!process.send)throw Error('Private channel required')
// A revision belongs to this worker and its current focus, never to the profile on disk.
// The fork parent owns the authenticated frame. No renderer command can
// answer this challenge. It carries no prompt, route or session token.
const challenges=new Map()
function authorize(){
  return new Promise(resolve=>{
    if(!process.connected||challenges.size>=64)return resolve(false)
    const id=randomUUID()
    function settle(ok){
      clearTimeout(timer)
      challenges.delete(id)
      resolve(ok)
    }
    const timer=setTimeout(()=>settle(false),5000)
    challenges.set(id,settle)
    process.send({authorityCheck:id},error=>{if(error)settle(false)})
  })
}
const connection=desktopConnection()
let team,memories,devices,deviceRevision
let revision=randomUUID(),terminal
const chat=controller(process.argv[2],event=>{
  if(event.state){
    revision=randomUUID()
    terminal={...event.state,revision}
    event={...event,state:terminal}
  }
  process.send?.({event})
},undefined,authorize)
async function execute({id,command}){
  try{
    if(command?.op==='connection'){
      process.send?.({id,value:await connection.run(command.command)})
      return
    }
    if(['models','search'].includes(command?.op)){
      process.send?.({id,value:await chat.run(command)})
      return
    }
    if(command?.op==='devices'){
      const request=command.command
      devices??=await SimulatedDevices.withPreview()
      deviceRevision??=randomUUID()
      let receipt
      if(command.revision!==revision||(request?.op!=='list'&&request?.revision!==deviceRevision)){
        process.send?.({id,error:'STALE'})
        return
      }
      if(request?.op!=='list'){
        const {op,name,id:peer,scope,allow}=request
        if(op==='register'&&devices.list().length<12)devices.register(name)
        else if(op==='consent')devices.consent(peer,scope,allow)
        else if(op==='testOnce'){
          // Consume the intent even if signing or delivery fails.
          deviceRevision=randomUUID()
          const {preview}=devices.testOnce(peer,scope)
          const row=devices.list().find(item=>item.id===peer)
          receipt={scope,id:peer,fingerprint:row.fingerprint,bells:row.bells,display:preview?.display,once:true}
        }else if(op==='probe'){
          const row=devices.probe(peer,scope)
          receipt={scope,id:peer,fingerprint:row.fingerprint,bells:row.bells,display:row.preview?.display}
        }else if(op==='revoke')devices.revoke(peer)
        else throw Error('Unsupported device request')
        deviceRevision=randomUUID()
      }
      process.send?.({id,value:{items:devices.list(),revision:deviceRevision,receipt}})
      return
    }
    if(command?.op==='team'||command?.op==='memory'){
      const request=command.command
      if(command.op==='team'){
        team??=openTeam(process.argv[2],undefined,undefined,authorize)
        if(['history','status','stop'].includes(request?.op)){
          process.send?.({id,value:team.run(request)})
          return
        }
      }
      const snapshot=await chat.run({op:'state'})
      if(command.revision!==revision){
        process.send?.({id,error:'STALE'})
        return
      }
      let value
      if(command.op==='team'){
        value=team.run(request,snapshot.bots.filter(bot=>!bot.disconnected))
      }else{
        memories??=openDesktopMemories(process.argv[2])
        value=memories.run(request,snapshot.current.botId)
      }
      process.send?.({id,value})
      return
    }
    const reading=command?.op==='state'
    const before=revision
    if(!reading&&command?.revision!==before){
      process.send?.({id,error:'STALE'})
      return
    }
    if(team&&command.op==='pauseBot'&&command.paused&&team.run({op:'status'}).running)throw Object.assign(Error('Stop team first'),{code:'TEAM_ACTIVE'})
    if(team&&command.op==='disconnect')team.disconnect((await chat.run({op:'state'})).current.bot)
    const state=await chat.run(command)
    // A synchronous stream refusal may have already sent a terminal event.
    // Never attach its revision to the now obsolete start snapshot.
    if(before!==revision){
      process.send?.({id,value:terminal})
      return
    }
    if(!reading&&!['older','export','previewTransfer','versions'].includes(command.op)){
      revision=randomUUID()
      terminal=undefined
    }
    process.send?.({id,value:{...state,revision}})
  }
  catch(e){process.send?.({id,error:e.code||'INVALID_REQUEST'})}
}
// Serialize validation with mutation. Discovery is independent of conversation
// state and must not delay a stop request while a local provider is offline.
let queue=Promise.resolve()
process.on('message',request=>{
  if(request?.authorityReply){
    challenges.get(request.authorityReply)?.(true)
    return
  }
  if(['models','search','connection'].includes(request?.command?.op))void execute(request)
  else queue=queue.then(()=>execute(request))
})
process.on('disconnect',async()=>{
  for(const settle of challenges.values())settle(false)
  devices?.close();team?.close();memories?.close();chat.close(true);await connection.close();process.exit(0)})
