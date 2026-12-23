const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('localReport',{run:(action,language,date,slot)=>
  ipcRenderer.invoke('report',[action,language,date,slot])})
