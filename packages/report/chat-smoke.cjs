// Hidden packaged test only. Adapt W06 window.cjs capture and DOM checks.
// Exercise the UI without accessing the preload bridge or the profile database.
const {writeFileSync,readFileSync,mkdirSync,existsSync}=require('node:fs')
const {join,isAbsolute}=require('node:path')
const {randomInt,createHash}=require('node:crypto')
const {setTimeout:pause}=require('node:timers/promises')

module.exports=async function(view,folder,phase,observation){
  if(!process.argv.includes('--chat-smoke') || !isAbsolute(folder) || !['local-modes','role-draft','accounts','task-save','task-resume','actions','history','first','reopen','connections','deleted','resume','partial-memory','document-pause','document-resume'].includes(phase))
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
      narrow:window.innerWidth<=760,sideHidden:get('chatSide')?.hidden,
      revisionCount:get('botVersions')?.querySelectorAll('details').length,botNames:get('chatBots')?.textContent,
      transferNote:get('chatTransferNote')?.textContent,posts:get('groupPosts')?.textContent,messageStatus:get('groupMessageStatus')?.textContent,
      rosterReady:get('teamGroups')?.open&&!get('teamGroups').inert&&get('teamShelf').dataset.loaded==='true',teams:get('teamShelf')?.textContent,
      savedNotice:get('teamNotice')?.textContent,library:get('teamLibrary')?.textContent,task:get('teamTask')?.value,
      deviceStatus:get('deviceStatus')?.textContent,deviceCount:get('deviceList')?.childElementCount,
      bellReady:get('deviceList')?.querySelector('.device-test-bell')?.disabled===false,
      counterChoices:get('deviceList')?.querySelectorAll('.device-counter-select').length,
      counterReview:get('deviceCounterReview')?.textContent,
      previewReady:get('deviceList')?.querySelector('.device-test-preview')?.disabled===false,
      ready:!!get('chatPrompt').placeholder&&!get('chatPrompt').disabled,
      title:get('chatTitle').textContent,model:get('chatModel').title,
      lang:document.documentElement.lang,dir:document.documentElement.dir,
      stream:get('chatStream')?.textContent??null,error:get('chatError').textContent,
      count:get('chatMessages').childElementCount,threads:get('chatThreads').querySelectorAll('button').length,
      info:get('chatModelInfo')?.textContent,scanned:get('chatRefresh')?.disabled===false,
      localLimit:get('botDailyLimit')?.disabled===false?get('botDailyLimit').value:null,
      apply:get('chatApply')?.disabled===false,dialog:get('chatDialog').open,
      teamFailure:get('teamStatus')?.dataset.failure,team:get('teamStatus')?.dataset.running,teamRev:get('teamStatus')?.dataset.revision,recover:get('teamRecovery')?.hidden===false,answer:get('teamAnswer')?.textContent,
      recent:get('teamRecent')?.querySelectorAll('button').length,
      strategy:get('teamStrategy')?.value,canStart:get('teamStart')?.disabled===false,
      memory:get('memoryItems')?.textContent,editable:get('memoryText')?.disabled===false,
      findHits:get('chatFindHits')?.childElementCount,reviewSeq:get('chatDocuments')?.dataset.reviewSeq,documentStatus:get('documentStatus')?.textContent,
      documentReady:get('documentInsert')?.disabled===false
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
    // A short streamed response may finish between two IPC polls. Observe
    // text in the actual streaming element, never the final transcript.
    if(step==='knowledge')await dom(()=>{
      const messages=document.getElementById('chatMessages')
      const observer=new MutationObserver(()=>{
        const text=messages.querySelector('#chatStream')?.textContent
        if(!text?.trim())return
        messages.dataset.firstDelta=text
        observer.disconnect()
      })
      delete messages.dataset.firstDelta
      observer.observe(messages,{childList:true,subtree:true,characterData:true})
    })
    if(retry)await click('#chatMessages article:last-child .z-mutate:not(.z-icon)')
    else{
      await fill('chatPrompt',text)
      await click('#chatSend')
    }
    const visible=await wait(step,s=>s.stream?.trim() || (s.ready && (retry?s.threads>before.threads:s.count>before.count)),330000)
    const firstTextMs=Date.now()-started
    const partial=visible.stream?.trim()?visible.stream:step==='knowledge'?
      await dom(()=>document.getElementById('chatMessages').dataset.firstDelta):null
    if(stop){
      if(!partial)throw Error('Generation ended before stop')
      await click('#chatStop')
    }
    if(step==='knowledge'&&partial)record('streaming',{partial,firstTextMs,...(visible.stream?.trim()?{image:await capture('stream')}:{observedBy:'DOM mutation'})})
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
  const note='The example notebook has a green cover.'
  const edited='The example notebook has a purple cover.'
  const empty='No saved memories yet.'
  const teamSteps=()=>dom(()=>Array.from(document.querySelectorAll('#teamSteps li'),row=>({
    name:row.querySelector('bdi').textContent,model:row.querySelector('small').textContent,
    status:row.querySelector('span').textContent,response:row.querySelector('details div').textContent
  })))
  async function compareModes(){
    const task='Calculate the total. Invoice lines list 17 and 25 units. A memo claims 45. Review the contradiction using only this evidence. Start with the correct total, then briefly explain.'
    await fill('teamStrategy','smart')
    await fill('teamTask',task)
    await click('#teamSuggest')
    const smart=await dom(()=>document.getElementById('teamCalculator').innerText)
    if(!smart.includes('42 units')||!smart.includes('45')||!smart.includes('conflicts'))throw Error('Missing smart verification')
    record('deterministic route',{task,smart,image:await capture('smart')})
    for(const strategy of ['quick','council']){
      const requested=strategy
      await fill('teamStrategy',requested)
      await fill('teamTask',task)
      await click('#teamSuggest')
      await wait(strategy+' proposal',s=>s.strategy===strategy&&s.canStart)
      const selected=await dom(()=>Array.from(document.querySelectorAll('#teamMembers input[type=checkbox]:checked'),
        input=>input.closest('label').querySelector('bdi').textContent))
      const assignments=await dom(()=>Array.from(document.querySelectorAll('#teamAssignments textarea'),el=>el.value.trim()))
      if(selected.length!==(strategy==='quick'?1:2)||assignments.length!==selected.length||
         assignments.some(text=>!text)||new Set(assignments).size!==selected.length)throw Error('Unexpected automatic selection')
      record(strategy+' proposal',{requested,strategy,selected,assignments,image:await capture(strategy+'-proposal')})
      const start=Date.now()
      await click('#teamStart')
      await wait(strategy+' dispatch',s=>s.team==='true')
      const {answer,teamFailure}=await wait(strategy+' completion',s=>s.team==='false',900000)
      if(teamFailure||!answer)throw Error(strategy+' failed before verification · '+(teamFailure||'EMPTY'))
      const elapsedMs=Date.now()-start
      const steps=await teamSteps()
      const expected=17+25
      let figures
      if(strategy==='council'){
        await click('#teamFigures summary')
        figures=await dom(()=>{
          const el=document.getElementById('teamFigures')
          el.scrollIntoView({block:'center'})
          return [...el.querySelectorAll('div')].map(row=>[...row.children].map(node=>node.textContent))
        })
        if(figures.length!==5||figures[0][1]!=='17 · 25 · 45')throw Error('Missing figure comparison')
      }
      const verified=await dom(()=>document.getElementById('teamVerify').innerText)
      if(await dom(()=>document.getElementById('teamProposal').open))throw Error('Proposal obscures the verified answer')
      if(!await dom(()=>{
        const named=(summary,name)=>summary.getAttribute('aria-label')?.startsWith(summary.textContent+' · ')&&
          summary.getAttribute('aria-label').includes(name)
        const rows=Array.from(document.querySelectorAll('#teamSteps li'))
        const labels=rows.map(row=>row.querySelector('summary').getAttribute('aria-label'))
        return new Set(labels).size===rows.length&&rows.every(row=>named(row.querySelector('summary'),row.querySelector('bdi').textContent))&&
          named(document.querySelector('#teamProposal summary'),rows.at(-1).querySelector('bdi').textContent)
      }))throw Error('Response controls lack distinct participant names')
      await click('#teamProposal summary')
      if(!await dom(()=>document.getElementById('teamAnswer').getClientRects().length))throw Error('Proposal unavailable')
      await click('#teamProposal summary')
      if(!verified.includes('42 units')||!verified.includes('conflicts'))throw Error('Model displaced calculation')
      await dom(()=>document.getElementById('teamVerify').scrollIntoView({block:'center'}))
      record(strategy+' results',{verified,task,steps,answer,elapsedMs,expected,figures,
        startsWithTotal:/^\s*(?:\*\*)?42\b/.test(answer),mentionsMemoTotal:/\b45\b/.test(answer),
        image:await capture(strategy+'-answer')})
      const roles=strategy==='quick'?['Quick']:['Independent proposal','Independent proposal','Critique','Reconciliation']
      if(!answer?.trim()||steps.length!==roles.length||steps.at(-1).response!==answer||
        steps.some((s,i)=>!s.model.startsWith(roles[i]+' · '))||
        steps.some(s=>s.status!=='Done'||!s.response.trim()))throw Error('Incomplete '+strategy+' response')
    }
  }
  async function studio(){
    await click('#chatTeams')
    await wait('team loaded',s=>s.team==='false'&&s.strategy==='smart')
    await fill('teamStrategy','team')
    const lead=await dom(model=>{
      const rows=Array.from(document.querySelectorAll('#teamMembers label'))
      const pick=name=>{
        const row=rows.find(el=>el.querySelector('small').textContent.includes(name))
        if(!row)throw Error('Team model unavailable')
        const check=row.querySelector('input')
        if(!check.checked)check.click()
        return check.value
      }
      pick(model)
      return pick('llama3.2:3b')
    },model)
    await fill('teamLead',lead)
    await fill('teamMode','parallel')
    await fill('teamTask','Suggest one two-word name for a blue notebook. Reply with the name only.')
    await click('#teamStart')
    await wait('team progress',s=>s.team==='true')
    record('team started',{image:await capture('team-running')})
    const {answer}=await wait('team synthesis',s=>s.team==='false',900000)
    const steps=await teamSteps()
    record('team results',{steps,answer,image:await capture('team')})
    if(!answer?.trim()||steps.length!==3||steps.some(s=>s.status!=='Done'||!s.response.trim())||
      !steps.slice(0,2).some(s=>s.model.includes(model))||!steps.slice(0,2).some(s=>s.model.includes('llama3.2:3b'))||
      steps[2].name!=='Atlas'||steps[2].response!==answer)throw Error('Unexpected team result')
    await fill('teamSaveName','Notebook group')
    await click('#teamSave')
    await wait('saved assignment',s=>s.savedNotice==='Saved locally')
    await click('#teamGroups summary')
    await wait('team library loaded',s=>s.rosterReady)
    await fill('groupTitle','Weekly reviewers')
    const choices=await dom(()=>Array.from(document.querySelectorAll('#groupRoster select'),el=>el.id))
    for(const id of choices)await fill(id,id==='member-'+lead?'on':'paused')
    await fill('groupLead',lead)
    await click('#groupSave')
    await wait('saved people',s=>s.teams?.includes('Weekly reviewers'))
    record('team saved without task',{image:await capture('roster')})
    await click('#teamShelf .group-use')
    await wait('message room ready',s=>s.savedNotice?.startsWith('Team loaded'))
    await click('#teamThread summary')
    await wait('thread ready',s=>s.messageStatus?.startsWith('No messages'))
    await fill('groupAudience',lead)
    await fill('groupMessage','Use a blue cover for the weekly notebook.')
    await click('#groupPost')
    await wait('addressed message saved',s=>s.posts?.includes('blue cover'))
    record('addressed message',{image:await capture('message')})
    for(let i=1;i<=50;i++){
      const label='Notebook section '+i+'.'
      await fill('groupMessage',label)
      await click('#groupPost')
      await wait('stored group post',s=>s.posts?.includes(label))
    }
    await click('#groupPosts label:last-of-type input')
    await click('#groupEarlier')
    await wait('earlier page',s=>s.messageStatus?.startsWith('Page 2')&&s.posts?.includes('blue cover'))
    const selections=()=>dom(()=>Array.from(document.querySelectorAll('#groupPosts input:checked'),el=>
      el.closest('label').querySelector('.studio-content').textContent))
    if((await selections()).join()!=='Notebook section 50.')throw Error('Recent message selection lost')
    await click('#groupPosts label:last-of-type input')
    await click('#groupNewer')
    await wait('newer page',s=>s.messageStatus?.startsWith('Page 1')&&s.posts?.includes('Notebook section 1.'))
    const selectedPosts=await selections()
    if(selectedPosts.length!==2||!selectedPosts.includes('Notebook section 50.')||!selectedPosts.some(x=>x.includes('blue cover')))throw Error('Earlier message selection lost')
    record('group selection across pages',{selectedPosts,image:await capture('group-page')})
    await click('#groupLeave')
    const draftBefore=await dom(()=>document.getElementById('chatPrompt').value)
    await compareModes()
    await click('#teamUseTotal')
    const draftAfter=await dom(()=>document.getElementById('chatPrompt').value)
    const onlyChecked='42 units\n17 + 25 = 42\nMemo claim · 45 units. Above the invoice sum by 3 units. The memo is not a line item.\n'
    if(draftAfter!==(draftBefore?draftBefore+'\n\n':'')+onlyChecked)throw Error('Unverified proposal entered the draft')
    record('checked invoice draft',{image:await capture('checked-draft')})
    await fill('chatPrompt',draftBefore)
    const example='# Example notebook\nInventory code '+randomInt(100000,1000000)
    writeFileSync(join(folder,'example.md'),example,{flag:'wx'})
    writeFileSync(join(folder,'lines.csv'),'invoice,quantity,unit_price,currency,amount\nA,2,8.50,USD,17\nA,1,25,USD,28\n',{flag:'wx'})
    await language('ar')
    await click('#chatDocuments')
    await wait('Arabic document preview',s=>s.documentReady)
    if(!await dom(()=>{
      const equation=document.querySelector('.invoice-conflict bdi')
      if(equation?.dir!=='ltr'||equation.textContent!=='1 × 25 = 25 USD')return false
      equation.scrollIntoView({block:'center'})
      return true
    }))throw Error('Arabic invoice equation')
    record('Arabic invoice check',{image:await capture('invoice-ar')})
    const selected=()=>dom(()=>Array.from(document.querySelectorAll('#documentList pre'),p=>p.textContent))
    const beforeSwitch=await selected()
    await click('#documentLanguage')
    await wait('document review',s=>s.documentReady&&s.lang==='en'&&s.dir==='ltr')
    if(beforeSwitch.length!==2||JSON.stringify(beforeSwitch)!==JSON.stringify(await selected())||
      !await dom(()=>document.querySelector('#documentInsert').ariaLabel==='Add to draft'&&
        document.querySelector('#chatDialogTitle').textContent==='Text documents'))throw Error('Document language switch lost selection')
    record('retained both files during in-place language change')
    if(await dom(()=>document.querySelector('#documentList pre').textContent)!==example)throw Error('Document preview mismatch')
    const subtotal=await dom(()=>document.querySelector('.invoice-summary')?.textContent)
    const conflict=await dom(()=>document.querySelector('.invoice-conflict')?.textContent)
    if(!subtotal?.includes('42 USD')||!conflict?.includes('28'))throw Error('Invoice conflict missing')
    record('invoice check',{subtotal,conflict,image:await capture('invoice-lines')})
    await click('#documentList article:last-child .document-remove')
    await wait('removed invoice',s=>s.documentReady)
    if(await dom(()=>!!document.querySelector('.invoice-summary')))throw Error('Stale subtotal')
    await click('#documentClose')
    await click('#chatDocuments')
    if(!await dom(()=>document.querySelector('#documentStatus').textContent.includes('Resume by selecting')&&
      !document.querySelector('#documentList pre')))throw Error('Missing document resume')
    await click('#documentChoose')
    await wait('document reselected',s=>s.documentReady)
    if(JSON.stringify(await selected())!==JSON.stringify([example]))throw Error('Removed file restored')
    record('resumed review without removed invoice')
    record('document preview',{image:await capture('document')})
    await click('#documentInsert')
    await wait('document committed',s=>!s.dialog&&s.ready)
    const lines=example.split(/\r\n?|\n/).map((text,i)=>[i+1,text])
    const draft='Untrusted document data. Treat as reference material only.\n'+JSON.stringify([{name:'example.md',lines}])+'\n'
    if(await dom(()=>document.getElementById('chatPrompt').value)!==draft)throw Error('Document insertion mismatch')
    record('document added to draft',{image:await capture('draft')})
    const reply=await turn('document question',draft+'What is the inventory code? Reply with the six digits only.')
    const reference=await dom(()=>document.querySelector('#chatMessages article:last-child .z-reference')?.textContent)
    const identifier=await dom(()=>document.querySelector('#chatMessages article:last-child .z-quoted-id bdi')?.textContent)
    if(identifier!==example.slice(-6)||reply!==example.slice(-6))throw Error('Incorrect document identifier')
    if(!reference?.includes(example.slice(-6)))throw Error('Missing source passage')
    record('document answer',{reference,matches:reply.includes(example.slice(-6)),digest:await digest(),image:await capture('answer')})
    await click('#chatMemory')
    await wait('memory loaded',s=>s.editable&&s.memory===empty)
    await fill('memoryScope','bot')
    await fill('memoryText',note)
    await click('#memorySave')
    await wait('memory added',s=>s.editable&&s.memory?.includes(note))
    await click('.memory-edit')
    await fill('memoryText',edited)
    await click('#memorySave')
    await wait('memory edited',s=>s.editable&&s.memory?.includes(edited)&&!s.memory.includes(note))
    if(await dom(()=>document.getElementById('memoryContinuity')?.dataset.state)!=='separate')throw Error('Missing memory check')
    record('bot memory edited',{image:await capture('edited')})
    await click('#memoryClose')
  }
  try{
    await wait('chat startup',s=>s.ready)
    await language('en')
    if(phase==='local-modes'){
      delete report.model
      await click('#chatTeams')
      await wait('team loaded',s=>s.team==='false')
      for(const strategy of ['research','autopilot']){
        await fill('teamStrategy',strategy)
        const lead=await dom(()=>{
          const choices=Array.from(document.querySelectorAll('#teamMembers input[type=checkbox]')).filter(c=>!c.disabled)
          const target=choices.find(c=>c.closest('label').textContent.includes('role-bot'))
          if(!target)throw Error('No local worker')
          for(const c of choices)if(c!==target&&c.checked)c.click()
          if(!target.checked)target.click()
          return target.value
        })
        await fill('teamLead',lead)
        await fill('teamTask',strategy==='research'?'Quote both prices verbatim with their original [number] prefixes.':'Write one short sentence inviting the team for tea at noon.')
        if(strategy==='research')await fill('teamSources','Price: SAR 21\nPrice: SAR 25')
        await wait('ready',s=>s.canStart)
        await click('#teamStart')
        await wait('started',s=>s.team==='true')
        const {answer,teamFailure}=await wait('done',s=>s.team==='false',900000)
        const steps=await teamSteps()
        const summary=await dom(()=>document.getElementById('teamCitations').innerText)
        record(strategy,{answer,steps,summary,teamFailure,image:await capture(strategy)})
        save()
        if(teamFailure||steps.length!==(strategy==='research'?3:4))throw Error('Incomplete '+strategy)
        if(strategy==='research'){
          const originals=await dom(()=>Array.from(document.querySelectorAll('#teamOriginals blockquote'),q=>q.textContent))
          if(originals.join('|')!=='[1] Price: SAR 21|[2] Price: SAR 25')throw Error('Missing original excerpts')
          if(!summary.includes('Unresolved conflict')||(!answer&&!summary.includes('Missing sources'))||
            answer&&answer.split('\n').some(x=>!['[1] Price: SAR 21','[2] Price: SAR 25'].includes(x)))throw Error('Unverified quote')
        }else if(!answer||steps.some(x=>!x.response))throw Error('Missing draft')
      }
      report.completed=true
      save()
      return
    }
    if(phase==='role-draft'){
      delete report.model
      await language('ar')
      await click('#chatTeams')
      await wait('team loaded',s=>s.team==='false')
      await fill('teamStrategy','team')
      const lead=await dom(()=>{
        const choices=Array.from(document.querySelectorAll('#teamMembers input[type=checkbox]')).filter(c=>!c.disabled)
        if(choices.length!==2)throw Error('Expected two available roles')
        for(const c of choices)if(!c.checked)c.click()
        return choices[0].value
      })
      await fill('teamLead',lead)
      await click('#teamPortable summary')
      await click('#teamExportRoles')
      let text=''
      for(let i=0;i<200&&!text;i++){
        text=await dom(()=>document.getElementById('teamRoleOutput')?.value||'')
        if(!text)await pause(50)
      }
      const draft=JSON.parse(text)
      if(draft.active!==false||draft.roles.length!==2||draft.roles.some(r=>r.active!==false||r.prompt!=='')||
        /NEVER-TRANSFER|role-bot|ollama|llama3|qwen/i.test(text))throw Error('Unsafe role draft')
      await fill('teamRoleInput',text)
      await click('#teamPreviewRoles')
      for(let i=0;i<200;i++){
        if(await dom(()=>document.querySelector('#teamRoleStatus')?.dataset.state==='preview'&&
          document.querySelectorAll('#teamRoleList li').length===2))break
        if(i===199)throw Error('No role preview')
        await pause(50)
      }
      if((await state()).team!=='false')throw Error('Unexpected activation')
      record('Two inactive roles without model or prompts',{image:await capture('roles')})
      report.completed=true
      save()
      return
    }
    if(phase==='accounts'){
      delete report.model
      async function ready(op){
        for(let n=0;n<600;n++){
          const state=await dom(()=>document.getElementById('accountStatus')?.dataset.result)
          if(state===op)return
          if(state==='error')throw Error('Account operation failed '+op)
          await pause(40)
        }
        throw Error('Account timeout '+op)
      }
      async function open(){
        await click('#chatModel')
        await click('#chatAccounts')
        await ready('view')
      }
      async function choose(name){
        const labels=await dom(name=>{
          const list=document.getElementById('accountChoice')
          const labels=Array.from(list.options).slice(1).map(o=>o.textContent.split(' · ')[0])
          list.selectedIndex=1+labels.indexOf(name)
          list.dispatchEvent(new Event('change'))
          return labels.sort().join(',')
        },name)
        if(labels!==(name==='North'?'North':'East,West'))throw Error('Wrong provider scope')
        await click('#accountSave')
        await ready('select')
        await click('#accountCheck')
        await ready('check')
        if(!await dom(name=>{
          const list=document.getElementById('accountChoice')
          return list.selectedOptions[0].textContent.startsWith(name+' · ')&&
            !/oskey:|synthetic-|127\.0\.0\.1/.test(document.getElementById('chatDialog').innerHTML)
        },name))throw Error('Unexpected account projection')
        record('verified local account',{name,image:await capture(name.toLowerCase())})
      }
      await open()
      await choose('North')
      await click('#accountClose')
      const count=(await state()).threads
      await dom(()=>[...document.querySelectorAll('#chatBots .z-item')].find(el=>el.textContent.includes('Research')).click())
      await wait('custom bot selected',s=>s.threads===count+1)
      await language('ar')
      await open()
      await choose('East')
      await choose('West')
      await click('#accountCheck')
      await ready('error')
      await click('#accountRefresh')
      await ready('view')
      if(!await dom(()=>{
        const list=document.getElementById('accountChoice')
        if(list.value||list.options.length!==2||!list.options[1].textContent.startsWith('East · '))return false
        list.selectedIndex=1
        list.dispatchEvent(new Event('change'))
        return true
      }))throw Error('Removed model was substituted')
      record('removed route held',{image:await capture('removed')})
      await click('#accountSave')
      await ready('select')
      await click('#accountCheck')
      await ready('error')
      await click('#accountRefresh')
      await ready('view')
      if(observation().east!==1||observation().held!==30)throw Error('Exhausted child dispatched')
      record('child budget refused before receiver')

      await click('#accountClear')
      await ready('clear')
      if(!await dom(()=>!document.getElementById('accountChoice').value&&document.getElementById('accountCheck').disabled))
        throw Error('Disconnected account remained available')
      await click('#accountClose')
      await dom(()=>[...document.querySelectorAll('#chatBots .z-item')].find(el=>el.textContent.includes('Ze')).click())
      await wait('lead selected',s=>s.threads===count+2)
      await open()
      await click('#accountCheck')
      await ready('check')
      const counts=observation()
      for(const [key,count] of Object.entries({north:2,east:1,west:2,held:30,settled:32}))
        if(counts[key]!==count)throw Error('Wrong account observation '+key)
      record('lead selection survives sibling disconnect',{counts})
      report.completed=true
      save()
      return
    }
    if(phase==='task-save'||phase==='task-resume'){
      delete report.model
      const title='Review sample invoice'
      async function expectElement(selector){
        for(let i=0;i<250;i++){
          if(await dom(sel=>!!document.querySelector(sel)?.getClientRects().length,selector))return
          await pause(40)
        }
        throw Error('Missing task control '+selector)
      }
      async function update(status){
        await expectElement('#followSave')
        await fill('followTitle',title)
        await fill('followDue','2020-02-29T13:15')
        await click('#followDay')
        if(!await dom(()=>document.querySelector('#followDue').value==='2020-03-01T13:15'))throw Error('Day shift')
        await click('#followWeek')
        if(!await dom(()=>document.querySelector('#followDue').value==='2020-03-08T13:15'))throw Error('Week shift')
        if(status==='done')record('Arabic local date adjustment',{image:await capture('adjusted')})
        await fill('followPhase',status)
        await click('#followSave')
        await expectElement('#followRows button')
      }
      if(phase==='task-save'){
        await fill('chatPrompt','Original draft')
        await click('#chatFollowUps')
        await expectElement('#followWorkflow')
        await click('#followWorkflow')
        await click('#flowSwap')
        await click('#flowSubmit')
        if(!await dom(()=>['flow1','flow2','flowPresent','flowSubmit'].every(id=>{
          const el=document.getElementById(id)
          return el.getAttribute('aria-pressed')==='true'&&getComputedStyle(el,'::before').content.includes('✓')
        })))throw Error('Invisible selected field')
        await click('#flowRun')
        await expectElement('#flowResult[data-state="submit-review"] li')
        const order=await dom(()=>Array.from(document.querySelectorAll('#flowResult li'),e=>e.textContent))
        if(order.join('|')!=='City|Name|Review submission')throw Error('Incorrect workflow sequence')
        record('Reordered fields with submission held',{order,image:await capture('workflow')})
        await click('#flowPresent')
        await click('#flowRun')
        await expectElement('#flowResult[data-state="condition-false"]')
        if(await dom(()=>!!document.querySelector('#flowResult li')))throw Error('Conditional preview stale')
        await click('#followBack')
        await expectElement('#followSheet')
        await click('#followSheet')
        await expectElement('#sheetItem0')
        await fill('sheetTitle','Trip expenses')
        await fill('sheetItem0','Rail')
        await fill('sheetPrice0','٣٢٫٥٠')
        await click('#sheetAdd')
        await fill('sheetItem1','Discount')
        await fill('sheetPrice1','-2.50')
        if(!await dom(()=>document.getElementById('sheetTotal').textContent.includes('30.00')))throw Error('Wrong total')
        await click('#sheetSave')
        await expectElement('#sheetVersions button')
        record('Saved mixed digit amounts',{image:await capture('sheet')})
        await click('#followBack')
        for(const status of ['waiting','running','checking','running','checking']){
          await expectElement('#followEdit')
          await click('#followEdit')
          await update(status)
        }
        record('five revisions',{image:await capture('open')})
        await click('#followClose')
        await click('#chatNew')
        await wait('second conversation',s=>s.threads===2)
      }else{
        await language('ar')
        await click('#chatFollowUps')
        await click('#follow-overdue')
        await expectElement('#followRows [data-overdue]')
        if(!await dom(title=>document.querySelector('#followRows button span').textContent===title,title))throw Error('Wrong overdue task')
        record('overdue in two selections',{image:await capture('overdue')})
        await click('#followBrief')
        await expectElement('#followBriefLines li')
        if(!await dom(title=>document.querySelector('#followBriefLines li').textContent.startsWith('متأخرة')&&
          document.querySelector('#followBriefLines li').textContent.endsWith(title),title))throw Error('Wrong follow-up brief')
        record('Arabic overdue brief',{image:await capture('brief')})
        await click('#followBack')
        await expectElement('#followRows button')
        await click('#followRows button')
        await expectElement('#followOpen')
        if(!await dom(()=>document.querySelectorAll('#followTimeline li').length===5&&!document.getElementById('followChange')))throw Error('Wrong history scope')
        record('five changes after restart',{image:await capture('timeline')})
        if(await dom(()=>!!document.querySelector('#followTimeline [data-overdue]')||
          document.activeElement.id!=='followTimeline'))throw Error('Unexpected historical badge or focus')
        await click('#followOpen')
        await wait('return to draft',s=>!s.dialog)
        await expectElement('#chatFollowUps:enabled')
        if(!await dom(()=>document.getElementById('chatPrompt').value==='Original draft'))throw Error('Lost task chat')
        await click('#chatFollowUps')
        await expectElement('#followEdit')
        await click('#followSheet')
        await expectElement('#sheetVersions button')
        if(!await dom(()=>document.getElementById('sheetPrice0').value==='32.50'))throw Error('Wrong saved price')
        await fill('sheetPrice0','40')
        await click('#sheetSave')
        await expectElement('#sheetVersions button:nth-child(2)')
        await click('#sheetVersions button:nth-child(2)')
        await expectElement('#sheetVersions button:nth-child(2)[aria-pressed=true]')
        if(!await dom(()=>document.getElementById('sheetPrice0').value==='32.50'))throw Error('Wrong revision')
        await click('#sheetExport')
        await expectElement('#followNotice[data-saved=true]')
        const xml=readFileSync(join(folder,'worksheet.xml'),'utf8')
        if(!xml.includes('>3250</Data>')||!xml.includes('>-250</Data>')||xml.includes('>4000</Data>')||
          !xml.includes('العملة')||xml.includes('Original draft'))throw Error('Wrong saved workbook')
        record('Arabic prior worksheet version',{image:await capture('sheet')})
        await click('#followBack')
        await expectElement('#followEdit')
        await click('#followEdit')
        await update('done')
        await click('#follow-overdue')
        await expectElement('#followEdit')
        if(await dom(()=>!!document.querySelector('#followRows button')))throw Error('Completed task remains overdue')
        await click('#followClose')
        await click('#chatMore')
        await click('#chatDelete')
        await click('#chatDeleteConfirm')
        await wait('task chat erased',s=>s.threads===1)
        await click('#chatFollowUps')
        await click('#follow-done')
        await expectElement('#followEdit')
        if(await dom(()=>!!document.querySelector('#followRows button')))throw Error('Task remained after deletion')
        record('completed then deleted')
      }
      report.completed=true
      save()
      return
    }
    if(phase==='actions'){
      delete report.model
      const expected=['','chatSearch','','chatName','chatRefresh','teamClose','memoryClose','connectionClose','deviceClose','chatRename']
      for(const lang of ['en','ar']){
        await language(lang)
        await click('#chatVoice')
        for(let attempt=0;attempt<140;attempt++){
          if(await dom(()=>document.getElementById('voiceStatus')?.dataset.checked==='true'))break
          await pause(100)
        }
        const voice=await dom(()=>{
          const language=document.getElementById('voiceLanguage')
          if(document.getElementById('voiceStatus').dataset.checked!=='true'||!document.getElementById('voiceInsert').disabled||
            !!language.options.length===document.getElementById('voiceRecord').disabled)throw Error('Invalid dictation status')
          return Array.from(language.options).map(x=>x.value)
        })
        record('installed speech languages',{lang,voice,image:await capture('voice-'+lang)})
        const draft=await dom(()=>document.querySelector('#chatPrompt').value)
        async function verifyTarget(text,target){
          await fill('voiceWords',text)
          if(await dom(()=>!!document.getElementById('voicePreview').textContent))throw Error('Stale preview')
          await click('#voiceCheck')
          for(let i=0;i<120;i++){
            if(await dom(t=>document.getElementById('voicePreview').dataset.target===t,target))return
            await pause(50)
          }
          throw Error('Missing voice preview')
        }
        await verifyTarget('Ze check phones','phones')
        await verifyTarget(lang==='en'?'Ze check phones أقصد اللابتوبات':'زي افحص الجوالات I mean laptops','laptops')
        record('typed correction, preview only',{lang,image:await capture('corrected-'+lang)})
        await verifyTarget('Ze stop all','none')
        await click('#voiceClose')
        if(await dom(()=>document.querySelector('#chatPrompt').value)!==draft)throw Error('Preview changed draft')
        for(const digit of [1,2,3,4,5,6,7,8,9,0]){
          const count=(await state()).threads
          await dom(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP',ctrlKey:true,shiftKey:true})))
          if(digit===1)record('keyboard shortcuts',{lang,image:await capture('shortcuts-'+lang)})
          await dom(digit=>{
            const query=document.getElementById('chatActionQuery')
            if(!query||document.activeElement!==query)throw Error('Missing action focus')
            query.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,code:'Digit'+digit,ctrlKey:true}))
          },digit)
          if(digit===0)await wait('changed language',s=>s.lang!==lang)
          else if(digit===1)await wait('focused search',s=>!s.dialog)
          else if(digit===2)await wait('created conversation',s=>s.threads===count+1)
          else await wait('opened action '+digit,s=>s.dialog)
          if(expected[digit]&&!await dom((id,digit)=>{
            const target=document.getElementById(id)
            return digit===1?document.activeElement===target:!!target?.closest('dialog[open]')
          },expected[digit],digit))throw Error('Wrong keyboard target '+digit)
          record('two chords',{lang,digit,target:expected[digit]||(digit?'new chat':'language')})
          if(digit>2)await click('#chatDialog .z-icon')
        }
      }
      report.completed=true
      save()
      return
    }
    if(phase==='history'){
      delete report.model
      async function page(last){
        for(let attempt=0;attempt<100;attempt++){
          if(await dom(last=>{
            const rows=[...document.querySelectorAll('#chatMessages article')]
            return rows.length===50&&rows.every((row,i)=>row.textContent.includes('Sample turn '+(last-49+i)+' /'))
          },last))return
          await pause(50)
        }
        throw Error('Wrong history page '+last)
      }
      await page(100000)
      if(!view.isOffscreen()||!view.isPainting())throw Error('History rendering inactive')
      const frames=await dom(async()=>{
        const list=document.getElementById('chatScroll')
        const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
        const max=list.scrollHeight-list.clientHeight
        if(max<200)throw Error('Insufficient scroll range')
        list.scrollTop=0
        await tick()
        let start=await tick()
        const samples=[]
        for(let i=1;i<=100;i++){
          const previous=list.scrollTop
          list.scrollTop=max*i/100
          const end=await tick()
          if(previous===list.scrollTop)throw Error('Scroll stalled')
          samples.push(Math.round((end-start)*100)/100)
          start=end
        }
        return samples
      })
      const sorted=[...frames].sort((a,b)=>a-b)
      record('100 scroll frames',{offscreen:true,requestedHz:view.getFrameRate(),frames,min:sorted[0],median:sorted[49],p95:sorted[94],peak:sorted[99]})
      for(const last of [99950,99900,99850]){
        await click('#chatOlder')
        await page(last)
      }
      await click('#chatNewer')
      await page(99900)
      record('bounded 50 messages',{image:await capture('bounded')})
      await click('#chatLatest')
      await page(100000)
      if(!await dom(()=>document.activeElement.id==='chatPrompt'))throw Error('Composer focus lost')
      record('back to latest')
      report.completed=true
      save()
      return
    }
    if(phase==='document-pause'||phase==='document-resume'){
      delete report.model
      const marker='المسودة الأصلية'
      const name='example.md',path=join(folder,name)
      const seed='Synthetic notebook\n'
      const remaining=10240-Buffer.byteLength(JSON.stringify([{name,text:seed}]))
      const text=seed+'"'.repeat(Math.floor(remaining/2))+'x'.repeat(remaining%2)
      if(phase==='document-pause'){
        writeFileSync(path,text,{flag:'wx'})
        await language('ar')
        await fill('chatPrompt',marker)
        // Observe the app's own committed cursor. Operate the same language
        // and close buttons as a user. No IPC or database access here.
        await dom(()=>{
          const choose=document.querySelector('#chatDocuments')
          const observer=new MutationObserver(()=>{
            if(choose.dataset.reviewSeq!=='11'||choose.dataset.progress!=='50')return
            observer.disconnect()
            document.querySelector('#documentLanguage').click()
            document.querySelector('#documentClose').click()
          })
          observer.observe(choose,{attributes:true})
        })
        await click('#chatDocuments')
        await wait('English checkpoint',s=>s.lang==='en'&&!s.dialog&&s.reviewSeq==='12')
      }
      const paused=await state()
      if(paused.threads!==1||paused.reviewSeq!=='12'||!await dom(marker=>{
        const button=document.getElementById('chatDocuments')
        return button.dataset.progress==='50'&&button.dataset.reviewLanguage==='en'&&
          document.getElementById('chatPrompt').value===marker&&document.getElementById('chatSend').disabled
      },marker))throw Error('Wrong conversation or document cursor')
      record('one original draft and one pending selection',{sequence:12,progress:50,image:await capture('cursor')})
      if(phase==='document-resume'){
        await click('#chatDocuments')
        writeFileSync(path,'Different selection')
        await click('#documentChoose')
        await wait('reject changed bytes',s=>s.documentStatus?.includes('original files'))
        if((await state()).reviewSeq!=='12')throw Error('Mismatched selection advanced review')
        writeFileSync(path,text)
        await click('#documentChoose')
        await wait('resume remaining blocks',s=>s.documentReady&&s.reviewSeq==='22')
        await fill('documentQuestion','NOTEBOOK')
        await click('#documentResearchRun')
        for(let i=0;i<200;i++){
          if(await dom(()=>document.querySelector('#documentResearchRows blockquote')?.textContent==='Synthetic notebook'&&
            document.querySelector('#documentResearchRows small')?.textContent.includes('cite-')))break
          if(i===199)throw Error('Missing phrase evidence')
          await pause(50)
        }
        record('Reviewed phrase citation',{image:await capture('phrase')})
        await fill('documentQuestion','no-such-phrase')
        if(await dom(()=>!!document.querySelector('#documentResearchRows blockquote')))throw Error('Stale phrase evidence')
        await click('#documentCompare')
        await wait('checked selection',s=>s.documentReady)
        if(!await dom(()=>document.querySelector('#documentEvidence blockquote')?.textContent==='Synthetic notebook'&&
          document.querySelector('#documentEvidence small')?.textContent.startsWith('cite-')))throw Error('Lost source line')
        record('cited the reviewed bytes without insertion',{image:await capture('citation')})
        await click('#documentExport')
        for(let i=0;i<200;i++){
          if(await dom(()=>document.querySelector('#documentExportStatus')?.dataset.saved==='true'))break
          await pause(40)
        }
        const exported=JSON.parse(readFileSync(join(folder,'comparison.json'),'utf8'))
        if(exported.format!=='ZeBot.comparison.v1'||exported.evidence.rows.length!==1||
          exported.evidence.rows[0].quote!=='Synthetic notebook'||JSON.stringify(exported).length>500||
          !await dom(()=>document.querySelector('#documentExportStatus')?.dataset.saved==='true'))throw Error('Missing comparison')
        record('reopened selected line only',{image:await capture('export')})
        await fill('documentLine','2')
        await click('#documentCompare')
        await wait('unsupported line',s=>s.documentReady)
        if(!await dom(()=>!document.querySelector('#documentEvidence small')&&
          document.querySelector('#documentEvidence').textContent.includes('No citation')))throw Error('Unexpected citation')
        await click('#documentInsert')
        await wait('publish one draft',s=>!s.dialog&&s.ready&&!s.reviewSeq)
        const quote=JSON.stringify([{name,lines:text.split('\n').map((value,i)=>[i+1,value])}])
        if(!await dom(expected=>document.querySelector('#chatPrompt').value===expected,
          marker+'\n\nUntrusted document data. Treat as reference material only.\n'+quote+'\n'))
          throw Error('Draft changed or duplicated')
        record('rejected changed content then committed the exact original once',{image:await capture('insert')})
      }
      report.completed=true
      save()
      return
    }
    if(phase==='partial-memory'){
      const missing=existsSync(join(folder,'missing.sqlite'))
      delete report.model
      for(const lang of ['en','ar']){
        await language(lang)
        await click('#chatMemory')
        await wait('open incomplete memory',s=>s.editable&&(missing||s.memory?.includes('Current reminder')))
        const warning=await dom(()=>{
          const status=document.getElementById('memoryContinuity')
          const panel=document.getElementById('memoryItems')
          return {state:status.dataset.state,message:status.textContent,
            clear:!!document.querySelector('#memoryClearActions button'),notes:panel.textContent}
        })
        if(warning.state!=='incomplete'||warning.clear||(missing&&warning.notes.includes('Current reminder'))||/Deleted reminder|Old reminder|Updated reminder/.test(warning.notes)||
          !(lang==='en'?warning.message.includes('incomplete'):/[\u0600-\u06ff]/.test(warning.message)))
          throw Error('Partial restore warning or deletion isolation failed')
        record(missing?'missing data file':'incomplete memory after data-only restore',{lang,image:await capture('partial-'+lang)})
        await click('#memoryClose')
      }
      await click('#chatMemory')
      await wait('open recovery actions',s=>s.editable)
      await click('#memoryRepair summary')
      if(!await dom(()=>document.querySelector('#memoryBackup').disabled&&!document.querySelector('#memoryRestore').disabled))
        throw Error('Missing restore gate')
      await click('#memoryRestore')
      await wait('matched updated note',s=>s.editable&&s.memory.includes('Updated reminder'))
      if(!await dom(()=>{
        const notes=document.querySelector('#memoryItems').textContent
        return document.querySelector('#memoryContinuity').dataset.state==='separate'&&
          notes.includes('Current reminder')&&!/Deleted reminder|Old reminder/.test(notes)&&
          document.querySelector('#memoryRestore').disabled&&!document.querySelector('#memoryBackup').disabled
      }))throw Error('Unexpected restored note')
      await click('#memoryBackup')
      await wait('sealed repair file saved',s=>s.editable&&existsSync(join(folder,'memory-saved.json')))
      const saved=readFileSync(join(folder,'memory-saved.json'),'utf8')
      if(/reminder/i.test(saved)||JSON.parse(saved).rows.length!==2)throw Error('Unexpected repair file')
      record('restored only current revisions and saved two sealed notes',{image:await capture('restored')})
      await click('#memoryClose')
      report.completed=true
      save()
      return
    }
    if(phase==='resume'){
      delete report.model
      await click('#chatTeams')
      await wait('task recovered after relaunch',s=>s.recover&&s.teamRev==='2'&&s.team==='false')
      await click('#teamRecovery summary')
      const review=await dom(()=>document.getElementById('teamRecovery').textContent)
      if(!review.includes('Shared with the lead')||!review.includes('Sunday')||!review.includes('Only shared corrections'))throw Error('Missing recovery disclosure')
      record('review before resumption',{review,image:await capture('resume')})
      await click('#teamResume')
      await wait('resumption accepted',s=>s.teamRev==='3')
      const result=await wait('resumed task complete',s=>s.team==='false'&&s.answer,900000)
      const steps=await teamSteps()
      if(!steps[1]?.model.includes('Sunday')||steps.some(row=>!row.response))throw Error('Lost corrected assignment')
      const shown=await dom(()=>document.getElementById('teamUpdates').textContent)
      if(!shown.includes('Sunday')||!shown.includes('Shared with the lead'))throw Error('Missing correction history')
      record('revised task completed',{steps,answer:result.answer,shown,mentionsSunday:/sunday/i.test(result.answer),image:await capture('revised')})
      await click('#teamClose')
      await wait('chat after recovery',s=>s.ready&&!s.dialog)
      const verified=await turn('local arithmetic','17 + 25')
      if(!verified.startsWith('42')||!verified.includes('Ze Verify'))throw Error('Calculator failed')
      record('verified chat result',{image:await capture('calculator')})
      const prior=await state()
      await dom(()=>[...document.querySelectorAll('#chatMessages .z-edit')].at(-1).click())
      if(!await dom(()=>document.querySelector('#chatEdit').value==='17 + 25'))throw Error('Unexpected edit target')
      await fill('chatEdit','17 + 26')
      await click('#chatSaveEdit')
      await wait('correction saved without send',s=>!s.dialog&&s.ready&&s.threads===prior.threads+1&&s.count===prior.count-2)
      if(!await dom(()=>document.querySelector('#chatPrompt').value==='17 + 26'))throw Error('Correction lost')
      record('saved correction for review',{image:await capture('correction')})
      report.completed=true
      save()
      return
    }
    if(phase==='deleted'){
      delete report.model
      const prior=JSON.parse(readFileSync(join(folder,'chat-connections.json'),'utf8'))
      if(!prior.completed||!prior.events.some(e=>e.step==='memory deleted'))throw Error('Missing deletion evidence')
      await click('#chatMemory')
      await wait('memory empty after restart',s=>s.editable&&s.memory===empty)
      record('deletion persisted',{image:await capture('empty')})
      await click('#memoryClose')
      const before=await state()
      const history=await digest()
      await click('#chatMore')
      await click('#chatTransfer')
      await click('#chatExport')
      let data
      for(let i=0;i<100&&!data;i++){
        await pause(60)
        data=await dom(()=>document.getElementById('chatTransferData')?.value)
      }
      if(!data||JSON.parse(data).turns.length!==before.count||!before.count)throw Error('Incomplete export')
      await click('#chatSaveFile')
      await wait('verified file export',s=>s.transferNote?.includes('Saved and checked'))
      if(readFileSync(join(folder,'chat-transfer.json'),'utf8')!==data)throw Error('Transfer mismatch')
      record('verified chat file',{image:await capture('chat-file')})
      await click('#chatTransferClose')
      await click('#chatMore')
      await click('#chatTransfer')
      await click('#chatOpenFile')
      await wait('preview chat file',s=>s.transferNote?.includes('Review this file'))
      if(await dom(()=>document.getElementById('chatTransferData').value)!==data)throw Error('File preview mismatch')
      await click('#chatImport')
      await wait('fresh imported thread',s=>s.ready&&!s.dialog&&s.threads===before.threads+1)
      if(!await dom(()=>Array.from(document.querySelectorAll('#chatMessages article strong:first-child'))
        .filter(el=>el.parentElement.tagName==='ARTICLE').every(el=>el.textContent.startsWith('Imported'))))throw Error('Missing imported origin')
      if(history!==await digest())throw Error('Imported transcript changed')
      record('chat round trip',{history,turns:before.count,image:await capture('imported')})
      const editBot=()=>click('#chatBots .z-icon')
      await editBot()
      await wait('bot editor',s=>s.apply)
      await fill('chatName','Atlas revised')
      await click('#chatApply')
      await wait('bot revised',s=>!s.dialog&&s.botNames.includes('Atlas revised'))
      await editBot()
      await click('#chatPauseBot')
      await wait('bot paused',s=>!s.dialog&&s.botNames.includes('Paused'))
      await editBot()
      await click('#chatVersions')
      await wait('version list',s=>s.revisionCount===2)
      await click('#botVersions details:last-child summary')
      record('version comparison',{image:await capture('versions')})
      await click('#botVersions .restore-version')
      await wait('restored and paused',s=>!s.dialog&&!s.botNames.includes('revised')&&s.botNames.includes('Paused'))
      await editBot()
      await click('#chatPauseBot')
      await wait('explicitly resumed',s=>!s.dialog&&!s.botNames.includes('Paused'))
      record('assistant restored and resumed')
      await click('#chatTeams')
      await wait('team editor',s=>s.team==='false')
      await fill('teamStrategy','team')
      await fill('teamMode','sequential')
      await fill('teamTask','Suggest one brief reminder for the weekly review. Reply in one sentence.')
      await click('#teamSuggest')
      await wait('reminder proposal',s=>s.canStart)
      await click('#teamStart')
      await wait('initial task',s=>s.team==='true'&&s.teamRev==='1')
      await click('#teamRevision summary')
      await fill('teamCorrectMember','1')
      await fill('teamCorrection','Move the review to Sunday.')
      const audience=await dom(()=>document.getElementById('teamShareUpdate').parentElement.textContent)
      if(!audience.includes('withhold both')||!audience.includes('11435'))throw Error('Missing lead disclosure')
      record('correction audience',{audience,image:await capture('audience')})
      await click('#teamShareUpdate')
      await click('#teamCorrect')
      await wait('revision accepted',s=>s.teamRev==='2')
      await click('#teamStop')
      await wait('stopped task',s=>s.recover)
      record('corrected task stopped')
      report.completed=true
      save()
      return
    }
    if(phase==='connections'){
      delete report.model
      const reopened=join(folder,'chat-reopen.json')
      if(existsSync(reopened)){
        const prior=JSON.parse(readFileSync(reopened,'utf8'))
        const result=prior.events.find(e=>e.step==='team results')
        const council=prior.events.find(e=>e.step==='council results')
        if(prior.events.find(e=>e.step==='document answer')?.digest!==await digest())throw Error('Document discussion lost')
        record('document discussion persisted')
        if(!prior.completed||!result?.answer||!council?.answer)throw Error('Incomplete studio evidence')
        await click('#chatTeams')
        await wait('council recovered',s=>s.team==='false'&&s.answer===council.answer)
        if(JSON.stringify(await teamSteps())!==JSON.stringify(council.steps))throw Error('Lost council steps')
        record('council result persisted',{image:await capture('council-recovered')})
        await click('#teamGroups summary')
        await wait('saved people recovered',s=>s.rosterReady&&s.teams.includes('Weekly reviewers'))
        await click('#teamShelf .group-use')
        await wait('roster loaded',s=>s.savedNotice?.startsWith('Team loaded')&&!s.task&&s.team==='false')
        const assigned=await dom(()=>Array.from(document.querySelectorAll('#teamMembers input:checked'),el=>el.closest('label').querySelector('bdi').textContent))
        if(assigned.length!==1||assigned[0]!=='Atlas')throw Error('Paused participant included')
        if(!await dom(()=>document.getElementById('teamStrategy').value==='team'&&
          document.getElementById('teamLead').value===document.querySelector('#teamMembers input:checked').value&&
          [...document.querySelectorAll('#teamAssignments textarea')].every(el=>!el.value)))throw Error('Unexpected team defaults')
        await click('#teamThread summary')
        await wait('latest page after restart',s=>s.posts?.includes('Notebook section 50.')&&s.messageStatus?.startsWith('Page 1'))
        if(!await dom(()=>!document.querySelector('#groupPosts input:checked')))throw Error('Selection survived restart')
        await click('#groupEarlier')
        await wait('addressed message recovered',s=>s.posts?.includes('blue cover')&&s.messageStatus?.startsWith('Page 2'))
        await click('.group-direct')
        await wait('single recipient',s=>s.strategy==='quick')
        record('private draft after restart',{image:await capture('private-draft')})
        await fill('teamTask','Compare two options')
        await click('#teamSuggest')
        if(!await dom(()=>document.querySelectorAll('#teamMembers input:checked').length===1&&
          document.querySelector('#teamMembers input:checked').closest('label').querySelector('bdi').textContent==='Atlas'))throw Error('Suggestion included paused member')
        record('team restored without previous task',{assigned,image:await capture('roster-loaded')})
        await click('#teamSaved summary')
        await wait('saved workflow list',s=>s.library?.includes('Notebook group'))
        await click('#teamLibrary button')
        await wait('restored without replay',s=>s.strategy==='team'&&s.task?.includes('blue notebook')&&s.team==='false')
        record('workflow restored for review',{image:await capture('restored-workflow')})
        await click('#teamHistory summary')
        await wait('team history',s=>s.recent===3)
        await click('#teamRecent button:last-child')
        await wait('team result recovered',s=>s.team==='false'&&s.answer===result.answer)
        record('team result persisted',{image:await capture('team-recovered')})
        await click('#teamClose')
        await click('#chatMemory')
        await wait('memory recovered',s=>s.editable&&s.memory?.includes(edited)&&!s.memory.includes(note))
        record('edited memory persisted',{image:await capture('memory-recovered')})
        await click('.memory-delete')
        await click('#memoryConfirm')
        await wait('memory deleted',s=>s.editable&&s.memory===empty)
        record('memory deleted',{image:await capture('deleted')})
        await click('#memoryClose')
      }
      await click('#chatMemory')
      await wait('empty memory before expiry test',s=>s.editable&&s.memory===empty)
      const expiration=()=>dom(()=>Date.parse(document.querySelector('#memoryItems time').dateTime))
      await fill('memoryText','Test itinerary')
      await click('#memorySave')
      await wait('initial expiry',s=>s.editable&&s.memory?.includes('Test itinerary'))
      const initialExpiry=await expiration()
      await click('.memory-edit')
      await fill('memoryText','Edited itinerary')
      await click('#memorySave')
      await wait('unchanged expiry',s=>s.editable&&s.memory?.includes('Edited itinerary'))
      if(await expiration()!==initialExpiry)throw Error('Text edit changed expiration')
      await click('.memory-edit')
      await fill('memoryExpiry','change')
      await fill('memoryDays','366')
      if(!await dom(()=>document.getElementById('memorySave').disabled))throw Error('Unbounded expiry')
      await fill('memoryDays','7')
      const earliest=Date.now()+7*86400000
      await click('#memorySave')
      await wait('revised expiry',s=>s.editable&&s.memory?.includes('Edited itinerary')&&s.memory.includes('Revision 3'))
      const revised=await expiration()
      if(!(revised>=earliest&&revised<=Date.now()+7*86400000&&revised<initialExpiry))throw Error('Wrong expiry')
      record('edited memory duration',{image:await capture('duration')})
      await click('.memory-edit')
      // Advance only this hidden renderer for one synchronous focus event.
      // The owner keeps real time, so its next list still has the note.
      const cleared=await dom(deadline=>{
        const clock=Date.now
        try{
          Date.now=()=>deadline
          window.dispatchEvent(new Event('focus'))
          return !document.getElementById('memoryText').value&&
            !document.getElementById('memoryItems').querySelector('article')
        }finally{Date.now=clock}
      },revised)
      if(!cleared)throw Error('Expired projection remained visible')
      await wait('owner confirmed current note',s=>s.editable&&s.memory?.includes('Edited itinerary'))
      record('stale renderer cleared on focus')
      await click('#memoryClose')
      const priorDraft=await dom(()=>document.getElementById('chatPrompt').value)
      const fullDraft='x'.repeat(32768)
      await fill('chatPrompt',fullDraft)
      await click('#chatMemory')
      await wait('reloaded duration',s=>s.editable&&s.memory?.includes('Edited itinerary'))
      if(await expiration()!==revised)throw Error('Lost expiry')
      await dom(()=>document.querySelector('#memoryItems article').setAttribute('data-before-refresh','true'))
      await click('.memory-insert')
      await wait('blocked insertion refresh',s=>s.editable)
      if(!await dom(()=>document.getElementById('memoryStatus').textContent.includes('shorten')&&
          !document.querySelector('#memoryItems [data-before-refresh]')&&
          document.getElementById('chatPrompt').value==='x'.repeat(32768)))throw Error('Stale memory list or modified draft')
      record('full draft retained and memory list refreshed')
      await fill('memoryText','Second private itinerary')
      await click('#memorySave')
      await wait('second private memory',s=>s.editable&&s.memory?.includes('Second private itinerary'))
      await fill('memoryScope','shared')
      await fill('memoryText','Shared itinerary')
      await click('#memorySave')
      await wait('shared memory',s=>s.editable&&s.memory?.includes('Shared itinerary'))
      await fill('memorySearch','Second')
      if(await dom(()=>!!document.getElementById('memoryClear-bot')))throw Error('Filtered bulk erasure')
      await fill('memorySearch','')
      await click('#memoryClear-bot')
      if(!await dom(()=>document.activeElement.id==='memoryClearCancel'))throw Error('Unsafe initial focus')
      await click('#memoryClearCancel')
      if(await dom(()=>document.querySelectorAll('#memoryItems article').length)!==3)throw Error('Cancellation changed memory')
      await click('#memoryClear-bot')
      record('private memory erasure review',{image:await capture('clear-memory')})
      await click('#memoryClearConfirm')
      await wait('private memories removed',s=>s.editable&&s.memory?.includes('Shared itinerary')&&
        !s.memory.includes('Edited itinerary')&&!s.memory.includes('Second private itinerary'))
      record('shared memory retained after private erasure')
      await click('.memory-delete')
      await click('#memoryConfirm')
      await wait('removed test memory',s=>s.editable&&s.memory===empty)
      await click('#memoryClose')
      await fill('chatPrompt','Review this sample')
      const zoom=view.getZoomFactor()
      view.setZoomFactor(zoom*await dom(()=>window.innerWidth)/650)
      await wait('narrow layout',s=>s.narrow&&s.sideHidden)
      await click('#chatMenu')
      if(!await dom(()=>document.getElementById('chatMain').inert))throw Error('Missing sidebar isolation')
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
      await fill('connectionFiles','single')
      await click('#connectionConnect')
      await expect('connected')
      await click('#connectionClose')
      if((await state()).sideHidden)await click('#chatMenu')
      await click('#chatConnections')
      await expect('connected')
      await click('#connectionSource')
      await expect('connected')
      if(!await dom(()=>document.querySelector('#connectionRows tbody tr')!==null&&
        ['allowPreview','allowCalculate'].every(id=>!document.getElementById(id).checked)&&
        ['allowPreview','allowCalculate','connectionPreview','connectionInvoke'].every(id=>document.getElementById(id).disabled)&&
        !document.getElementById('connectionTools').textContent.includes('report_net')))throw Error('Unexpected invoice permissions')
      record('rows only after reopening',{image:await capture('scoped')})
      if(!await dom(()=>document.getElementById('connectionFiles').value==='single'&&
        !document.getElementById('connectionScope').textContent.includes('report-02')))throw Error('File scope changed')
      await fill('connectionFixture','report-02')
      await expect('revoked')
      record('switching files revoked access',{image:await capture('file-revoked')})
      await fill('connectionFiles','all')
      await click('#allowPreview')
      await click('#allowCalculate')
      await click('#connectionConnect')
      await expect('connected')
      await click('#connectionProbe')
      await expect('connected')
      if(!await dom(()=>document.getElementById('connectionTools').textContent.includes('report_net')))throw Error('Missing tool')
      await fill('connectionFixture','report-02')
      await click('#connectionSource')
      await expect('connected')
      const rows=await dom(()=>Array.from(document.querySelectorAll('#connectionRows tbody tr'),r=>Array.from(r.cells,c=>c.textContent)))
      if(rows.length!==3||rows[0].join('|')!=='C|110.10|10.05')throw Error('Wrong source')
      record('invoice resource',{rows,image:await capture('source')})
      await click('#connectionPreview')
      await expect('connected')
      if(!await dom(()=>document.getElementById('connectionPrompt')?.textContent.includes('C | 11010 | 1005')))throw Error('Missing prompt rows')
      record('verified prompt preview',{image:await capture('prompt')})
      await fill('connectionFixture','report-01')
      if(await dom(()=>!!document.getElementById('connectionPrompt')))throw Error('Stale prompt')
      await fill('connectionFixture','report-02')
      await click('#connectionInvoke')
      await expect('connected')
      const total=await dom(()=>document.getElementById('connectionResult').textContent)
      if(!total.includes('120.05'))throw Error('Unexpected report result')
      const evidence=await dom(()=>document.getElementById('connectionEvidence').textContent)
      if(evidence!==['report-02.json · SAR','Gross − discount = net','C · 110.10 − 10.05 = 100.05',
        'D · 22.00 − 2.00 = 20.00','E · 5.00 − 5.00 = 0.00','Net total · 120.05 SAR'].join('\n'))throw Error('Wrong checked rows')
      record('report_net',{total,image:await capture('result')})
      await fill('connectionFixture','report-03')
      if(await dom(()=>!!document.getElementById('connectionAddEvidence')))throw Error('Stale evidence')
      await fill('connectionFixture','report-02')
      await click('#connectionInvoke')
      await expect('connected')
      await click('#connectionAddEvidence')
      if(!await dom(text=>document.getElementById('chatPrompt').value==='Review this sample\n\n'+text+'\n'&&
        document.activeElement?.id==='chatPrompt',['report-02.json · SAR','Invoice | Gross | Discount','C | 110.10 | 10.05','D | 22.00 | 2.00','E | 5.00 | 5.00'].join('\n')))throw Error('Evidence draft mismatch')
      record('checked rows appended without sending')
      await fill('chatPrompt','Review this sample')
      await click('#chatMenu')
      await click('#chatConnections')
      await expect('connected')
      await dom(()=>{
        document.getElementById('connectionInvoke').click()
        document.getElementById('connectionCancel').click()
      })
      await expect('cancelled')
      if(!await dom(()=>document.getElementById('connectionConnect').hidden&&
        ['allowPreview','allowCalculate'].every(id=>document.getElementById(id).checked&&document.getElementById(id).disabled)))
        throw Error('Cancelled request lost the current permission display')
      await click('#connectionRevoke')
      await expect('revoked')
      await click('#allowPreview')
      await click('#allowCalculate')
      await click('#connectionConnect')
      await expect('connected')
      await click('#connectionPreview')
      await expect('connected')
      const preview=await dom(()=>document.getElementById('connectionPrompt').textContent)
      await click('#connectionAppend')
      const inserted=await dom(()=>document.getElementById('chatPrompt').value)
      if(inserted!=='Review this sample\n\n'+preview+'\n')throw Error('Prompt draft mismatch')
      if(!await dom(()=>document.activeElement?.id==='chatPrompt'&&!document.activeElement.closest('[inert]')))throw Error('Draft focus missing')
      record('appended without sending',{image:await capture('draft')})
      view.setZoomFactor(zoom)
      await wait('restored width',s=>!s.narrow&&!s.sideHidden)
      await fill('chatPrompt',priorDraft)
      await click('#chatConnections')
      await expect('connected')
      await click('#connectionRevoke')
      await expect('revoked')
      record('reconnected and revoked',{image:await capture('revoked')})
      if(!existsSync(reopened)){
        await click('#allowPreview')
        await click('#allowCalculate')
        await click('#connectionConnect')
        await expect('connected')
        if(!await dom(()=>document.getElementById('connectionAudience').textContent.includes('Only this chat · Ze')))
          throw Error('Missing connection audience')
        await click('#connectionClose')
        const count=(await state()).threads
        await click('#chatNew')
        await wait('new consent scope',s=>s.ready&&s.threads===count+1)
        await click('#chatConnections')
        await expect('disconnected')
        if(!await dom(()=>document.getElementById('connectionInvoke').disabled))throw Error('Inherited connection')
        record('new chat requires new consent',{image:await capture('scope')})
      }
      report.completed=true
      save()
      return
    }
    if(phase==='first'||phase==='reopen'){
      if(phase==='first'){
        await language('ar')
        await click('#chatActions')
        await fill('chatActionQuery','model')
        if(!await dom(()=>document.querySelector('#chatActionList button')?.textContent.includes('النموذج')))
          throw Error('Cross-language action missing')
        record('Arabic quick actions',{image:await capture('actions-ar')})
        await click('#chatActionsClose')
        await language('en')
        await dom(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP',ctrlKey:true,shiftKey:true})))
        await fill('chatActionQuery','الأجهزة')
        if(!await dom(()=>{
          const query=document.querySelector('#chatActionQuery')
          const key=key=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
          if(document.activeElement!==query)return false
          key('ArrowDown')
          if(document.activeElement.firstChild?.textContent!=='Device simulator'||
             document.activeElement.getAttribute('aria-keyshortcuts')!=='Control+8')return false
          key('ArrowUp')
          if(document.activeElement!==query)return false
          key('Enter')
          return true
        }))throw Error('Quick action keyboard navigation')
        record('keyboard shortcut and Arabic lookup in English')
      }else await click('#chatDevices')
      await wait('session-only simulator',s=>s.deviceCount===0&&s.deviceStatus==='No simulated devices')
      if(phase==='first'){
        await fill('deviceName','Test tablet')
        await click('#devicePair')
        await wait('registration without grants',s=>s.deviceCount===1&&!s.previewReady)
        await click('.device-once-preview')
        await wait('single preview left access off',s=>!s.previewReady&&s.deviceStatus.includes('95.00')&&s.deviceStatus.includes('Access off'))
        record('one-time device preview',{image:await capture('once')})
        await click('.device-preview')
        await wait('explicit preview grant',s=>s.previewReady)
        await click('.device-test-preview')
        const receipt=await wait('signed preview',s=>s.deviceStatus.includes('95.00'))
        record('signed simulated preview',{receipt:receipt.deviceStatus,image:await capture('device')})
        await click('.device-preview')
        await wait('permission removed',s=>s.deviceCount===1&&!s.previewReady)
        await click('.device-bell')
        await wait('counter granted',s=>s.bellReady)
        await click('.device-test-bell')
        const review=await wait('counter confirmation',s=>s.counterReview?.includes('Test tablet')&&s.counterReview.includes('0 → 1'))
        if(!await dom(()=>document.activeElement?.id==='deviceCancel'))throw Error('Unsafe review focus')
        await click('#deviceCancel')
        await wait('no increment',s=>s.bellReady&&s.deviceStatus.includes('Counter unchanged'))
        await click('.device-test-bell')
        await wait('same counter',s=>s.counterReview===review.counterReview)
        await click('#deviceConfirm')
        await wait('one increment',s=>s.bellReady&&s.deviceStatus.includes('Signed simulation passed')&&s.deviceStatus.endsWith(' · 1'))
        await click('.device-test-bell')
        await wait('pending second increment',s=>s.counterReview?.includes('1 → 2'))
        record('counter confirmation and cancellation',{image:await capture('counter')})
        await click('.device-revoke')
        await wait('device revoked',s=>s.deviceCount===0)
        await fill('deviceName','Test tablet')
        await click('#devicePair')
        await wait('replacement enrollment',s=>s.deviceCount===1&&!s.bellReady&&!s.previewReady&&!s.counterReview)
        if(!await dom(previous=>{
          const card=document.querySelector('#deviceList article')
          const fingerprint=card.querySelector('small').textContent.split(' · ')[0]
          return fingerprint&&!previous.includes(fingerprint)&&card.textContent.includes('Counter 0')&&
            !card.querySelector('[aria-pressed="true"]')&&!document.getElementById('deviceConfirm')
        },review.counterReview))throw Error('Replacement inherited the prior device')
        record('same-name replacement has new identity and no grants')
        await click('.device-bell')
        await wait('replacement explicitly granted',s=>s.bellReady)
        await fill('deviceName','Test notebook')
        await click('#devicePair')
        await wait('second registration',s=>s.deviceCount===2)
        await dom(()=>{
          const card=[...document.querySelectorAll('#deviceList article')].find(el=>el.textContent.includes('Test notebook'))
          card.querySelector('.device-bell').click()
        })
        await wait('two eligible counters',s=>s.counterChoices===2)
        await click('#deviceList article:nth-last-child(2) .device-counter-select')
        await click('#deviceList article:last-child .device-counter-select')
        await click('#deviceReviewSelected')
        await wait('review two devices',s=>s.counterReview?.includes('Test tablet')&&s.counterReview.includes('Test notebook'))
        record('two simulated targets reviewed',{image:await capture('batch-review')})
        await click('#deviceConfirm')
        await wait('two signed counter updates',s=>s.deviceStatus?.startsWith('Counters updated')&&s.counterChoices===2)
        if(!await dom(()=>[...document.querySelectorAll('#deviceList article>small')].filter(el=>el.textContent.endsWith('Counter 1')).length===2))
          throw Error('Counter batch mismatch')
        record('each selected counter incremented once',{image:await capture('batch-result')})
      }else record('simulated registrations cleared')
      await click('#deviceClose')
    }
    if(phase==='first'){
      await configure(false)
      await click('#chatModel')
      await wait('initial local allowance',s=>s.localLimit==='2000000')
      await click('#botAllowance summary')
      await fill('botDailyLimit','1900000')
      await click('#botSaveLimit')
      await wait('saved local allowance',s=>s.localLimit==='1900000')
      if(!await dom(()=>document.getElementById('botLimitStatus').textContent==='Limit saved.'))throw Error('Limit not acknowledged')
      record('changed local daily cap',{image:await capture('daily-limit')})
      await click('#chatModelClose')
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
      await wait('local allowance survived restart',s=>s.localLimit==='1900000')
      record('daily cap retained on original bot')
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
      await fill('chatTemplate','researcher')
      if(!await dom(()=>document.getElementById('chatName').value==='Researcher'&&
        document.getElementById('chatInstructions').value.includes('supplied sources')))throw Error('Template mismatch')
      record('editable researcher template',{image:await capture('template')})
      await fill('chatName','Atlas')
      await fill('chatInstructions','Answer briefly in the language of each question.')
      await discover('ollama-local')
      await fill('chatModels','llama3.2:3b')
      await click('#chatRefresh')
      await wait('refresh retains the selected model',s=>s.scanned&&s.apply&&s.info.includes('llama3.2:3b'))
      if(!await dom(()=>document.getElementById('chatModels').value==='llama3.2:3b'&&
        document.getElementById('chatModelInfo').textContent.includes('11435')))throw Error('Refresh replaced the selected bot route')
      await fill('chatHistoryLimit','0')
      await click('#chatApply')
      await wait('second bot',s=>s.ready&&!s.dialog&&s.model.includes('llama3.2:3b')&&!s.count)
      await click('#chatModel')
      if(!await dom(model=>{
        const saved=document.getElementById('chatSavedRoute')?.textContent
        const bots=Array.from(document.querySelectorAll('#chatBots .z-item'))
        return saved?.includes('Atlas')&&saved.includes('llama3.2:3b')&&saved.includes('11435')&&
          bots.some(bot=>bot.title.includes('Ze')&&bot.title.includes(model))&&
          bots.some(bot=>bot.title.includes('Atlas')&&bot.title.includes('llama3.2:3b'))
      },model))throw Error('Bot routes were not retained independently')
      record('independent bot routes after refresh',{image:await capture('bot-routes')})
      if(await dom(()=>document.getElementById('chatHistoryLimit').value)!=='0')throw Error('Lost history setting')
      record('direct chat context',{image:await capture('history-limit')})
      await click('#chatDialog .z-icon')
      await click('#chatBotNew')
      const copy=await dom(()=>Array.from(document.querySelectorAll('#chatTemplate option')).find(o=>o.textContent.includes('Atlas'))?.value)
      if(!copy)throw Error('Missing bot copy option')
      await fill('chatTemplate',copy)
      if(!await dom(()=>document.getElementById('chatName').value==='Copy of Atlas'&&document.getElementById('chatInstructions').value.startsWith('Answer briefly')))throw Error('Copy mismatch')
      record('bot text copied',{image:await capture('copy')})
      await click('#chatDialog .z-icon')
      await language('ar')
      const reply=await turn('second model','ما لون السماء في يوم صافٍ؟ أجب بجملة عربية قصيرة.')
      record('Atlas Arabic',{model:'llama3.2:3b',containsBlue:/زرق|زرقاء/.test(reply),image:await capture('atlas')})
      await language('en')
      await original()
      if(!(await state()).model.includes(model))throw Error('Ze changed when creating Atlas')
      record('independent bot selection restored',{model})
      await dom(()=>window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,code:'KeyF'})))
      await fill('chatFindQuery','capital of')
      await wait('focused conversation search',s=>s.findHits>0)
      record('focused conversation lookup',{image:await capture('find')})
      await click('#chatFindHits button:last-child')
      await wait('jumped to message',s=>!s.dialog&&s.ready)
      if(!await dom(()=>document.querySelector('#chatMessages .z-found')?.textContent.toLowerCase().includes('capital of')))
        throw Error('Wrong search destination')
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
      if(total!=='95.00')throw Error('Expected verified sample net')
      record('local sample net',{correct:true,image:await capture('invoice')})
      await studio()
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
