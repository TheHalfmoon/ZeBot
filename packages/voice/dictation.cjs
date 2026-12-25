// AUTH-1. C10 capture lifecycle, adapted to a single Windows dictation
// request. Reuse W06 frame liveness. No audio or text goes to disk here.
const {spawn}=require('node:child_process')
const {join}=require('node:path')
const valid=id=>typeof id==='string'&&/^(en|ar)-[A-Z]{2}$/.test(id)
function windows(mode,culture,signal,text){
  const win=process.env.SystemRoot
  if(process.platform!=='win32'||!win||!['listen','list','speak'].includes(mode)||
    ((mode==='listen'||mode==='speak')&&!valid(culture)))throw Error('Unavailable')
  const exe=join(win,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const args=['-NoLogo','-NoProfile','-NonInteractive','-File',join(__dirname,'dictation.ps1'),'-Mode',mode]
  if(mode==='listen'||mode==='speak')args.push('-Language',culture)
  if(mode==='speak')args.push('-TextOrPath',String(text||'').slice(0,1024))
  return new Promise((resolve,reject)=>{
    const worker=spawn(exe,args,{cwd:win,windowsHide:true,signal,stdio:['ignore','pipe','ignore']})
    let raw=''
    worker.stdout.setEncoding('utf8')
    worker.stdout.on('data',s=>{
      if(raw.length+s.length>12288){worker.kill();reject(Error('Unavailable'));return}
      raw+=s
    })
    worker.once('error',reject)
    worker.once('close',code=>{
      if(code!==0)return reject(Error('Unavailable'))
      try{resolve(JSON.parse(raw))}catch{reject(Error('Unavailable'))}
    })
  })
}
function dictation(confirm,focused,execute=windows,watchBlur){
  let active
  function cancel(){
    const last=active
    active=undefined
    last?.abort()
    return {state:'cancelled'}
  }
  async function run({mode,culture,text},authorized){
    if(mode==='cancel')return cancel()
    if(active||!['list','listen','speak'].includes(mode)||!authorized())return {state:'unavailable'}
    const turn=new AbortController()
    active=turn
    const current=()=>active===turn&&!turn.signal.aborted&&authorized()
    let timer,watch,unwatch
    try{
      if(mode==='listen'){
        if(!valid(culture)||!focused()||await confirm(culture)!==true||!current()||!focused())
          return {state:'cancelled'}
        unwatch=watchBlur?.(()=>{if(active===turn)cancel()})
        if(!current()||!focused())return {state:'cancelled'}
      }
      if(mode==='speak'){
        if(!valid(culture)||typeof text!=='string'||!text.trim()||text.length>1024)return {state:'unavailable'}
      }
      watch=setInterval(()=>{
        if(active===turn&&(!current()||(mode==='listen'&&!focused())))cancel()
      },100)
      timer=setTimeout(()=>turn.abort(),mode==='listen'?20000:mode==='speak'?30000:10000)
      const result=await execute(mode,culture,turn.signal,text)
      if(!current())return {state:'cancelled'}
      if(mode==='list'&&Array.isArray(result)&&result.length<=32&&result.every(valid))
        return {state:'ready',cultures:[...new Set(result)]}
      if(mode==='speak'&&result?.spoken===true)
        return {state:'spoken',culture,voice:result.voice||''}
      if(mode==='listen'&&focused()&&result?.culture===culture&&typeof result.text==='string'&&
        result.text.trim()&&result.text.length<=2048&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(result.text))
        return {state:'review',text:result.text.trim()}
      return {state:'unavailable'}
    }catch{return {state:active===turn?'unavailable':'cancelled'}}
    finally{
      unwatch?.()
      clearTimeout(timer)
      clearInterval(watch)
      if(active===turn)cancel()
    }
  }
  return {run,cancel}
}
module.exports={dictation}
