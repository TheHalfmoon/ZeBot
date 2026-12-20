import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'

// The lock holds no application data. OS process loss releases it automatically.
export function claim(root:string){
  const lock=new DatabaseSync(join(root,'writer.lock'),{allowExtension:false})
  try{lock.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE')}
  catch(error){lock.close();throw error}
  return ()=>lock.close()
}

if(import.meta.main){
  const [role,root]=process.argv.slice(2)
  if(!process.send||!root)throw Error('fixture IPC required')
  if(role==='bridge'){
    let pending:unknown
    process.on('message',(m:{type:string,views?:unknown,ms?:number})=>{
      if(m.type==='requests'&&!pending){
        process.send!({type:'forward',views:m.views})
      }else if(m.type==='accepted'){
        pending=m
        process.send!({type:'holding',ms:m.ms})
      }else if(m.type==='deliver'&&pending)process.send!(pending)
      else throw Error('unexpected bridge command')
    })
  }else if(role==='ar'||role==='en'){
    process.on('message',(view:'close'|{command:string})=>{
      if(view==='close')process.disconnect()
      else if(typeof view.command==='string')process.send!(view)
      else throw Error('missing request')
    })
  }else throw Error('unknown role')
}
