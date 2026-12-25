// Adapted from labs/owner-spike/ui/main.ts. No network transport or arbitrary renderer paths.
const {app,BrowserWindow,ipcMain,session,dialog}=require('electron')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync}=require('node:fs')
const {fork}=require('node:child_process')
const {reportBridge}=require('./bridge.cjs')
const brandPath=join(__dirname,'../../brand.json')
const brandConfig=existsSync(brandPath)?JSON.parse(readFileSync(brandPath,'utf8')):{brand:'ZeBot',title:'ZeBot',appDataDir:'ZeBot'}
const isXBot=brandConfig.brand==='XBot'
const smoke=process.argv.includes('--smoke')
const chatSmoke=process.argv.includes('--chat-smoke')
const v4Smoke=process.argv.includes('--v4-smoke')
const phase=process.argv.includes('--local-modes')?'local-modes':process.argv.includes('--role-draft')?'role-draft':process.argv.includes('--accounts')?'accounts':process.argv.includes('--task-save')?'task-save':process.argv.includes('--task-resume')?'task-resume':
  process.argv.includes('--actions')?'actions':process.argv.includes('--history')?'history':process.argv.includes('--document-pause')?'document-pause':
  process.argv.includes('--document-resume')?'document-resume':
  process.argv.includes('--partial-memory')?'partial-memory':process.argv.includes('--resume')?'resume':process.argv.includes('--deleted')?'deleted':process.argv.includes('--connections')?'connections':process.argv.includes('--reopen')?'reopen':'first'
