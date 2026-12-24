// W09 follow-up editor and O04 scheduled view. Caller supplies only the
// already authorized local page. No scheduling, recipient selection or I/O.
type Task={title:string,dueAt:number,phase:'waiting'|'running'|'checking'|'done'}
export function followUpBrief(items:readonly Task[],now:number,language:'en'|'ar',zone?:string){
  if(!Array.isArray(items)||!Number.isSafeInteger(now)||!['en','ar'].includes(language))
    throw Error('Brief unavailable')
  const ar=language==='ar'
  const date=new Intl.DateTimeFormat(ar?'ar-SA-u-ca-gregory':'en',{timeZone:zone,
    year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
  const labels={waiting:ar?'بانتظار المتابعة':'Waiting',running:ar?'قيد التنفيذ':'In progress',
    checking:ar?'قيد المراجعة':'In review',done:ar?'مكتملة':'Done'}
  const open:Task[]=items.filter(task=>task.phase!=='done').sort((a,b)=>a.dueAt-b.dueAt)
  const lines=open.map(task=>{
    if(!Number.isSafeInteger(task.dueAt)||!Object.hasOwn(labels,task.phase)||typeof task.title!=='string')
      throw Error('Invalid follow-up')
    const phase=task.dueAt<now?(ar?'متأخرة':'Overdue'):labels[task.phase]
    return phase+' · '+date.format(task.dueAt)+' · '+task.title
  })
  return {heading:ar?'ملخّص المتابعات':'Follow-up brief',lines,
    notice:ar?'المهام المحلية المعروضة فقط. لم تُرسل أي إشعارات.':'Only the local tasks shown. No notifications sent.'}
}
