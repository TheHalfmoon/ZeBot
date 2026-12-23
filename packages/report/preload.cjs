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
  history:()=>send('history'), pending:()=>send('pending'), choose:()=>send('choose'), reset:()=>send('reset')
})