const testId=process.env.ZEBOT_CHAT_TEST
if((chatSmoke||v4Smoke)&&(!/^[a-f0-9]{32}$/.test(testId)||smoke))throw Error('Isolated chat test profile required')
const testFolder=(chatSmoke||v4Smoke)?join(app.getPath('temp'),'ze-chat-'+testId):null
const evidence=smoke&&process.env.ZEBOT_REPORT_EVIDENCE
const start=performance.now()
const root=(chatSmoke||v4Smoke)?join(testFolder,'profile'):smoke?mkdtempSync(join(app.getPath('temp'),'ze-report-smoke-')):join(app.getPath('appData'),brandConfig.appDataDir||'ZeBot','synthetic-reports')
mkdirSync(root,{recursive:true,mode:0o700})
app.setPath('userData',join(root,'view'))
if(!smoke&&!chatSmoke&&!v4Smoke&&!app.requestSingleInstanceLock())app.exit(0)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-background-networking')
const page=pathToFileURL(join(__dirname,'report.html')).href
const allowed=new Set(['report.html','report.js','report.css','chat.js','chat.css','documents.js','studio.js','studio.css','browser.js','templates.js','templates.css','planner.js','calculate.js','verify.js'].map(file=>pathToFileURL(join(__dirname,file)).href))
let window,busy=false,child,pending,blocked=0,rss=0
const timings=[]
function release(value){
  if(!pending)return
  clearTimeout(pending.timer)
  pending.resolve(value)
  pending=null
}
function call(request){
  if(pending||!child?.connected)return Promise.resolve(null)
  return new Promise(resolve=>{
    pending={resolve,timer:setTimeout(()=>{child.kill();release(null)},30000)}
    child.send(request,error=>{if(error){child.kill();release(null)}})
  })
}
app.whenReady().then(async()=>{
  session.defaultSession.webRequest.onBeforeRequest((details,callback)=>{
    if(/^https?:|^wss?:/.test(details.url))blocked++
    callback({cancel:!allowed.has(details.url)})
  })
  session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false))
  session.defaultSession.setPermissionCheckHandler(()=>false)
  child=fork(join(__dirname,'worker.mjs'),[root],{execPath:process.env.ZEBOT_REPORT_NODE,execArgv:[],
    windowsHide:true,env:{SystemRoot:process.env.SystemRoot,TMP:root,TEMP:root}})
  child.on('message',message=>{rss=Math.max(rss,message.rss);release(message.result)})
  child.on('exit',()=>release(null))
  child.on('error',()=>release(null))
  window=new BrowserWindow({title:brandConfig.title||'ZeBot',show:!smoke&&!chatSmoke&&!v4Smoke,width:1080,height:830,minWidth:460,minHeight:560,
    autoHideMenuBar:true,backgroundColor:'#f5f7f4',webPreferences:{
      // A hidden native window can throttle animation frames to 1 Hz.
      // Only the disposable history probe requests a painting surface.
      offscreen:chatSmoke&&phase==='history',
      preload:join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,
      webSecurity:true,spellcheck:false,devTools:false,additionalArguments:[...(smoke?['--report-verification']:[]),...(isXBot?['--xbot-brand']:[])],backgroundThrottling:!smoke&&!chatSmoke&&!v4Smoke
    }})
  const painted=new Promise(resolve=>window.once('ready-to-show',resolve))
  const ownerReady=Promise.withResolvers()
  const view=window.webContents
  if(chatSmoke&&phase==='history'){
    view.setFrameRate(60)
    view.startPainting()
  }
  const bridge=reportBridge(view,page)
  let observed
  const initialPorts=[]
  if(process.env.XBOT_TEST_WEB_URL){
    try{const p=Number(new URL(process.env.XBOT_TEST_WEB_URL).port);if(p>=1024)initialPorts.push(p)}catch{}
  }
  const closeChat=require('./chat-host.cjs').installChat({ipcMain,view,bridge,root,accountSmoke:chatSmoke&&phase==='accounts',hiddenBrowser:smoke||chatSmoke||v4Smoke,testProbesEnabled:v4Smoke,initialAllowedLoopbackPorts:initialPorts,observe:data=>{observed=data},
    watchBlur(stop){
      window.on('blur',stop)
      return ()=>window.off('blur',stop)
    },
    async confirmVoice(culture){
      if(chatSmoke||smoke||!window.isFocused())return false
      const ar=await view.executeJavaScript("document.documentElement.lang==='ar'")
      const result=await dialog.showMessageBox(window,{
        type:'question',buttons:ar?['إلغاء','تسجيل']:['Cancel','Record'],defaultId:0,cancelId:0,
        message:ar?'هل تريد تسجيل عبارة واحدة باستخدام الميكروفون؟':'Record one phrase with the microphone?',
        detail:(ar?'سيعالج ويندوز الكلام محليًا لمدة تصل إلى ٢٠ ثانية. ':'Windows will recognize speech locally for up to 20 seconds. ')+culture
      })
      return result.response===1
    },
    async selectTransfer(save,memory=false,comparison=false,workbook=false){
      if(chatSmoke)return join(testFolder,workbook?'worksheet.xml':comparison?'comparison.json':memory?(save?'memory-saved.json':'memory-repair.json'):'chat-transfer.json')
      const ar=await view.executeJavaScript("document.documentElement.lang==='ar'")
      const filters=workbook?[{name:'SpreadsheetML',extensions:['xml']}]:[{name:'ZeBot JSON',extensions:['json']}]
      const choice=save?await dialog.showSaveDialog(window,{filters,defaultPath:workbook?'ZeBot-worksheet.xml':comparison?'ZeBot-comparison.json':memory?'ZeBot-memory-repair.json':'ZeBot-chat.json',
        title:workbook?(ar?'حفظ نسخة جدول جديدة':'Save worksheet to a new file'):comparison?(ar?'حفظ الأسطر المعروضة في ملف جديد':'Save displayed lines to a new file'):memory?(ar?'حفظ ملف إصلاح مشفّر لكل المساعدين':'Save encrypted repair file for all bots'):ar?'حفظ نسخة تجريبية في ملف جديد':'Save test chat to a new file',properties:['dontAddToRecent']}):
        await dialog.showOpenDialog(window,{filters,title:memory?(ar?'اختر ملف إصلاح الذاكرة لهذا الجهاز':'Choose a memory repair file from this installation'):ar?'اختر محادثة تجريبية':'Choose a test chat',
          properties:['openFile','dontAddToRecent']})
      if(!choice.canceled)return save?choice.filePath:choice.filePaths[0]
    }
  })
  let quitting=false
  app.on('before-quit',event=>{
    if(quitting)return
    quitting=true
    event.preventDefault()
    void Promise.resolve(closeChat()).finally(()=>app.quit())
  })
  view.setWindowOpenHandler(()=>({action:'deny'}))
  view.on('will-navigate',event=>event.preventDefault())
  view.on('did-start-navigation',()=>bridge.revoke())
  view.on('render-process-gone',()=>bridge.revoke())
  view.on('destroyed',()=>bridge.revoke())
  ipcMain.handle('report:bind',async event=>{
    const token=bridge.issue(event)
    if(!await call({action:'bind'}))throw Error('Local profile unavailable')
    ownerReady.resolve()
    return token
  })
  ipcMain.handle('report',async(event,envelope)=>{
    if(busy){bridge.authenticate(event,envelope);return null}
    busy=true
    const before=performance.now()
    try{
      const {action,valid}=bridge.authenticate(event,envelope)
      let input
      if(action==='documents'){
        const ar=await view.executeJavaScript("document.documentElement.lang==='ar'")
        const choice=chatSmoke?{filePaths:phase.startsWith('document-')?[join(testFolder,'example.md')]:[join(testFolder,'example.md'),join(testFolder,'lines.csv')]}:await dialog.showOpenDialog(window,{
          title:ar?'اختر ملفات تجريبية فقط':'Select disposable test documents only',
          properties:['openFile','multiSelections','dontAddToRecent'],
          filters:[{name:'UTF-8',extensions:require('./extensions.cjs')}]})
        if(choice.canceled)return []
        input=choice.filePaths
      }
      if(action==='choose'||action==='attach'){
        const ar=await view.executeJavaScript("document.documentElement.lang==='ar'")
        const choice=await dialog.showOpenDialog(window,{
          title:ar?'اختر فاتورة تجريبية واحدة':'Choose one approved test invoice',
          defaultPath:join(__dirname,'../../fixtures'),properties:['openFile','dontAddToRecent'],
          filters:[{name:'JSON',extensions:['json']}]})
        if(choice.canceled)return {dismissed:true}
        if(choice.filePaths.length!==1)return null
        input=choice.filePaths[0]
      }
      if(!valid())return null
      const result=await call({action,input,payload:envelope.payload})
      if(smoke)timings.push({action,ms:Math.round(performance.now()-before)})
      return valid()?result:null
    }catch{return null}finally{busy=false}
  })
  await window.loadURL(page)
  if(v4Smoke){
    await Promise.all([painted,ownerReady.promise])
    const v4Phase=process.argv.find(a=>a.startsWith('--v4-phase='))?.slice(11)||'part1'
    await require('./v4-smoke.cjs')(view,testFolder,v4Phase,brandConfig)
    await closeChat()
    if(child.connected)child.disconnect()
    app.exit(0)
    return
  }
  if(chatSmoke){
    await Promise.all([painted,ownerReady.promise])
    await require('./chat-smoke.cjs')(view,testFolder,phase,()=>observed)
    closeChat()
    if(child.connected)child.disconnect()
    app.exit(0)
    return
  }
  if(!smoke)return
  await Promise.all([painted,ownerReady.promise])
  const startupMs=Math.round(performance.now()-start)
  const js=script=>view.executeJavaScript(script)
  async function capture(name){
    if(!evidence)return
    await js("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))")
    // A hidden window's compositor can need another frame after load or resize.
    // Retry only image acquisition. Never repeat a user action.
    for(let attempt=0;attempt<5;attempt++){
      await new Promise(resolve=>setTimeout(resolve,200))
      try{
        const image=await view.capturePage(undefined,{stayHidden:true})
        if(image.isEmpty())continue
        writeFileSync(join(evidence,name+'.png'),image.toPNG())
        return
      }catch(error){if(!String(error).includes('UnknownVizError'))throw error}
    }
    throw Error('No usable capture for '+name)
  }
  async function click(id){
    const message=await js(`(async()=>{
      const button=document.getElementById('${id}')
      if(button.disabled || !button.getClientRects().length)throw Error('Unavailable control')
      button.click()
      while(document.body.ariaBusy==='true')await new Promise(resolve=>setTimeout(resolve,25))
      if(document.documentElement.scrollWidth>innerWidth)throw Error('horizontal overflow')
      return document.querySelector('output').textContent
    })()`)
    if(id==='cancel'?!message.includes('أُلغي'):!message.includes('95.00'))throw Error(id+' '+message)
  }
  await capture('start')
  await js("document.getElementById('commands').click()")
  await capture('actions')
  if(!await js(`(()=>{
    const q=document.getElementById('query')
    q.value='preview'
    q.dispatchEvent(new Event('input'))
    const items=document.getElementById('matches').children
    const ok=q===document.activeElement&&items.length===1&&items[0].textContent==='Preview report'
    document.getElementById('dismiss').click()
    return ok
  })()`))throw Error('Command filter')
  await click('prepare')
  await capture('preview')
  await js("document.getElementById('review').click()")
  await click('pause')
  await capture('paused')
  await js("document.getElementById('closeReview').click();document.getElementById('pendingList').click()")
  if(!await js(`(async()=>{
    while(document.body.ariaBusy==='true')await new Promise(resolve=>setTimeout(resolve,25))
    const items=document.getElementById('taskRows').children
    const repeat=new KeyboardEvent('keydown',{key:'Enter',repeat:true,cancelable:true,bubbles:true})
    return items.length===1&&items[0].textContent.includes('Paused')&&!items[0].dispatchEvent(repeat)
  })()`))throw Error('Pending report')
  await capture('tasks')
  await js(`(async()=>{
    document.querySelector('#taskRows button').click()
    while(document.body.ariaBusy==='true')await new Promise(resolve=>setTimeout(resolve,25))
    document.getElementById('review').click()
  })()`)
  await click('resume')
  if(!await js("document.getElementById('decisionStatus').textContent.includes('Waiting')"))throw Error('resume failed')
  await capture('decision')
  await click('approve')
  await click('open')
  await click('recover')
  await capture('verified')
  await js(`(async()=>{
    document.getElementById('activity').click()
    while(document.body.ariaBusy==='true')await new Promise(resolve=>setTimeout(resolve,25))
    if(!document.querySelector('#events button'))throw Error('No verified history')
  })()`)
  await capture('history')
  if(!await js(`(async()=>{
    const search=document.getElementById('filterHistory')
    search.value='approved'
    search.dispatchEvent(new Event('input'))
    if(document.querySelectorAll('#events li').length!==1)return false
    document.querySelector('#events button').click()
    while(document.body.ariaBusy==='true')await new Promise(resolve=>setTimeout(resolve,25))
    return !document.getElementById('timeline').open&&document.querySelector('output').textContent.includes('95.00')
  })()`))throw Error('History reopen')
  await js("document.getElementById('locale').click();document.getElementById('theme').click()")
  if(!await js("document.documentElement.dir==='rtl'"))throw Error('rtl')
  await click('prepare')
  await capture('arabic')
  await click('cancel')
  await js(`(async()=>{
    document.getElementById('activity').click()
    while(document.body.ariaBusy==='true')await new Promise(resolve=>setTimeout(resolve,25))
    const list=document.getElementById('events')
    if(!list.firstElementChild?.textContent.includes('تم الإلغاء')||list.scrollWidth>list.clientWidth)throw Error('RTL history')
  })()`)
  await capture('history-ar')
  await js("document.getElementById('exitHistory').click()")
  if(evidence){
    await js("document.getElementById('locale').click()")
    for(let n=2;n<=21;n++){
      await js("document.getElementById('slot').value='"+n+"'")
      await click('prepare')
      await click('save')
    }
    const metrics={startupMs,blockedRendererNetwork:blocked,peakObservedWorkerRss:rss,
      electronWorkingSetKiB:app.getAppMetrics().reduce((sum,p)=>sum+p.memory.workingSetSize,0),timings}
    writeFileSync(join(evidence,'desktop.json'),JSON.stringify(metrics,null,2)+'\n')
  }
  if(blocked)throw Error('Unexpected renderer network request')
  console.log('W06 desktop smoke true')
  await new Promise(resolve=>{child.once('exit',resolve);child.disconnect()})
  app.exit(0)
}).catch(error=>{console.error(error);child?.kill();app.exit(1)})
if(smoke){
  setTimeout(()=>{child?.kill();app.exit(1)},evidence?240000:90000).unref()
  process.on('exit',()=>{try{rmSync(root,{recursive:true,force:true})}catch{}})
}
app.on('window-all-closed',()=>{if(child?.connected)child.disconnect();app.quit()})
