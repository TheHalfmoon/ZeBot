// W06 private fork channel. Only the main process supplies the profile.
import {SimulatedDevices} from '../../packages/devices/simulator.ts'
import {openTeam} from '../../packages/teams/desktop.mjs'
import {openDesktopMemories} from '../../packages/memory/desktop.mjs'
import {openChat} from './chat.mjs'
import {controller} from './controller.mjs'
import {openV4Runtime} from './v4-runtime.mjs'
import {desktopConnection} from '../../packages/mcp/desktop.mjs'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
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
// Like W19 device revisions, bind consent to owner state. A new chat,
// bot route or disconnection cannot inherit the previous SDK session.
let connection,connectionScope,consentVersion=0
function bindConnection(current){
  if(!current)return
  const scope=JSON.stringify([current.id,current.botId,current.provider,current.model,
    !!current.disabled,!!current.disconnected])
  if(scope===connectionScope)return
  const previous=connection
  accounts?.reset()
  connectionScope=scope
  connection=desktopConnection()
  void previous?.close().catch(()=>{})
}
// Only the Electron parent can select the isolated contract receivers.
const store=openChat(process.argv[2])
let accounts,fixture
const ready=process.argv[3]==='--account-smoke'?(async()=>{
  const {provision}=await import('../../packages/teams/account-smoke.mjs')
  const {desktopAccounts}=await import('../../packages/teams/accounts.mjs')
  fixture=await provision(process.argv[2],store,{faults:true})
  accounts=desktopAccounts(fixture)
})().then(()=>true,()=>false):true
let team,memories,devices,deviceRevision,pendingCounter
let revision=randomUUID(),terminal
const v4=openV4Runtime({
  root:process.argv[2],
  chatStore:store,
  emit:event=>process.send?.({event}),
  authorize
})
function scopedMemoriesForBot(botId){
  if(!v4.memoryInReplies())return []
  const st=v4.snapshot()
  const cfg=(st.agentConfigs||[]).find(a=>a.botId===botId)
  if(cfg&&cfg.memoryEnabled===false)return []
  const combined=[]
  try{
    if(!memories&&existsSync(join(process.argv[2],'memory.active'))){
      memories=openDesktopMemories(process.argv[2])
    }
    if(memories){
      const desktopRows=memories.run({op:'list'},botId)?.items??[]
      for(const r of desktopRows)combined.push({scope:r.scope,text:r.text})
    }
  }catch{ /* ignore if DPAPI memory not initialized */ }
  try{
    for(const f of st.privacyFacts||[]){
      if(f.scope==='agent_private_notes'){
        if(f.audience===botId)combined.push({scope:f.scope,text:f.content})
      }else if(f.audience==='shared'||f.audience===botId){
        combined.push({scope:f.scope,text:f.content})
      }
    }
  }catch{ /* ignore */ }
  return combined
}
const chat=controller(process.argv[2],event=>{
  if(event.state){
    bindConnection(event.state.current)
    revision=randomUUID()
    terminal={...event.state,revision}
    event={...event,state:terminal}
  }
  process.send?.({event})
},undefined,authorize,store,scopedMemoriesForBot)
async function execute({id,command,memoryFile}){
  try{
    if(!await ready)throw Error('Profile unavailable')
    if(command?.op==='stopAll'){
      if(!await authorize())return process.send?.({id,error:'DENIED'})
      pendingCounter=undefined
      const receipt=await v4.stopAll({
        reason:typeof command.reason==='string'?command.reason:'user_stop_all',
        browserReceipt:command.browserReceipt||null,
        abortChat:async()=>{
          const wasRunning=Boolean(store.run().running)
          const stopped=await chat.run({op:'stop'})
          if(wasRunning){
            revision=randomUUID()
            terminal={...stopped,revision}
            process.send?.({event:{state:terminal}})
          }
          return {aborted:wasRunning}
        },
        abortTeam:()=>team?team.run({op:'stop'}):null,
        cancelMcp:()=>connection?connection.run({op:'cancel'}).catch(()=>null):null
      })
      process.send?.({id,value:receipt})
      return
    }
    if(command?.op==='v4'){
      if(!await authorize())return process.send?.({id,error:'DENIED'})
      const value=await v4.runAsync(command)
      // If agent activation added/updated a bot in conversations.sqlite, refresh renderer chat state
      if(command.action==='agent.activate'){
        const fresh=await chat.run({op:'state'})
        revision=randomUUID()
        terminal={...fresh,revision}
        process.send?.({event:{state:terminal}})
      }
      process.send?.({id,value})
      return
    }
    if(command?.op==='account'){
      const denied=()=>process.send?.({id,error:'DENIED'})
      if(!accounts||command.revision!==revision||!await authorize()||command.revision!==revision)return denied()
      const {current,running}=store.run()
      if(running||current.disabled||current.disconnected||command.id!==current.id)return denied()
      const value=await accounts.run(current.botId,command.command)
      if(!await authorize()||command.revision!==revision)return denied()
      process.send?.({id,value,observation:fixture.audit()})
      return
    }
    if(command?.op==='connection'){
      const active=connection
      const stale=()=>process.send?.({id,error:'STALE'})
      if(!active||command.revision!==revision)return stale()
      const op=command.command?.op
      // Invalidate any outstanding permission or release challenge even if
      // the SDK has finished and its current job has already been cleared.
      if(['connect','cancel','revoke'].includes(op))consentVersion++
      const expected=consentVersion
      const valid=()=>active===connection&&command.revision===revision&&expected===consentVersion
      if(!await authorize()||active!==connection||command.revision!==revision)return stale()
      if(!valid()&&op!=='revoke')return stale()
      const value=await active.run(command.command)
      if(!valid()||!await authorize()||!valid())return stale()
      process.send?.({id,value})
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
      // Keep the signed challenge private to this worker and focus. Only
      // the original device revision can confirm. A change cancels review.
      if(pendingCounter&&pendingCounter.focus!==revision){
        pendingCounter=undefined
        deviceRevision=randomUUID()
        if(request.op!=='list')return process.send?.({id,error:'STALE'})
      }
      if(request?.op!=='list'){
        const {op,name,id:peer,scope,allow}=request
        if(op==='reviewCounters'&&!pendingCounter&&scope==='bell'&&peer===undefined){
          const {finish,targets}=devices.reviewCounters(request.ids)
          pendingCounter={focus:revision,finish,view:{scope,targets}}
        }else if(op==='reviewCounter'&&!pendingCounter&&scope==='bell'){
          // Reuse the simulator's installation-bound signed proof and grant.
          const finish=devices.prepare(peer,scope)
          const {fingerprint,bells}=devices.list().find(item=>item.id===peer)
          pendingCounter={focus:revision,finish,view:{id:peer,scope,fingerprint,bells}}
        }else if(op==='confirmCounter'||op==='cancelCounter'){
          const pending=pendingCounter
          if(!pending||peer!==pending.view.id||scope!==pending.view.scope||
            (pending.view.targets?JSON.stringify(request.ids)!==JSON.stringify(pending.view.targets.map(t=>t.id)):
             request.ids!==undefined))throw Error('Invalid review')
          pendingCounter=undefined
          deviceRevision=randomUUID()
          if(op==='confirmCounter'){
            if(!await authorize()||command.revision!==revision)return process.send?.({id,error:'DENIED'})
            const row=pending.finish()
            receipt=pending.view.targets?{scope,targets:row}:{scope,id:peer,fingerprint:row.fingerprint,bells:row.bells}
          }
        }else if(op==='register'&&!pendingCounter&&devices.list().length<12)devices.register(name)
        else if(op==='consent'){
          devices.consent(peer,scope,allow)
          pendingCounter=undefined
        }
        else if(op==='revoke'){
          devices.revoke(peer)
          pendingCounter=undefined
        }
        else if(pendingCounter)throw Error('Review pending')
        else if(op==='testOnce'){
          // Consume the intent even if signing or delivery fails.
          deviceRevision=randomUUID()
          const {preview}=devices.testOnce(peer,scope)
          const row=devices.list().find(item=>item.id===peer)
          receipt={scope,id:peer,fingerprint:row.fingerprint,bells:row.bells,display:preview?.display,once:true}
        }else if(op==='probe'&&scope!=='bell'){
          const row=devices.probe(peer,scope)
          receipt={scope,id:peer,fingerprint:row.fingerprint,bells:row.bells,display:row.preview?.display}
        }else throw Error('Unsupported device request')
        deviceRevision=randomUUID()
      }
      process.send?.({id,value:{items:devices.list(),revision:deviceRevision,receipt,pending:pendingCounter?.view}})
      return
    }
    if(command?.op==='privateMemoryFile'){
      const denied=()=>process.send?.({id,error:'DENIED'})
      if(memoryFile!==true||typeof command.save!=='boolean'||!await authorize())return denied()
      if(command.revision!==revision)throw Object.assign(Error('Changed session'),{code:'STALE'})
      memories??=openDesktopMemories(process.argv[2])
      if(!command.save&&typeof command.data!=='string')throw Error('Missing recovery file')
      if(!await authorize()||command.revision!==revision)return denied()
      const value=memories.recoveryFile(command.save?undefined:command.data)
      if(!await authorize()||command.revision!==revision)return denied()
      process.send?.(command.save?{id,repairData:value.data}:{id,value})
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
    if(command.op==='workflowPreview'||command.op==='sheet'){
      const allowed=async()=>await authorize()&&revision===before
      const deny=()=>process.send?.({id,error:revision===before?'DENIED':'STALE'})
      if(!await allowed())return deny()
      const result=await chat.run(command)
      if(!await allowed())return deny()
      process.send?.({id,value:{...result,revision}})
      return
    }
    if(team&&command.op==='pauseBot'&&command.paused&&team.run({op:'status'}).running)throw Object.assign(Error('Stop team first'),{code:'TEAM_ACTIVE'})
    if(team&&command.op==='disconnect')team.disconnect((await chat.run({op:'state'})).current.bot)
    const state=await chat.run(command)
    bindConnection(state.current)
    // A synchronous stream refusal may have already sent a terminal event.
    // Never attach its revision to the now obsolete start snapshot.
    if(before!==revision){
      process.send?.({id,value:terminal})
      return
    }
    if(!reading&&!['older','findTurns','followUps','followHistory','export','previewTransfer','versions','voicePreview','compareExport'].includes(command.op)){
      revision=randomUUID()
      terminal=undefined
    }
    process.send?.({id,value:{...state,revision,...(accounts&&state.current?{accountTools:true}:{})}})
  }
  catch(e){
    const msg=command?.op==='v4'&&typeof e?.message==='string'&&e.message.length<200&&!/token|secret|password|key/i.test(e.message)
      ? (e.code||e.message)
      : (e.code||'INVALID_REQUEST')
    process.send?.({id,error:msg})
  }
}
// Serialize validation with mutation. Discovery is independent of conversation
// state and must not delay a stop request while a local provider is offline.
let queue=Promise.resolve()
process.on('message',request=>{
  if(request?.authorityReply){
    challenges.get(request.authorityReply)?.(true)
    return
  }
  if(['models','search','connection','stopAll'].includes(request?.command?.op)||(request?.command?.op==='v4'&&['browser.recordState','browser.removeTab'].includes(request?.command?.action)))void execute(request)
  else queue=queue.then(()=>execute(request))
})
process.on('disconnect',async()=>{
  for(const settle of challenges.values())settle(false)
  accounts?.close();fixture?.close();v4.close()
  devices?.close();team?.close();memories?.close();chat.close(true);await connection?.close();process.exit(0)})
