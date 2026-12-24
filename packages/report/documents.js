// Reuse chat.js attachmentMenu and the OpenWorker-derived composer. Local
// files reach this view only as owner-approved text. Never render source HTML.
window.installDocuments=function({chat,api,review,prepare,button,add,tr,getState,modal,dialog}){
  const attach=chat.querySelector('#chatAttach')
  const prompt=chat.querySelector('#chatPrompt')
  const choose=button(attach.parentElement,'chatDocuments',open,'z-icon z-mutate','', 'plus',true)
  attach.after(choose)
  choose.setAttribute('aria-haspopup','dialog')
  function refresh(){
    const pending=getState()?.review?.pending
    if(pending){
      choose.dataset.reviewSeq=String(getState().review.seq)
      choose.dataset.reviewLanguage=pending.language
      choose.dataset.progress=String(Math.floor(100*pending.received/pending.total))
    }else{
      delete choose.dataset.reviewSeq
      delete choose.dataset.reviewLanguage
      delete choose.dataset.progress
    }
    choose.classList.toggle('z-primary',!!pending)
    choose.classList.toggle('z-icon',!pending)
    const badge=choose.querySelector('span')
    if(pending)(badge||add(choose,'span')).textContent=tr('Resume','متابعة')+(pending.received<pending.total?' · '+choose.dataset.progress+'%':'')
    else badge?.remove()
    choose.title=choose.ariaLabel=pending?tr('Resume document review','متابعة مراجعة المستندات'):tr('Add text documents','إضافة مستندات نصية')
  }
  function open(){
    if(!getState()||prompt.disabled)return
    const source=getState()
    const title=()=>tr('Text documents','مستندات نصية')
    modal(title(),'documentClose')
    const close=dialog.querySelector('#documentClose')
    const language=button(close.parentElement,'documentLanguage',()=>{
      if(!active())return
      chat.querySelector('#chatLocale').click()
      if(source.review.pending)void commit({action:'language'}).catch(()=>{problem=true;if(active())draw()})
      localize()
      draw()
    })
    close.before(language)
    const panel=add(dialog,'div','documentPanel','studio-panel')
    const instructions=()=>tr('Synthetic data only. Choose up to three files, 8 KB in total. Review the text before adding it to your draft.',
      'بيانات تجريبية فقط. اختر حتى ثلاثة ملفات بمجموع ٨ كيلوبايت. راجع النص قبل إضافته إلى المسودة.')
    const guide=add(panel,'p','','',instructions())
    add(panel,'small','','','txt · md · csv · js · ts · py · json · css · html · mjs · jsx · tsx').dir='ltr'
    const status=add(panel,'div','documentStatus','studio-status')
    status.setAttribute('role','status')
    const files=add(panel,'div','documentList')
    const actions=add(panel,'div','','studio-actions')
    const select=button(actions,'documentChoose',pick,'',tr('Choose files','اختيار الملفات'),'clip')
    const discard=button(actions,'documentDiscard',async()=>{
      if(!active()||select.disabled)return
      select.disabled=true
      draw()
      try{
        await commit({action:'discard'})
        if(active())dialog.close()
      }catch{problem=true;select.disabled=false;if(active())draw()}
    },'',tr('Discard review','تجاهل المراجعة'))
    const insert=button(actions,'documentInsert',async()=>{
      if(!active()||!docs.length||prompt.disabled||select.disabled)return
      select.disabled=close.disabled=language.disabled=true
      const hold=event=>event.preventDefault()
      dialog.addEventListener('cancel',hold)
      draw()
      try{
        await commit({action:'insert',expected:prompt.value,entries:originalDocs,
          keep:docs.map(doc=>originalDocs.indexOf(doc))})
        if(active()){dialog.close();prompt.focus()}
      }catch{
        problem=tr('Could not add the selection. Check the draft length and reload if the session changed.',
          'تعذرت الإضافة. تحقق من طول المسودة وأعد التحميل إذا تغيرت الجلسة.')
        select.disabled=false
        if(active())draw()
      }finally{
        dialog.removeEventListener('cancel',hold)
        close.disabled=language.disabled=false
      }
    },'z-primary',tr('Add to draft','إضافة للمسودة'))
    const comparePanel=add(panel,'section','documentResearch')
    files.before(comparePanel)
    // Use the same reviewed bytes and owner checks as line comparison.
    const searchPanel=add(panel,'section','documentPhraseSearch')
    comparePanel.before(searchPanel)
    const questionLabel=add(searchPanel,'label')
    const questionName=add(questionLabel,'strong')
    const question=add(questionLabel,'input','documentQuestion')
    question.type='search'
    question.dir='auto'
    question.autocomplete='off'
    question.spellcheck=false
    question.maxLength=512
    question.enterKeyHint='search'
    const hint=add(searchPanel,'small','documentResearchHint')
    question.setAttribute('aria-describedby',hint.id)
    const researchRun=button(add(searchPanel,'div','','studio-actions'),'documentResearchRun',research)
    researchRun.setAttribute('aria-controls','documentResearchRows')
    const findings=add(searchPanel,'div','documentResearchRows')
    findings.setAttribute('role','status')
    findings.setAttribute('aria-atomic','true')
    let queryRevision=0
    function clearResearch(){
      queryRevision++
      findings.replaceChildren()
      researchRun.disabled=select.disabled||!question.value.trim()
    }
    question.oninput=clearResearch
    question.onkeydown=event=>{
      if(event.key!=='Enter'||event.isComposing)return
      event.preventDefault()
      event.stopPropagation()
      if(!event.repeat&&!researchRun.disabled)void research()
    }
    async function research(){
      const phrase=question.value.trim()
      if(!active()||select.disabled||!docs.length||!phrase||!source.review.pending)return
      const keep=docs.map(doc=>originalDocs.indexOf(doc))
      const {seq,pending}=source.review
      const locale=tr('en','ar')
      const focus=document.activeElement===question?question:researchRun
      problem=false
      select.disabled=language.disabled=true
      draw()
      const revision=queryRevision
      status.textContent=tr('Searching selected files…','جارٍ البحث في الملفات المحددة…')
      let evidence
      try{
        evidence=await commit({action:'research',question:phrase,entries:originalDocs,keep})
      }catch{
        problem=tr('Could not check this phrase. Review your selection and try again.',
          'تعذّر التحقق من هذه العبارة. راجع الملفات المحددة وحاول مجددًا.')
      }
      if(!active())return
      const current=revision===queryRevision&&question.value.trim()===phrase&&locale===tr('en','ar')&&
        source.review.seq===seq&&source.review.pending?.handle===pending.handle&&
        JSON.stringify(source.review.pending?.keep)===JSON.stringify(keep)
      select.disabled=language.disabled=false
      draw()
      if(!current)return
      if(document.activeElement===document.body||document.activeElement===dialog)focus.focus({preventScroll:true})
      if(!evidence||evidence.question!==phrase)return
      const {rows,missing,truncated}=evidence
      add(findings,'p','','studio-status',rows.length?
        tr('Cited lines · ','السطور الموثّقة · ')+rows.length:
        tr('No matching line with a citation.','لم يُعثر على سطر مطابق مع استشهاد.'))
      if(truncated)add(findings,'p','documentResearchTruncated','studio-status',
        tr('Only part of the results is shown. Try a more specific phrase.',
          'تظهر بعض النتائج فقط. جرّب عبارة أكثر تحديدًا.'))
      if(missing.length){
        const note=add(findings,'div','documentResearchMissing')
        add(note,'strong','','',tr('No cited match in','لا توجد مطابقة موثّقة في'))
        const list=add(note,'ul')
        for(const name of missing)add(add(list,'li'),'bdi','','',name)
      }
      for(const row of rows){
        const block=add(findings,'article')
        block.dataset.line=String(row.line)
        add(block,'bdi','','',row.name)
        add(block,'span','','',tr(' · Line ',' · السطر ')+row.line)
        add(block,'blockquote','','studio-content',row.quote).dir='auto'
        add(block,'small','','',row.citation).dir='ltr'
      }
      findings.firstElementChild.scrollIntoView({block:'nearest'})
    }
    const lineLabel=add(comparePanel,'label')
    const lineName=add(lineLabel,'span')
    const line=add(lineLabel,'input','documentLine')
    line.type='number'
    line.min='1'
    line.max='65536'
    line.value='1'
    const compare=button(comparePanel,'documentCompare',inspect)
    const result=add(comparePanel,'div','documentEvidence')
    result.setAttribute('role','status')
    line.oninput=()=>result.replaceChildren()
    async function inspect(){
      if(!active()||select.disabled||!docs.length)return
      if(!line.value||!line.validity.valid){line.focus();line.reportValidity();return}
      select.disabled=language.disabled=true
      draw()
      let evidence
      try{
        evidence=await commit({action:'compare',line:line.valueAsNumber,entries:originalDocs,
          keep:docs.map(doc=>originalDocs.indexOf(doc))})
      }catch{problem=true}
      if(!active())return
      select.disabled=language.disabled=false
      draw()
      if(!evidence)return
      const missing=evidence.rows.some(row=>!row.citation)
      add(result,'strong','','',evidence.different?tr('Different text','النصوص مختلفة'):
        missing?tr('Incomplete evidence','أدلة غير مكتملة'):docs.length>1?tr('Matching text','النصوص متطابقة'):tr('Source line','سطر المصدر'))
      for(const row of evidence.rows){
        const block=add(result,'article')
        add(block,'bdi','','',row.name+' · '+evidence.line)
        if(row.citation){
          add(block,'blockquote','','studio-content',row.quote).dir='auto'
          add(block,'small','','',row.citation).dir='ltr'
        }else add(block,'p','','',tr('No citation. Line missing, blank or unsupported.','لا يوجد استشهاد. السطر مفقود أو فارغ أو غير مدعوم.'))
      }
      if(evidence.rows.some(row=>row.citation)){
        const {seq,pending}=source.review
        const revision=source.revision
        const preview=JSON.stringify({format:'ZeBot.comparison.v1',evidence})
        const message=add(result,'p','documentExportStatus','',tr(
          'A new JSON file will contain the names, line number and results above. Removing a document will not delete this copy.',
          'سيحفظ ملف JSON جديد الأسماء ورقم السطر والنتائج أعلاه. إزالة المستند لن تحذف هذه النسخة.'))
        const save=button(result,'documentExport',async()=>{
          if(!active()||save.disabled||!save.isConnected||!pending)return
          save.disabled=true
          try{
            const answer=await api.run({op:'saveComparisonFile',revision,id:source.current.id,
              seq,handle:pending.handle,language:tr('en','ar'),preview,line:evidence.line,
              entries:originalDocs,keep:docs.map(doc=>originalDocs.indexOf(doc))})
            if(!active()||!save.isConnected)return
            if(answer?.cancelled){save.disabled=false;return}
            if(!answer?.saved)throw Error('Unconfirmed')
            message.dataset.saved='true'
            message.textContent=tr('Saved the displayed lines.','تم حفظ السطور المعروضة.')
          }catch{
            if(!active()||!save.isConnected)return
            message.textContent=tr('Save unconfirmed. Check the folder and compare again.','تعذّر تأكيد الحفظ. تحقّق من المجلد وأعد المقارنة.')
          }
        },'',tr('Save displayed lines','حفظ السطور المعروضة'))
      }
      result.scrollIntoView({block:'nearest'})
    }
    let docs=[],originalDocs=[],problem=false
    const commit=command=>review(source,{...command,language:tr('en','ar')})
    function active(){
      return dialog.open&&panel.isConnected&&getState()===source
    }
    function localize(){
      const name=(button,text)=>{
        button.title=button.ariaLabel=text
        const span=button.querySelector('span')
        if(span)span.textContent=text
      }
      dialog.querySelector('#chatDialogTitle').textContent=title()
      guide.textContent=instructions()
      name(language,tr('العربية','English'))
      name(close,tr('Close','إغلاق'))
      name(discard,tr('Discard review','تجاهل المراجعة'))
      name(select,tr('Choose files','اختيار الملفات'))
      questionName.textContent=tr('Research selected files','البحث في الملفات المحددة')
      question.placeholder=tr('Enter an exact phrase','أدخل عبارة مطابقة')
      hint.textContent=tr('Offline search for an exact phrase. Each match cites a file and line.',
        'بحث دون اتصال عن عبارة مطابقة. تذكر كل نتيجة اسم الملف ورقم السطر.')
      name(researchRun,tr('Find cited lines','البحث عن سطور موثّقة'))
      lineName.textContent=tr('Line number','رقم السطر')
      name(compare,tr('Compare source lines','مقارنة سطور المصادر'))
      name(insert,tr('Add to draft','إضافة للمسودة'))
    }
    localize()
    function draw(){
      files.replaceChildren()
      searchPanel.hidden=!docs.length
      question.disabled=select.disabled
      clearResearch()
      comparePanel.hidden=!docs.length
      compare.disabled=line.disabled=select.disabled
      result.replaceChildren()
      const checks=window.zeInvoicePreview(docs)
      docs.forEach((doc,index)=>{
        const card=add(files,'article')
        const row=add(card,'div','','z-row')
        add(row,'bdi','','',doc.name)
        const remove=button(row,'',async()=>{
          if(!active()||select.disabled)return
          select.disabled=true
          draw()
          try{
            await commit({action:'remove',index:originalDocs.indexOf(doc)})
            if(!active())return
            docs.splice(index,1)
          }catch{problem=true}
          if(!active())return
          select.disabled=false
          draw()
          ;(files.querySelector('button')||select).focus()
        },'z-icon document-remove',tr('Remove ','إزالة ')+doc.name,'close',true)
        remove.disabled=select.disabled
        const check=checks[index]
        if(check){
          const summary=add(card,'strong','','invoice-summary',
            tr('Ze Verify · Line subtotal','زي تحقق · مجموع البنود')+' · ')
          add(summary,'bdi','','',check.id+' · '+check.total+' '+check.code).dir='ltr'
          if(check.conflict)add(card,'p','','invoice-conflict',tr('Different subtotals or currencies for this invoice ID. Review the files.',
            'تختلف المجاميع أو العملات لهذا المعرّف. راجع الملفات.'))
          for(const item of check.rows){
            const line=add(card,'div','',item.conflict?'invoice-conflict':'',tr('Line ','السطر ')+item.line+' · ')
            add(line,'bdi','','',item.count+' × '+item.price+' = '+item.value+' '+check.code).dir='ltr'
            if(item.conflict){
              add(line,'span','','',tr(' · Conflict with stated amount ',' · اختلاف عن المبلغ المذكور '))
              add(line,'bdi','','',item.amount).dir='ltr'
            }
          }
          add(card,'small','','',tr('Arithmetic only. Check the source and any taxes or discounts separately.',
            'الحساب فقط. تحقق من المصدر وأي ضرائب أو خصومات بشكل منفصل.'))
        }else if(/\.csv$/i.test(doc.name)){
          add(card,'p','','',tr('Calculation unavailable. Expected a single invoice with literal rows.',
            'تعذّر الحساب. يلزم ملف فاتورة واحدة بصفوف قيم صريحة.'))
          add(card,'code','','','invoice,quantity,unit_price,currency,amount').dir='ltr'
        }
        add(card,'pre','','studio-content',doc.text).dir='auto'
      })
      const pending=source.review.pending
      discard.hidden=!pending
      discard.disabled=select.disabled
      select.hidden=!!pending&&docs.length>0
      insert.disabled=select.disabled||!docs.length
      status.textContent=typeof problem==='string'?problem:problem?tr('Could not read the selection. Check the file types and total size.','تعذّرت قراءة الملفات. تحقق من الأنواع والحجم الإجمالي.'):
        pending&&!docs.length?(select.disabled?tr('Checking files · ','جارٍ فحص الملفات · ')+Math.floor(100*pending.received/pending.total)+'%':
          tr('Resume by selecting the same files in the same order. Only progress was saved.','للمتابعة اختر الملفات نفسها بالترتيب نفسه. حُفظ التقدم فقط.')):
        select.disabled?tr('Reading documents…','جارٍ قراءة المستندات…'):docs.length?tr('Selected files · ','الملفات المحددة · ')+docs.length:''
    }
    async function pick(){
      if(!active()||select.disabled)return
      problem=false
      select.disabled=true
      draw()
      try{
        await prepare()
        if(!active())return
        const revision=source.revision
        const entries=await window.ze.documents()
        if(!active()||source.revision!==revision||!entries.length)return
        const bytes=new TextEncoder().encode(JSON.stringify(entries))
        const hash=await crypto.subtle.digest('SHA-256',bytes)
        const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
        if(!active())return
        if(source.review.pending){
          if(digest!==source.review.pending.digest){
            problem=tr('Choose the original files in the same order or discard this review.','اختر الملفات الأصلية بالترتيب نفسه أو تجاهل المراجعة.')
            return
          }
        }else await commit({action:'begin',digest,total:bytes.length,count:entries.length})
        while(active()&&source.review.pending.received<bytes.length){
          const offset=source.review.pending.received
          await commit({action:'chunk',offset,bytes:Array.from(bytes.subarray(offset,offset+512))})
          if(active())draw()
        }
        if(!active())return
        originalDocs=entries
        docs=source.review.pending.keep.map(i=>entries[i])
      }catch{problem=true}
      finally{if(active()){select.disabled=false;draw()}}
    }
    if(source.review.pending)draw()
    else void pick()
  }
  refresh()
  return {refresh}
}
