// W06 process boundary, same top-level frame checks and synthetic profile.
const {fork}=require('node:child_process')
const {join}=require('node:path')
exports.installChat=function({ipcMain,view,bridge,root,selectTransfer}){
  let selecting=false
  let child,serial=0,valid
  const pending=new Map()
  function clear(){
    valid=null
    for(const settle of pending.values())settle({error:'OFFLINE'})
    pending.clear()
    const old=child
    child=null
    if(old?.connected)old.disconnect()
  }
  function connect(){
    const worker=fork(join(__dirname,'../../apps/shell/chat-worker.mjs'),[root],{
      execPath:process.env.ZEBOT_REPORT_NODE,execArgv:[],windowsHide:true,
      env:{SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root,
        ZEBOT_MCP_STAGE:require('electron').app.isPackaged?join(process.resourcesPath,'mcp'):process.env.ZEBOT_MCP_STAGE}})
    child=worker
    worker.on('message',message=>{
      if(child!==worker)return
      if(message.event){
        if(valid?.())view.send('chat:event',message.event)
        else clear()
      }else pending.get(message.id)?.(message)
    })
    for(const name of ['error','exit'])worker.once(name,()=>{if(child===worker){if(valid?.())view.send('chat:event',{error:'OFFLINE'});clear()}})
  }
  for(const name of ['did-start-navigation','render-process-gone','destroyed'])view.on(name,clear)
  ipcMain.handle('chat',async(event,envelope)=>{
    try{
      const auth=bridge.authenticate(event,envelope,true)
      if(!auth.valid()||pending.size>=8)return {error:'DENIED'}
      const {op}=envelope.payload
      const save=op==='saveChatFile'
      const files=require('./transfer.cjs')
      let path,command=envelope.payload
      if(save||op==='openChatFile'){
        if(selecting)return {error:'BUSY'}
        selecting=true
        try{path=await selectTransfer(save)}finally{selecting=false}
        if(!auth.valid())throw Error()
        if(!path)return {value:{cancelled:true}}
        command={op:save?'export':'previewTransfer',id:envelope.payload.id,revision:envelope.payload.revision}
        if(!save)command.data=files.load(path)
      }
      if(!child)connect()
      valid=auth.valid
      const id=++serial
      const result=await new Promise(resolve=>{
        const timer=setTimeout(clear,envelope.payload?.op==='connection'?90000:30000)
        pending.set(id,result=>{
          clearTimeout(timer)
          pending.delete(id)
          resolve(auth.valid()?result:{error:'DENIED'})
        })
        child.send({id,command},err=>{if(err&&pending.has(id))clear()})
      })
      if(save&&!result.error){
        if(!auth.valid()||!result.value?.data||envelope.payload.preview!==result.value.data)throw Error()
        return {value:files.save(path,result.value.data)}
      }
      return result
    }catch{return {error:'DENIED'}}
  })
  return clear
}
