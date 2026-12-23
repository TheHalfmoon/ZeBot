// W06 private fork channel. Only the main process supplies the profile.
import {controller} from './controller.mjs'
import {desktopConnection} from '../../packages/mcp/desktop.mjs'
import {randomUUID} from 'node:crypto'
if(!process.send)throw Error('Private channel required')
// A revision belongs to this worker and its current focus, never to the profile on disk.
const connection=desktopConnection()
let revision=randomUUID(),terminal
const chat=controller(process.argv[2],event=>{
  if(event.state){
    revision=randomUUID()
    terminal={...event.state,revision}
    event={...event,state:terminal}
  }
  process.send?.({event})
})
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
    const reading=command?.op==='state'
    const before=revision
    if(!reading&&command?.revision!==before){
      process.send?.({id,error:'STALE'})
      return
    }
    const state=await chat.run(command)
    // A synchronous stream refusal may have already sent a terminal event.
    // Never attach its revision to the now obsolete start snapshot.
    if(before!==revision){
      process.send?.({id,value:terminal})
      return
    }
    if(!reading){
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
  if(['models','search','connection'].includes(request?.command?.op))void execute(request)
  else queue=queue.then(()=>execute(request))
})
process.on('disconnect',async()=>{chat.close();await connection.close();process.exit(0)})
