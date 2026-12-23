// Adapt W06 calculateReport's narrow input contract and W30 references()
// source-line matching. This renderer has no capability to attest an action.
;(()=>{
  const window=globalThis.window||globalThis
  const digits=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replaceAll('٫','.')
  const scalar=s=>String(s).replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
  const terms=/^(?:\d{1,12}(?:\.\d{1,4})?)(?:\s*(?:, |، | and | و)\s*\d{1,12}(?:\.\d{1,4})?){1,63}$/iu
  function calendar(text){
    const date=text.match(/^(\d{4}-\d\d-\d\d)\s*([+-])\s*(\d{1,5}) (?:days?|أيام)$/i)
    const zoned=text.match(/^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)Z (?:in|في) (UTC|[A-Za-z_]+(?:\/[A-Za-z_+-]+){1,2})$/)
    if(!date&&!zoned)return null
    const day=(date||zoned)[1]
    const when=new Date(day+'T00:00:00Z')
    if(!Number.isFinite(+when)||when.toISOString().slice(0,10)!==day||Number(day.slice(0,4))<1000)return null
    if(date){
      when.setUTCDate(when.getUTCDate()+Number(date[2]+date[3]))
      if(when.getUTCFullYear()<1000||when.getUTCFullYear()>9999)return null
      return {expression:text,value:when.toISOString().slice(0,10),unit:''}
    }
    // W04 policy/timezone.ts Intl pattern. An explicit UTC instant avoids
    // ambiguous or nonexistent wall times at daylight saving transitions.
    when.setUTCHours(+zoned[2],+zoned[3])
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zoned[4],timeZoneName:'longOffset',hourCycle:'h23',
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(when).map(p=>[p.type,p.value]))
    return {expression:text,value:parts.year+'-'+parts.month+'-'+parts.day+' '+parts.hour+':'+parts.minute,unit:zoned[4]+' '+parts.timeZoneName}
  }
  function compute(input){
    const text=digits(input.trim())
    if(!text||text.length>8192)return null
    try{
      const invoice=text.match(/^(?:(?:calculate the total|احسب المجموع)[.:]\s*)?(?:invoice lines(?: list)?|بنود الفاتورة)[: ]+\s*(.+?)\s+(units?|وحدات|kg|g|km|m|SAR|USD|EUR|GBP)(?:\.\s*(?:a memo claims|تذكر المذكرة)\s+(\d{1,12}(?:\.\d{1,4})?)(?:\s+(units?|وحدات|kg|g|km|m|SAR|USD|EUR|GBP))?)?\.?(?:\s+Review the contradiction using only this evidence\.)?(?:\s+Start with the correct total, then briefly explain\.)?$/iu)
      if(invoice){
        if(!terms.test(invoice[1])||invoice[1].includes('\n'))return null
        const values=invoice[1].match(/\d+(?:\.\d+)?/g)
        const expression=values.join(' + ')
        const sum=window.zeCalculate(expression)
        if(!sum||typeof sum.value!=='string')return null
        const [,_,unit,memo,memoUnit]=invoice
        return {expression,value:sum.value,unit,memo,conflict:!!memo&&
          (scalar(memo)!==scalar(sum.value)||!!memoUnit&&unit.toLowerCase().replace(/^units$/,'unit')!==memoUnit.toLowerCase().replace(/^units$/,'unit')),memoUnit:memoUnit||unit,
          source:invoice[1]+' '+unit}
      }
      if(/^\d{4}-\d\d-\d\d|^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(text))return calendar(text)
      return window.zeCalculate(text)
    }catch{return null}
  }
  // Numeric mentions retain their containing line. Agreement is never proof.
  // Display math delimiters are not citations. Keep the enclosed equation
  // available for numerical comparison, including in historical replies.
  const plainMath=text=>text.replace(/\\[\[\]]/g,' ')
  function claims(raw){
    const rows=[]
    const lines=raw.slice(0,48000).split('\n')
    for(const [i,line] of lines.entries()){
      const plain=plainMath(digits(line))
      const numbered=/^\s*[1-9]\d{0,3}\.\s+/
      const series=numbered.test(digits(lines[i-1]||''))||numbered.test(digits(lines[i+1]||''))
      const text=series?plain.replace(numbered,''):plain.replace(/^\s*(?:[1-9]\d{0,3}\)|[1-9]\.|[-*•])\s+/,'')
      const refs=text.match(/\[[^\]\n]{1,100}\]/g)||[]
      const clean=text.replace(/\[[^\]\n]{1,100}\]/g,' ')
      for(const m of clean.matchAll(/([$€£]|(?:USD|GBP|EUR|SAR)\s+)?([+-]?\d+(?:[.,]\d+)*)(?:\s*(%|٪|units?\b|وحدات|kg\b|km\b|g\b|m\b|USD\b|SAR\b|EUR\b|GBP\b))?/gi)){
        rows.push({value:m[2],unit:(m[1]||m[3]||'').trim(),line:i+1,context:line.slice(0,512),refs})
        if(rows.length>=256)return rows
      }
    }
    return rows
  }
  // A memo is a competing claim, never another invoice line. Derive this
  // explanation solely from compute() and the exact W06 calculator.
  function reconcile(result,tr){
    if(!result?.source||!result.memo)return ''
    const unit=s=>s.toLowerCase().replace(/^units$/,'unit')
    const memo=result.memo+' '+result.memoUnit
    const prefix=tr('Memo claim · ','ادعاء المذكرة · ')+memo+'. '
    if(unit(result.unit)!==unit(result.memoUnit))
      return prefix+tr('Different units. No comparison made.','الوحدات مختلفة. لم تتم المقارنة.')
    const delta=window.zeCalculate('('+result.memo+') - ('+result.value+')')?.value
    if(!delta)return prefix.trim()
    if(delta==='0')return prefix+tr('This matches the invoice total.','يطابق إجمالي الفاتورة.')
    return prefix+(delta.startsWith('-')?tr('Below the invoice sum by ','أقل من مجموع البنود بمقدار '):
      tr('Above the invoice sum by ','أعلى من مجموع البنود بمقدار '))+
      delta.replace(/^-/,'')+' '+result.unit+tr('. The memo is not a line item.','. المذكرة ليست بندًا في الفاتورة.')
  }
  function invoiceAnswer(result,tr){
    if(!result?.source)return ''
    return [result.value+' '+result.unit,result.expression+' = '+result.value,reconcile(result,tr)].filter(Boolean).join('\n')
  }
  function inspect(task,answer='',corrections=[]){
    const result=corrections.length?null:compute(task)
    const mentions=claims(answer)
    const issues=new Set()
    if(result){
      if(result.conflict)issues.add('conflict')
      if(answer){
        if(result.source){
          const plain=digits(answer).replaceAll('**','')
          const declared=plain.match(/^\s*([+-]?\d+(?:\.\d+)?)\s+(?:units?\b|وحدات)/i)||
            plain.match(/(?:^|[.!?\n]\s+|\bbut\s+)(?:final answer:\s*)?(?:the\s+)?(?:(?:correct |invoice |final )?total\b|المجموع|الإجمالي)\s*(?:is|هو|[:=])\s*([+-]?\d+(?:\.\d+)?)(?!\d|[.,]\d|\s*[+*/-])/i)
          const combined=plain.match(/\b(?:correct |invoice |final )?total (?:of|for) (?:the )?invoice lines and (?:the )?memo (?:is|equals)\s*([+-]?\d+(?:\.\d+)?)(?!\d|[.,]\d|\s*[+*/-])/i)
          if([declared,combined].some(m=>m&&scalar(m[1])!==scalar(result.value)))issues.add('different')
        }
        const allowed=[result.value,...claims(result.value).map(c=>c.value),...claims(task).map(c=>c.value)].map(scalar)
        if(!digits(answer).includes(result.value)||(/^\d+(\.\d+)?$/.test(result.value)&&
          !mentions.some(c=>scalar(c.value)===scalar(result.value))))issues.add('missing')
        if(mentions.some(c=>!allowed.includes(scalar(c.value))))issues.add('extra')
        if(mentions.some(c=>c.unit&&c.unit.toLowerCase().replace(/^units$/,'unit')!==
          result.unit.toLowerCase().replace(/^units$/,'unit')))issues.add('unit')
        if(/start with the correct total/i.test(task)&&scalar(digits(answer).match(/^\s*(?:\*\*)?(\d+(?:\.\d+)?)/)?.[1]||'')!==scalar(result.value))issues.add('format')
      }
    }else if(/\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}/.test(digits(task)))issues.add('date')
    if(/\[[^\]\n]+\]|https?:\/\//i.test(plainMath(answer)))issues.add('citation')
    if(/\b(?:sent|paid|booked|scheduled|deleted|completed|executed|transferred)\b|تم (?:الإرسال|الحذف|الدفع|الحجز)/i.test(answer))issues.add('action')
    for(const edit of corrections){
      const words=digits(edit).match(/\b(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت|\d+(?:\.\d+)?/gi)||[]
      if(words.some(w=>/^\d/.test(w)?!mentions.some(c=>scalar(c.value)===scalar(w)):!digits(answer).toLowerCase().includes(w.toLowerCase())))issues.add('correction')
    }
    return {result,mentions,issues:[...issues]}
  }
  function render(parent,task,answer,corrections,tr){
    const {result,issues}=inspect(task,answer,corrections)
    parent.replaceChildren()
    parent.hidden=!result&&!issues.length
    if(parent.hidden)return
    const line=(tag,value)=>{
      const el=document.createElement(tag)
      el.textContent=value
      el.dir='auto'
      parent.append(el)
      return el
    }
    if(result){
      line('small',tr('Ze Verify · Independent calculation','تحقق زي · حساب مستقل'))
      line('strong',[result.value,result.unit].filter(Boolean).join(' ')).className='ze-value'
      line('div',result.expression)
      if(result.source)line('small',tr('Invoice lines · ','بنود الفاتورة · ')+result.source)
      if(result.memo)line('div',reconcile(result,tr))
    }
    const labels={
      conflict:tr('The memo conflicts with the invoice lines.','تتعارض المذكرة مع بنود الفاتورة.'),
      different:tr('The proposed total differs from the invoice sum.','يختلف المجموع المقترح عن مجموع بنود الفاتورة.'),
      missing:tr('The proposal omits the calculated value.','لم يتضمن الاقتراح القيمة المحسوبة.'),
      extra:tr('The proposal introduces additional numbers. Review their source.','يتضمن الاقتراح أرقامًا إضافية. راجع مصدرها.'),
      unit:tr('Check the units and currencies in the proposal.','تحقق من الوحدات والعملات في الاقتراح.'),
      format:tr('The proposal does not start with the requested total.','لا يبدأ الاقتراح بالمجموع المطلوب.'),
      date:tr('Use an unambiguous date such as 2027-01-23.','استخدم تاريخًا واضحًا مثل 2027-01-23.'),
      citation:tr('Reference support has not been established.','لم يتم التأكد من دعم المراجع.'),
      action:tr('No execution receipt is attached to this reply.','لا يوجد إيصال تنفيذ مرتبط بهذا الرد.'),
      correction:tr('A date or number from your change may be missing.','قد يكون تاريخ أو رقم من تعديلك مفقودًا.')
    }
    for(const issue of issues)line('div',labels[issue]).className='ze-warning'
    return result
  }
  window.zeVerify={invoiceAnswer,compute,claims,inspect,render}
})()
