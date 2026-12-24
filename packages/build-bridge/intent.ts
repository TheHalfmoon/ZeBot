// C08 Zain dac15f2df131f5e6c1074fd84d999c76ee749e29 zeBot.ts
// Only the local composer calls this. Routing never grants tool permissions.
// Adapt the addressed grammar as in W06. Admit just the checkout fixture.
export function routeIntent(text:string){
  if(typeof text!=='string'||text.length>256)return 'hold'
  const prefix=/^\s*(?:\/ze(?:bot)?(?=\s|$)|(?:zebot|ze|زي بوت|زيبوت)[،,:])\s*/iu.exec(text)
  const task=text.slice(prefix?.[0].length??0).trim().replace(/^build:\s+/i,'')
  if(/^(?:why|explain|how)\b|^(?:اشرح|لماذا)/iu.test(task))return 'explain'
  if(/\b(?:merge|push|release|deploy|publish)\b|انشر/iu.test(task))return 'release'
  if(/^plan\b|^خطط/iu.test(task))return 'plan'
  if(/^review\b|^راجع/iu.test(task))return 'review'
  if(/^test\b|^اختبر/iu.test(task))return 'test'
  if(/^(?:(?:please )?(?:fix|repair) (?:the )?(?:failing )?checkout(?: tests?)?|(?:أصلح|اصلح) اختبار الدفع)[.!]?$/iu.test(task))return 'edit'
  return 'hold'
}
