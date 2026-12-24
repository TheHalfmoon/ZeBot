// Owner-local W11 admission. Use one queue per team and route all submissions
// through it. The underlying team checks current policy, expiry and budget
// when a slot opens. Waiting jobs hold neither grants nor reservations.
import type {Assignment,createTeam} from './index.ts'

type Team=Pick<ReturnType<typeof createTeam>,'run'|'stop'>
type Reply=Awaited<ReturnType<Team['run']>>
type Job={input:Assignment,resolve:(reply:Reply)=>void,reject:(error:unknown)=>void}

export function teamQueue(team:Team){
  const active=new Set<string>(),waiting=new Map<string,Job>()
  let closed=false,scheduled=false
  function pump(){
    while(!closed&&active.size<4&&waiting.size){
      const [id,job]=waiting.entries().next().value!
      waiting.delete(id)
      active.add(id)
      void dispatch(job,id)
    }
  }
  async function dispatch(job:Job,id:string){
    try{job.resolve(await team.run(job.input))}
    catch(error){job.reject(error)}
    finally{
      active.delete(id)
      // Yield to control messages between batches, including Stop.
      if(!closed&&waiting.size&&!scheduled){
        scheduled=true
        setImmediate(()=>{scheduled=false;pump()})
      }
    }
  }
  function stop(id:string){
    const job=waiting.get(id)
    if(job){
      waiting.delete(id)
      job.reject(Error('Stopped before dispatch'))
    }else if(active.has(id))team.stop(id)
  }
  return {
    run(input:Assignment):Promise<Reply>{
      return new Promise((resolve,reject)=>{
        if(closed)throw Error('Queue closed')
        const snapshot=structuredClone(input)
        const id=snapshot.request
        if(typeof id!=='string'||!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id))throw Error('Invalid request')
        if(waiting.size>=100||active.has(id)||waiting.has(id))throw Error('Busy')
        waiting.set(id,{input:snapshot,resolve,reject})
        if(!scheduled)pump()
      })
    },
    stop,
    close(){
      closed=true
      for(const id of waiting.keys())stop(id)
      for(const id of active)stop(id)
    }
  }
}
