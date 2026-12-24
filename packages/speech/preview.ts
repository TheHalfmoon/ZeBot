// AUTH-1. W20 C05 VoiceFleet phrases, extended for exact mixed corrections.
// Planning only. Never expose this as an action endpoint or accept target manifests from speech.
type Target='phones'|'laptops'|'all'
const phrases=new Map<string,Target>([
  ['ze check all devices','all'],['زي افحص كل الأجهزة','all'],
  ['ze check phones','phones'],['زي افحص الجوالات','phones'],
  ['ze check laptops','laptops'],['زي افحص اللابتوبات','laptops'],
  ['ze check phones أقصد اللابتوبات','laptops'],
  ['ze check laptops أقصد الجوالات','phones'],
  ['زي افحص الجوالات i mean laptops','laptops'],
  ['زي افحص اللابتوبات i mean phones','phones']
])

export function previewTarget(text:string):Target|null{
  if(typeof text!=='string'||text.length>512||/[\u0000-\u001f\u007f-\u009f\p{Cf}\u2028\u2029]/u.test(text))return null
  return phrases.get(text.trim().toLowerCase())??null
}
