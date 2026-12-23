// W04 ConnectionRegistry and W02 senderWindow adapted for an isolated Electron preload.
const {randomUUID}=require('node:crypto')
const {reportIntent}=require('./intent.cjs')

exports.reportBridge=function(view,page,clock=()=>performance.now()){
  let current
  function owned(event){
    return !view.isDestroyed() && event.sender===view && event.senderFrame &&
      event.senderFrame===view.mainFrame && event.senderFrame.url===page
  }
  const revoke=()=>{current=undefined}
  return {
    revoke,
    issue(event){
      if(!owned(event)||current) throw Error('Denied')
      current={token:randomUUID(),frame:event.senderFrame,sequence:0,last:clock()}
      return current.token
    },
    authenticate(event,envelope,chat=false){
      const now=clock()
      if(!current || !owned(event) || current.frame!==event.senderFrame ||
         envelope?.token!==current.token || envelope.sequence!==current.sequence+1 ||
         now<current.last || now-current.last>=900000) throw Error('Denied')
      current.sequence++
      current.last=now
      const session=current
      const valid=()=>{
        try{
          const age=clock()-session.last
          if(current===session&&owned(event)&&session.frame===event.senderFrame&&age>=0&&age<900000)return true
        }catch{/* The frame may have been destroyed. */}
        if(current===session)revoke()
        return false
      }
      if(chat)return {valid}
      const payload=envelope.payload
      if(payload==='documents'||payload==='attach'||payload==='example'||payload==='choose'||payload==='reset'||payload==='pending'||payload==='history') return {action:payload,valid}
      return {...reportIntent(payload),valid}
    }
  }
}
