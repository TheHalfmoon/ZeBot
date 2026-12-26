// W06 process boundary, same top-level frame checks and synthetic profile.
const {fork}=require('node:child_process')
const {join}=require('node:path')
exports.installChat=function({ipcMain,view,bridge,root,selectTransfer,confirmVoice,watchBlur,accountSmoke=false,observe,hiddenBrowser=false,testProbesEnabled=false,initialAllowedLoopbackPorts=[]}){
  const voice=require('../voice/dictation.cjs').dictation(confirmVoice,()=>!view.isDestroyed()&&view.isFocused(),undefined,watchBlur)
  const {createXBrowserHost}=require('./xbrowser-host.cjs')
  let selecting=false
  let child,serial=0,valid,watch
  const pending=new Map()
  const xbrowser=createXBrowserHost({
    root,
    hiddenByDefault:hiddenBrowser,
    testProbesEnabled,
    initialAllowedLoopbackPorts,
    emit:event=>{if(valid?.()&&!view.isDestroyed())view.send('chat:event',event)},
    recordState:payload=>{
      if(child?.connected){
        const id=++serial
        child.send({id,command:{op:'v4',action:'browser.recordState',...payload}},()=>{})
      }
    },
    removeSavedTab:tabId=>{
      if(child?.connected){
        const id=++serial
        child.send({id,command:{op:'v4',action:'browser.removeTab',id:tabId}},()=>{})
      }
    }
  })
  async function clear(){
    voice.cancel()
    await xbrowser.closeAll().catch(()=>{})
    clearInterval(watch)
    valid=null
    for(const settle of pending.values())settle({error:'OFFLINE'})
    pending.clear()
    const old=child
    child=null
    if(old?.connected)old.disconnect()
  }
  function connect(){
    const worker=fork(join(__dirname,'../../apps/shell/chat-worker.mjs'),accountSmoke?[root,'--account-smoke']:[root],{
      execPath:process.env.ZEBOT_REPORT_NODE,execArgv:[],windowsHide:true,
      env:{SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root,
        ZEBOT_MCP_STAGE:require('electron').app.isPackaged?join(process.resourcesPath,'mcp'):process.env.ZEBOT_MCP_STAGE}})
    child=worker
    watch=setInterval(()=>{if(child===worker&&!valid?.())clear()},1000)
    watch.unref()
    worker.on('message',message=>{
      if(child!==worker)return
      if(message.authorityCheck){
        if(!worker.connected||!valid?.()){clear();return}
        worker.send({authorityReply:message.authorityCheck},err=>{if(err&&child===worker)clear()})
        return
      }
      if(message.event){
        if(message.event.allowLoopbackPort)xbrowser.allowLoopbackPort(message.event.allowLoopbackPort)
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
      if(!auth.valid())return {error:'DENIED'}
      if(envelope.payload?.op==='dictation'&&envelope.payload.mode==='cancel')return {value:voice.cancel()}
      if(pending.size>=8&&envelope.payload?.op!=='stopAll')return {error:'DENIED'}
      const {op}=envelope.payload
      if(typeof op!=='string'||op==='privateMemoryFile')return {error:'DENIED'}
      if(op==='xbrowser'){
        try{
          const val=await xbrowser.run(envelope.payload)
          return auth.valid()?{value:val}:{error:'DENIED'}
        }catch(err){
          return {error:typeof err?.code==='string'?err.code:(err instanceof Error?err.message:'XBROWSER_ERROR')}
        }
      }
      if(op==='dictation')return {value:await voice.run(envelope.payload,auth.valid)}
      if(op==='stopAll'){
        voice.cancel()
        const browserReceipt=xbrowser.stopAll()
        if(child&&!valid?.()){clear();return {error:'DENIED'}}
        if(!child){connect();valid=auth.valid}
        const id=++serial
        const result=await new Promise(resolve=>{
          const timer=setTimeout(clear,30000)
          pending.set(id,res=>{
            clearTimeout(timer)
            pending.delete(id)
            resolve(auth.valid()?res:{error:'DENIED'})
          })
          child.send({id,command:{op:'stopAll',reason:envelope.payload.reason||'user_stop_all',browserReceipt}},err=>{if(err&&pending.has(id))clear()})
        })
        return result
      }
      const memory=op==='saveMemoryFile'||op==='openMemoryFile'
      const comparison=op==='saveComparisonFile'
      const workbook=op==='saveSheetFile'
      const save=workbook||comparison||op==='saveChatFile'||op==='saveMemoryFile'
      const files=require('./transfer.cjs')
      let path,command=envelope.payload
      if(memory||save||op==='openChatFile'){
        if(selecting)return {error:'BUSY'}
        selecting=true
        try{path=await selectTransfer(save,memory,comparison,workbook)}finally{selecting=false}
        if(!auth.valid())throw Error()
        if(!path)return {value:{cancelled:true}}
        const {preview,...fields}=envelope.payload
        command=workbook?{...fields,op:'sheet',action:'export'}:comparison?{...envelope.payload,op:'compareExport'}:memory?{op:'privateMemoryFile',save,revision:envelope.payload.revision}:{op:save?'export':'previewTransfer',id:envelope.payload.id,revision:envelope.payload.revision}
        if(!save)command.data=files.load(path)
      }
      if(child&&!valid?.()){clear();return {error:'DENIED'}}
      if(!child){connect();valid=auth.valid}
      const id=++serial
      const result=await new Promise(resolve=>{
        const timeoutMs=envelope.payload?.op==='connection'||(envelope.payload?.op==='v4'&&['council.run','room.send','research.generate'].includes(envelope.payload?.action))?300000:30000
        const timer=setTimeout(clear,timeoutMs)
        pending.set(id,result=>{
          clearTimeout(timer)
          pending.delete(id)
          resolve(auth.valid()?result:{error:'DENIED'})
        })
        child.send({id,command,memoryFile:memory},err=>{if(err&&pending.has(id))clear()})
      })
      if(accountSmoke&&result.observation){observe(result.observation);delete result.observation}
      if(result.repairData!==undefined){
        if(!memory||!save||!auth.valid()||result.error||typeof result.repairData!=='string')throw Error()
        return {value:files.save(path,result.repairData)}
      }
      if(save&&!result.error){
        if(memory||!auth.valid()||!result.value?.data||envelope.payload.preview!==result.value.data||
          ((workbook||comparison)&&result.value.revision!==envelope.payload.revision))throw Error()
        return {value:workbook?files.saveWorkbook(path,result.value.data):files.save(path,result.value.data)}
      }
      if(memory&&!result.error){
        if(!Number.isSafeInteger(result.value?.restored))throw Error()
        return {value:{restored:result.value.restored}}
      }
      return result
    }catch{return {error:'DENIED'}}
  })
  return clear
}
