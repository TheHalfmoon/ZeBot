// Hidden packaged test only. Adapt W06 window.cjs capture and DOM checks.
// Exercise the UI without accessing the preload bridge or the profile database.
const {writeFileSync,readFileSync,mkdirSync}=require('node:fs')
const {join,isAbsolute}=require('node:path')
const {randomInt,createHash}=require('node:crypto')
const {setTimeout:pause}=require('node:timers/promises')

module.exports=async function(view,folder,phase){
  if(!process.argv.includes('--chat-smoke') || !isAbsolute(folder) || !['first','reopen','connections'].includes(phase))
    throw Error('Invalid chat smoke invocation')
  mkdirSync(folder,{recursive:true})
  const model='qwen2.5-coder:1.5b'
  const report={phase,model,started:new Date().toISOString(),events:[],completed:false}
  const file=join(folder,'chat-'+phase+'.json')
  const save=()=>writeFileSync(file,JSON.stringify(report,null,2)+'\n')
  function record(step,data={}){
    report.events.push({step,at:new Date().toISOString(),...data})
    save()
  }
  // Only static functions below are executable. Arguments are JSON data.
  const dom=(fn,...args)=>view.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')')
  const state=()=>dom(()=>{
    const get=id=>document.getElementById(id)
    if(!get('chatPrompt'))return {}
    return {
      ready:!!get('chatPrompt').placeholder&&!get('chatPrompt').disabled,
      title:get('chatTitle').textContent,model:get('chatModel').title,
      lang:document.documentElement.lang,dir:document.documentElement.dir,
      stream:get('chatStream')?.textContent??null,error:get('chatError').textContent,
      count:get('chatMessages').childElementCount,threads:get('chatThreads').querySelectorAll('button').length,
      info:get('chatModelInfo')?.textContent,scanned:get('chatRefresh')?.disabled===false,
      apply:get('chatApply')?.disabled===false,dialog:get('chatDialog').open
    }
  })
  const transcript=()=>dom(()=>Array.from(document.querySelectorAll('#chatMessages article'),el=>({
    role:el.classList.contains('z-user')?'user':'assistant',
    content:el.querySelector('.z-content').innerText,
    interrupted:/Interrupted|انقطع الرد/.test(el.querySelector('strong').textContent)
  })))
  const digest=async()=>createHash('sha256').update(JSON.stringify(await transcript())).digest('hex')
  async function wait(label,test,ms=35000){
    const deadline=Date.now()+ms
    do{
      const s=await state()
      if(s.error)throw Error('UI error during '+label)
      if(test(s))return s
      await pause(40)
    }while(Date.now()<deadline)
    throw Error('Timeout during '+label)
  }
  async function capture(name){
    await view.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
    for(let n=0;n<5;n++){
      await pause(180)
      try{
        const image=await view.capturePage(undefined,{stayHidden:true})
        if(image.isEmpty())continue
        const path='chat-'+phase+'-'+name+'.png'
        writeFileSync(join(folder,path),image.toPNG())
        return path
      }catch(e){if(!String(e).includes('UnknownVizError'))throw e}
    }
    throw Error('No capture for '+name)
  }
  const click=selector=>dom(selector=>{
    const el=document.querySelector(selector)
    if(!el || el.disabled || !el.getClientRects().length)throw Error('Unavailable control')
    el.click()
  },selector)
  const fill=(id,value)=>dom((id,value)=>{
    const el=document.getElementById(id)
    if(el.disabled)throw Error('Disabled control')
    el.value=value
    if(el.value!==value)throw Error('Option unavailable')
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
  },id,value)
  async function language(lang){
    if((await state()).lang!==lang)await click('#chatLocale')
    const s=await wait('language',s=>s.lang===lang&&(lang==='en'?s.dir!=='rtl':s.dir==='rtl'))
    record('language',{lang:s.lang,dir:s.dir})
  }
  async function discover(provider){
    await fill('chatProvider',provider)
    const s=await wait('discovery',s=>s.dialog&&s.scanned)
    record('discovery',{provider,info:s.info,available:s.apply,image:await capture(provider)})
    return s
  }
  async function configure(reopen){
    await click('#chatModel')
    if(reopen){
      const s=await discover('lmstudio')
      if(s.apply || !s.info.includes('Start the selected server'))throw Error('Expected unavailable LM Studio listener')
      record('unavailable provider explained',{scope:'Discovery only. The Ollama process remains running.'})
    }
    const s=await discover('ollama-local')
    if(!s.apply)throw Error('Local Ollama unavailable')
    await fill('chatModels',model)
    await click('#chatApply')
    await wait('model settings',s=>s.ready&&!s.dialog&&s.model.includes(model)&&s.model.includes('11435')&&!s.count)
    record('configured',{provider:'ollama-local',model})
  }
  async function original(){
    await dom(()=>{
      const item=Array.from(document.querySelectorAll('#chatThreads button')).find(b=>b.textContent.startsWith('Smoke original '))
      if(!item||item.disabled)throw Error('Missing original conversation')
      item.click()
    })
    await wait('original conversation',s=>s.ready&&s.title.startsWith('Smoke original ')&&s.count>=6)
  }
  async function turn(step,text,{stop=false,retry=false}={}){
    const before=await state()
    const started=Date.now()
    if(retry)await click('#chatMessages article:last-child .z-mutate:not(.z-icon)')
    else{
      await fill('chatPrompt',text)
      await click('#chatSend')
    }
    const visible=await wait(step,s=>s.stream?.trim() || (s.ready && (retry?s.threads>before.threads:s.count>before.count)),330000)
    const firstTextMs=Date.now()-started
    const partial=visible.stream
    if(stop){
      if(!partial)throw Error('Generation ended before stop')
      await click('#chatStop')
    }
    if(step==='knowledge'&&partial)record('streaming',{partial,firstTextMs,image:await capture('stream')})
    const after=await wait(step,s=>s.ready&&s.stream===null,stop?15000:330000)
    const rows=await transcript()
    const last=rows.at(-1)
    const data={prompt:rows.at(-2)?.content,answer:last?.content,interrupted:last?.interrupted,
      firstTextMs,elapsedMs:Date.now()-started,observedStreaming:!!partial,threads:after.threads}
    record(step,data)
    if(last?.role!=='assistant'||!last.content.trim()||last.interrupted!==stop||
       (!retry&&rows.at(-2)?.content!==text)||(retry&&after.threads<=before.threads))throw Error('Unexpected transcript for '+step)
    if(step==='knowledge'&&!partial)throw Error('Streaming not observed')
    return last.content
  }
  try{
    await wait('chat startup',s=>s.ready)
    await language('en')
    if(phase==='connections'){
      delete report.model
      await click('#chatConnections')
      async function expect(code){
        for(let n=0;n<900;n++){
          if(await dom(code=>document.getElementById('connectionStatus')?.dataset.state===code,code)){
            record(code)
            return
          }
          await pause(100)
        }
        throw Error('MCP status timeout '+code)
      }
      await expect('disconnected')
      await click('#connectionConnect')
      await expect('connected')
      await click('#connectionProbe')
      await expect('connected')
      if(!await dom(()=>document.getElementById('connectionTools').textContent.includes('report_net')))throw Error('Missing tool')
      await fill('connectionFixture','report-02')
      await click('#connectionInvoke')
      await expect('connected')
      const total=await dom(()=>document.getElementById('connectionResult').textContent)
      if(!total.includes('120.05'))throw Error('Unexpected report result')
      record('report_net',{total,image:await capture('result')})
      await dom(()=>{
        document.getElementById('connectionInvoke').click()
        document.getElementById('connectionCancel').click()
      })
      await expect('cancelled')
      await click('#connectionRevoke')
      await expect('revoked')
      await click('#connectionConnect')
      await expect('connected')
      await click('#connectionRevoke')
      await expect('revoked')
      record('reconnected and revoked',{image:await capture('revoked')})
      report.completed=true
      save()
      return
    }
    if(phase==='first'){
      await configure(false)
      const [country,capital]=[['Japan','Tokyo'],['France','Paris'],['Italy','Rome'],['Spain','Madrid'],['Germany','Berlin']][randomInt(5)]
      const nonce=randomInt(100000,1000000)
      const answer=await turn('knowledge','What is the capital of '+country+'? Reply with the city followed by the code '+nonce+'. One line only.')
      const follow=await turn('follow-up','What was the code in my previous question? Reply with only the six digits.')
      record('response checks',{expectedCapital:capital,expectedCode:nonce,mentionsCapital:answer.toLowerCase().includes(capital.toLowerCase()),
        includesCode:answer.includes(String(nonce)),recallsCode:follow.trim()===String(nonce),image:await capture('english')})
      await language('ar')
      const arabic=await turn('Arabic response','أجب بالعربية فقط. ما لون السماء في يوم صافٍ؟ اكتب جملة واحدة.')
      record('Arabic script',{observed:/[\u0621-\u064a]/u.test(arabic),image:await capture('arabic')})
      await language('en')
      await click('#chatMore')
      await fill('chatRename','Smoke original '+nonce)
      await click('#chatRenameSave')
      await wait('rename',s=>s.ready&&s.title==='Smoke original '+nonce)
      const hash=await digest()
      await click('#chatNew')
      await wait('new conversation',s=>s.ready&&!s.count)
      record('new conversation',{image:await capture('new')})
      await original()
      if(await digest()!==hash)throw Error('Original conversation changed')
      record('returned to original')
      await turn('stop','List the numbers 1 to 25, each followed by its English spelling. One number per line.',{stop:true})
      report.originalDigest=await digest()
      record('interrupted transcript',{image:await capture('stopped')})
      await turn('regenerate',null,{retry:true})
      record('retry branch',{image:await capture('regenerated')})
    }else{
      const first=JSON.parse(readFileSync(join(folder,'chat-first.json'),'utf8'))
      if(!first.completed)throw Error('Incomplete first run')
      await original()
      report.originalDigest=await digest()
      if(report.originalDigest!==first.originalDigest)throw Error('Recovered transcript mismatch')
      record('recovered matching original',{image:await capture('reopened')})
      await click('#chatModel')
      await click('#chatConnection')
      await wait('disconnect',s=>!s.dialog&&s.ready)
      const disconnected=await dom(()=>document.getElementById('chatNote').textContent.includes('Model disconnected')&&document.getElementById('chatSend').disabled)
      if(!disconnected)throw Error('Connection still enabled')
      record('bot route disconnected',{image:await capture('disconnected')})
      await click('#chatModel')
      await click('#chatConnection')
      await wait('reconnect',s=>!s.dialog&&s.ready)
      if(await dom(()=>document.getElementById('chatNote').textContent.includes('Model disconnected')))throw Error('Reconnect failed')
      record('model rediscovered')
      await configure(true)
      await original()
      if(await digest()!==report.originalDigest)throw Error('Conversation changed during reconnection')
      await turn('continued','We are back. Please reply with just the name of the country from my first question.')
      record('continued original',{image:await capture('continued')})
      await click('#chatBotNew')
      await fill('chatName','Atlas')
      await fill('chatInstructions','Answer briefly in the language of each question.')
      await discover('ollama-local')
      await fill('chatModels','llama3.2:3b')
      await click('#chatApply')
      await wait('second bot',s=>s.ready&&!s.dialog&&s.model.includes('llama3.2:3b')&&!s.count)
      await language('ar')
      const reply=await turn('second model','ما لون السماء في يوم صافٍ؟ أجب بجملة عربية قصيرة.')
      record('Atlas Arabic',{model:'llama3.2:3b',containsBlue:/زرق|زرقاء/.test(reply),image:await capture('atlas')})
      await language('en')
      await original()
      if(!(await state()).model.includes(model))throw Error('Ze changed when creating Atlas')
      record('independent bot selection restored',{model})
      await fill('chatSearch','capital of')
      await wait('body search',s=>s.threads>0&&s.threads<4)
      if(!await dom(()=>Array.from(document.querySelectorAll('#chatThreads button')).some(b=>b.textContent.startsWith('Smoke original '))))throw Error('Missing content match')
      record('message search after rename',{image:await capture('search')})
      await fill('chatSearch','')
      await click('#chatNew')
      await wait('attachment thread',s=>s.ready&&!s.count)
      await click('#chatAttach')
      await click('#chatExample')
      await wait('attachment draft',s=>!s.dialog&&s.ready)
      const invoice=await dom(()=>document.getElementById('chatPrompt').value)
      if(!invoice.includes('70.00')||invoice.includes('expected'))throw Error('Invoice projection')
      await language('ar')
      await language('en')
      if(await dom(()=>document.getElementById('chatPrompt').value)!==invoice)throw Error('Lost draft')
      const total=await turn('invoice discussion',invoice+'What is the net total after discounts? Give the number only.')
      if(!await dom(()=>document.querySelector('#chatMessages .z-checked')?.textContent.includes('95.00')))throw Error('Missing verified total')
      record('independent calculation',{amount:'SAR 95.00',source:'report-01'})
      record('model arithmetic',{correct:/^95(?:\.00)?$/.test(total.trim()),image:await capture('invoice')})
    }
    report.completed=true
    record('UI sequence complete')
  }catch(error){
    report.failure=String(error.message).slice(0,200)
    save()
    try{record('failure',{image:await capture('failure'),state:await state()})}catch{}
    throw error
  }
}
