// Reuse W30 private store and W11 loopback routes. Only this owner finishes a turn.
import {openChat} from './chat.mjs'
import * as local from '../../packages/teams/local.mjs'

export function controller(root,emit,adapter=local){
  const store=openChat(root)
  let active
  function stop(){
    const job=active
    if(!job)return store.run()
    active=undefined
    job.abort.abort()
    return store.run({op:'abort',text:job.text.slice(0,1048576)})
  }
  async function stream(state,job){
    const {model,provider,instructions}=state.current.bot
    const messages=state.messages.filter(m=>!m.interrupted).map(({role,content})=>({role,content}))
    messages.unshift({role:'system',content:instructions?.trim()||'You are Ze, a helpful local assistant. Reply in the language of the question. You cannot perform external actions.'})
    try{
      const text=await adapter.generate({model,provider,messages,signal:job.abort.signal,onToken:delta=>{
        if(active!==job)return
        job.text+=delta
        if(job.text.length>1048576)throw Error('Response limit')
        emit({delta})
      }})
      if(active!==job)return
      const final=store.run({op:'finish',text})
      active=undefined
      emit({state:final})
    }catch(error){
      if(active===job)emit({state:stop(),error:error.code??'UNAVAILABLE'})
    }
  }
  async function run(command){
    if(!command||typeof command.op!=='string'||['abort','finish'].includes(command.op))throw Error('Denied')
    if(command.op==='models')return adapter.models(command.provider)
    if(command.op==='stop')return stop()
    const state=store.run(command)
    if(['start','retry'].includes(command.op)){
      active={abort:new AbortController(),text:''}
      void stream(state,active)
    }
    return state
  }
  return {run,close(){if(active)stop();store.close()}}
}
