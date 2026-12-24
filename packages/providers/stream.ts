// Adapt W11 local.mjs's single-choice stream and providers.ts usage gates.
// Only complete OpenAI-compatible tool proposals, no execution capability.
import {amount} from '../teams/reserve.ts'
export type Context={image:string,imageTokens:number,textTokens:number,outputTokens:number,invoice:string,total:number}
function refuse():never{throw Error('Incomplete or inconsistent provider stream')}
function fields(x:unknown,keys:string[]):x is Record<string,unknown>{
  return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k))
}
export function proposalStream(model:string,context:Context){
  let started=false,id='',parts=0,args='',ended=false,usage:{input:number,output:number}|undefined
  return {
    push(frame:unknown){
      if(++parts>512||usage||!fields(frame,['id','model','choices','usage','created','object','system_fingerprint'])||
        typeof frame.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(frame.id)||
        (id&&frame.id!==id)||frame.model!==model||!Array.isArray(frame.choices))refuse()
      id=frame.id
      if(ended){
        const u=frame.usage
        if(frame.choices.length||!fields(u,['prompt_tokens','completion_tokens','total_tokens'])||
          typeof u.prompt_tokens!=='number'||typeof u.completion_tokens!=='number')refuse()
        const input=amount(u.prompt_tokens),output=amount(u.completion_tokens)
        if(!input||!output||input>context.textTokens+context.imageTokens||output>context.outputTokens||
          input+output!==u.total_tokens)refuse()
        usage={input,output}
        return
      }
      const choice=frame.choices[0]
      if(frame.usage!=null||frame.choices.length!==1||!fields(choice,['delta','index','finish_reason','logprobs'])||
        choice.index!==0||!fields(choice.delta,['role','tool_calls','content'])||
        choice.delta.content!=null||choice.delta.role!==undefined&&choice.delta.role!=='assistant')refuse()
      const calls=choice.delta.tool_calls
      if(calls!==undefined){
        if(!Array.isArray(calls)||calls.length!==1)refuse()
        const call=calls[0]
        if(!fields(call,['index','type','id','function'])||call.index!==0||
          !fields(call.function,['name','arguments'])||typeof call.function.arguments!=='string')refuse()
        if(!started){
          if(call.type!=='function'||typeof call.id!=='string'||!/^[\w-]{1,128}$/.test(call.id)||
            call.function.name!=='review')refuse()
          started=true
        }else if(call.type!==undefined||call.id!==undefined||call.function.name!==undefined)refuse()
        if(call.function.arguments.length>65536||Buffer.byteLength(args+=call.function.arguments)>65536)refuse()
      }
      if(choice.finish_reason!=null){
        if(choice.finish_reason!=='tool_calls'||!started)refuse()
        ended=true
      }
    },
    finish(){
      if(!ended||!usage)refuse()
      // Two fixed fields, no nesting or duplicate keys. JSON.parse alone
      // would erase an earlier conflicting invoice or amount.
      if(args.split(':').length!==3||!/"total"\s*:\s*(?:0|[1-9]\d*)\s*[,}]/.test(args))refuse()
      const value=JSON.parse(args)
      if(!fields(value,['invoice','total'])||value.invoice!==context.invoice||value.total!==context.total)refuse()
      return {usage,proposal:{name:'review',arguments:{invoice:context.invoice,total:context.total},image:context.image}}
    }
  }
}

// Adapt the W11 fatal UTF-8 decoder and local SSE frame boundary.
// No partial parse, multi-line data, retry or second completion.
export function eventStream(handle:{push:(frame:unknown)=>void,cancel:()=>void,finish:()=>ReturnType<ReturnType<typeof proposalStream>['finish']>['proposal']}){
  const decoder=new TextDecoder('utf8',{fatal:true})
  let tail='',done=false,closed=false,size=0
  let pending:string|undefined
  function line(value:string){
    if(value!==''){
      if(done||pending!==undefined||!value.startsWith('data:')||value.includes('\r'))refuse()
      pending=value.slice(5).trim()
      return
    }
    if(pending===undefined)return
    const data=pending
    pending=undefined
    if(data==='[DONE]'){done=true;return}
    handle.push(JSON.parse(data))
  }
  function cancel(){closed=true;handle.cancel()}
  return {
    cancel,
    write(bytes:Uint8Array){
      try{
        if(closed||!(bytes instanceof Uint8Array)||(size+=bytes.byteLength)>524288)refuse()
        const lines=(tail+decoder.decode(bytes,{stream:true})).split(/\r?\n/)
        tail=lines.pop()!
        if(tail.length>131072)refuse()
        for(const part of lines){
          if(part.length>131072)refuse()
          line(part)
        }
      }catch{cancel();refuse()}
    },
    finish(){
      try{
        if(closed)refuse()
        if(tail+decoder.decode()!==''||pending!==undefined||!done)refuse()
        closed=true
        return handle.finish()
      }catch{cancel();refuse()}
    }
  }
}
