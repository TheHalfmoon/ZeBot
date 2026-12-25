const {contextBridge,ipcRenderer}=require('electron')
// Main-world scripts never receive the document capability or the IPC API.
let sequence=0
const identity=ipcRenderer.invoke('report:bind')
async function send(payload){
  const token=await identity
  return ipcRenderer.invoke('report',{token,sequence:++sequence,payload})
}
contextBridge.exposeInMainWorld('localReport',{
  run:(action,language,date,slot,review)=>send([action,language,date,slot,...(review?[review]:[])]),
  attach:()=>send('attach'),example:()=>send('example'),
  history:()=>send('history'), pending:()=>send('pending'), choose:()=>send('choose'), reset:()=>send('reset')
})

contextBridge.exposeInMainWorld('ze',{
  documents:async()=>{
    const files=await send('documents')
    if(!Array.isArray(files))throw Error('Invalid documents')
    return files
  },
  reportSmoke:process.argv.includes('--report-verification'),
  brand:process.argv.includes('--xbot-brand')?'XBot':'ZeBot',
  connection:async (command,revision)=>{
    const token=await identity
    const result=await ipcRenderer.invoke('chat',{token,sequence:++sequence,payload:{op:'connection',command,revision}})
    if(result.error)throw Error(result.error)
    return result.value
  },
  run:async payload=>{
    const token=await identity
    const result=await ipcRenderer.invoke('chat',{token,sequence:++sequence,payload})
    if(result.error)throw Error(result.error)
    return result.value
  },
  listen:callback=>{
    const receive=(_event,update)=>callback(update)
    ipcRenderer.on('chat:event',receive)
    return ()=>ipcRenderer.removeListener('chat:event',receive)
  }
})
