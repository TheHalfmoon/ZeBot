// C02 via packages/teams/roles.ts: use only available bindings, unique IDs
// and one explicit lead. A proposal cannot invoke anything or read a chat.
;(()=>{
  const patterns=[
    [/evidence|research|sources?|study|academic|universit|بحث|مصادر|جامع|أدلة/i,/research|investigat|academic|evidence|باحث|بحث/,'Identify supporting evidence in the task and list missing sources.','استخرج الأدلة من المهمة وحدد المصادر المفقودة.'],
    [/budget|cost|pricing|data|calculat|statistic|spreadsheet|تكلف|ميزاني|بيانات|احسب/i,/analyst|statistic|operations|spreadsheet|محلل|بيانات/,'Check the data, units and assumptions. Show the calculation or identify missing values.','راجع البيانات والوحدات والافتراضات واعرض الحساب أو القيم المفقودة.'],
    [/deadlines?|schedule|calendar|meeting|timeline|موعد|مواعيد|جدول|اجتماع/i,/secretary|schedul|project-manager|organizer|personal|سكرتير|منظم/,'Organize deadlines and dependencies. Flag missing dates and conflicts.','رتّب المواعيد والتبعيات وحدد التواريخ الناقصة والتعارضات.'],
    [/code|software|architecture|debug|implement|برمج|كود|معمار/i,/develop|engineer|architect|مبرمج|مهندس/,'Outline implementation steps, dependencies and a reproducible verification.','حدّد خطوات التنفيذ والتبعيات وطريقة تحقق قابلة للتكرار.'],
    [/translate|translation|locali[sz]|ترجم/i,/translat|مترجم/,'Translate the supplied text, preserving terminology and numbers.','ترجم النص المقدم مع الحفاظ على المصطلحات والأرقام.'],
    [/design|brand|logo|video|تصميم|شعار|فيديو/i,/design|creative-lead|video|مصمم/,'Develop a concept, layout and practical production constraints.','اقترح فكرة وتخطيطًا وقيود التنفيذ.'],
    [/draft|write|email|summari[sz]|اكتب|لخص|رسالة/i,/writer|editor|email|creative-director|كاتب|محرر/,'Draft for the intended reader. Preserve important qualifications.','اكتب مسودة للقارئ المستهدف مع الحفاظ على التحفظات المهمة.'],
    [/check|review|verify|risk|audit|test|مخاطر|تحقق|راجع|مراجعة/i,/review|checker|verifier|qa-|privacy|reliability|مراجع/,'Independently check for errors, risks and unsupported assumptions.','تحقق بصورة مستقلة من الأخطاء والمخاطر والافتراضات غير المدعومة.']
  ]
  const general=['Propose a direct answer and state assumptions.','اقترح إجابة مباشرة وحدد الافتراضات.',
    'Offer an independent alternative and identify risks.','قدّم بديلًا مستقلًا وحدد المخاطر.']
  function propose(bots,task,mode='smart',ar=false){
    const pool=bots.filter(b=>b.model&&!b.disconnected&&!b.disabled&&b.enabled!==false)
    const main=pool.find(b=>b.id==='ze')||pool[0]
    if(!main||!task.trim())return null
    const topics=patterns.filter(([match])=>match.test(task))
    const review=/council|contradict|disagree|مجلس|تعارض|خلاف/i.test(task)
    const strategy=mode==='smart'?(pool.length<2?'quick':review?'council':
      topics.length>1||/compare|evaluate|independent|قارن|مقارنة|قيّم/i.test(task)?'team':'quick'):mode
    const count=strategy==='quick'?1:Math.min(pool.length,Math.max(2,Math.min(4,topics.length)))
    const ids=[],assignments={}
    // Match named specialists before allocating unmatched work to generalists.
    const jobs=topics.map(([,specialist,en,arabic])=>({specialist,work:ar?arabic:en}))
    const free=()=>pool.filter(b=>!ids.includes(b.id))
    function take(bot,work){ids.push(bot.id);assignments[bot.id]=work}
    const missing=[]
    for(const {specialist,work} of jobs){
      const bot=free().find(b=>specialist.test([b.template,b.name].join(' ').toLowerCase()))
      if(bot&&ids.length<count)take(bot,work)
      else missing.push(work)
    }
    while(ids.length<count){
      const bot=free().find(b=>b.id===main.id)||free()[0]
      const proposal=general[ar?1:0],alternative=general[ar?3:2]
      take(bot,missing.shift()||(ids.length?alternative:proposal))
    }
    missing.forEach((work,i)=>{assignments[ids[i%ids.length]]+=' '+work})
    return {strategy,ids,lead:strategy==='quick'?ids[0]:main.id,assignments}
  }
  // A saved correction may return as ordinary assignment text. The
  // calculator only knows the common task, never a free-form override.
  const standard=[...general,...patterns.flatMap(([, ,en,ar])=>[en,ar])]
  propose.taskOnly=function(steps){
    return steps.every(step=>{
      if(step.corrected)return false
      let rest=step.assignment||''
      while(rest){
        const focus=standard.find(text=>rest===text||rest.startsWith(text+' '))
        if(!focus)return false
        rest=rest.slice(focus.length).trimStart()
      }
      return true
    })
  }
  // Adapt documents.mjs literal comparison for the local team result.
  // Retain signs, separators and percentages. Never infer correctness.
  propose.figures=function(task,steps){
    const extract=text=>[...new Set(text.match(/[+−-]?\p{Nd}+(?:[.,٬٫]\p{Nd}+)*[%٪]?/gu)||[])]
    const source=extract(task)
    const rows=steps.map(step=>extract(step.text))
    if(!source.length&&!rows.some(row=>row.length))return null
    const earlier=new Set(source)
    for(const row of rows.slice(0,-1))for(const n of row)earlier.add(n)
    const novel=rows.at(-1).filter(n=>!earlier.has(n))
    return {source,rows,novel}
  }
  if(typeof window!=='undefined')window.proposeTeam=propose
  else if(typeof module!=='undefined')module.exports=propose
  else globalThis.proposeTeam=propose
})()
