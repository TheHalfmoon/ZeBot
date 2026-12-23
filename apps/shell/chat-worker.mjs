// W06 private fork channel. Only the main process supplies the profile.
import {controller} from './controller.mjs'
if(!process.send)throw Error('Private channel required')
const chat=controller(process.argv[2],event=>process.send?.({event}))
process.on('message',async({id,command})=>{
  try{process.send?.({id,value:await chat.run(command)})}
  catch(e){process.send?.({id,error:e.code||'INVALID_REQUEST'})}
})
process.on('disconnect',()=>{chat.close();process.exit(0)})
