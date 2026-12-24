// Independent synthetic reader. Adapt W19.authorized session setup with a
// new process-local W04 connection. W05 remains the membership authority.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {hash} from 'node:crypto'
import {openOwner} from '../apps/owner/index.ts'
import {openConversation} from '../apps/shell/index.ts'
import {ConnectionRegistry,SessionTable} from '../packages/policy/session.ts'
import {Keyring} from '../packages/policy/keyring.ts'

const root=process.argv[2],workspace='demo',principal='alice',account='one'
const identity={workspace,principal,account,bot:'ze',botRevision:'1',subject:'operator',epoch:'7',
  handle:'review-window',channel:'desktop',generation:'1',applicationKeyRef:'oskey:reader',
  osAccount:principal,profileUnlocked:true,displayName:'Reviewer'}
const connections=new ConnectionRegistry(Date.now)
const sessions=new SessionTable([identity])
const ring=new Keyring([{ref:identity.applicationKeyRef,owner:principal,locked:false}])
const connection=connections.issue(principal,identity.channel)
const owner=openOwner({database:join(root,'data','owner.sqlite'),witnessDirectory:join(root,'witness'),
  workspace,ownerKey:'demo-key',profile:'profile-synthetic',wallClock:()=>1000})
const authorized=()=>sessions.resolve(identity,connections.lookup(connection),
  scope=>scope===workspace?'7':undefined,ref=>ring.isUnlocked(ref)).ok
let reader
try{
  const observed=hash('sha256',readFileSync(join(root,'invoice.csv')))
  reader=openConversation({file:join(root,'thread.sqlite'),owner,workspace,principal,account,thread:'personal',authorized})
  const {artifact,task,revision,phase}=reader.resumeTask('invoice',3,observed)
  process.stdout.write(JSON.stringify({artifact,task,revision,phase}))
}catch(error){
  if(error.message!=='Conversation unavailable')throw error
  process.stdout.write(JSON.stringify({refused:true}))
}finally{
  reader?.close()
  connections.close(connection)
  owner.close()
}
