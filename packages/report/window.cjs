// Adapted from labs/owner-spike/ui/main.ts. A single local page and no remote transports.
const {app,BrowserWindow,ipcMain,session}=require('electron')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const {mkdirSync,mkdtempSync,rmSync}=require('node:fs')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {reportIntent}=require('./intent.cjs')
const smoke=process.argv.includes('--smoke')
const root=smoke?mkdtempSync(join(app.getPath('temp'),'ze-report-smoke-')):join(app.getPath('appData'),'ZeBot','synthetic-reports')
mkdirSync(root,{recursive:true,mode:0o700})
app.setPath('userData',join(root,'view'))
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-background-networking')
const page=pathToFileURL(join(__dirname,'report.html')).href
const allowed=new Set(['report.html','report.js','report.css'].map(file=>pathToFileURL(join(__dirname,file)).href))
let window,busy=false
app.whenReady().then(async()=>{
  session.defaultSession.webRequest.onBeforeRequest((details,callback)=>callback({cancel:!allowed.has(details.url)}))
  session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  window=new BrowserWindow({title:'ZeBot',show:!smoke,width:910,height:800,minWidth:490,minHeight:600,
    autoHideMenuBar:true,backgroundColor:'#f5f5f1',webPreferences:{
      preload:join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,
      webSecurity:true,spellcheck:false,devTools:false,backgroundThrottling:!smoke
    }})
  const view=window.webContents
  view.setWindowOpenHandler(()=>({action:'deny'}))
  view.on('will-navigate',event=>event.preventDefault())
  ipcMain.handle('report',async(event,payload)=>{
    if(busy || event.sender!==view || event.senderFrame!==view.mainFrame || event.senderFrame.url!==page) return null
    busy=true
    try{
      const {action,id,language,date}=reportIntent(payload)
      const {stdout}=await promisify(execFile)(process.env.ZEBOT_REPORT_NODE,
        [join(__dirname,'durable.ts'),action,root,id,language,date,join(__dirname,'../../fixtures/report-01.json')],
        {maxBuffer:16384,windowsHide:true,timeout:30000,encoding:'utf8'})
      return stdout.trim()
    }catch{return null}finally{busy=false}
  })
  await window.loadURL(page)
  if(smoke){
    const passed=await view.executeJavaScript(`(async()=>{
      const click=async id=>{
        document.getElementById(id).click()
        while(document.body.ariaBusy==='true') await new Promise(resolve=>setTimeout(resolve,40))
        const message=document.querySelector('output').textContent
        if(!message.includes('95.00') && id!=='cancel') throw Error(id)
        if(id==='cancel'&&!message.includes('أُلغي')) throw Error('cancel')
      }
      await click('prepare');await click('save');await click('open');await click('recover')
      document.getElementById('locale').click()
      if(document.documentElement.dir!=='rtl') throw Error('rtl')
      await click('prepare');await click('cancel')
      return true
    })()`)
    console.log('W06 desktop smoke',passed)
    app.exit(passed?0:1)
  }
}).catch(error=>{console.error(error);app.exit(1)})
if(smoke){
  setTimeout(()=>app.exit(1),90000).unref()
  process.on('exit',()=>{try{rmSync(root,{recursive:true,force:true})}catch{}})
}
app.on('window-all-closed',()=>app.quit())
