// Test-only companion for a byte-for-byte copy of the W13 session module.
// Adapt Q13's synthetic HTTP response interception to the SDK line framing.
// This file is never packaged. Only record method names from this test.
import {createInterface} from 'node:readline'
import {appendFileSync,readFileSync} from 'node:fs'
const mode=readFileSync(new URL('./case.txt',import.meta.url),'utf8')
let pages=0
for await(const line of createInterface({input:process.stdin})){
  const {method,id,params}=JSON.parse(line)
  appendFileSync(new URL('./methods.txt',import.meta.url),method+'\n')
  if(id===undefined)continue
  const send=body=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...body})+'\n')
  if(method==='initialize'){
    send({result:{protocolVersion:mode==='version'?'1900-01-01':params.protocolVersion,
      capabilities:{tools:{}},serverInfo:{name:'local-fixture',version:'1.0.0'}}})
  }else if(method==='tools/list'){
    const changed=++pages>2
    if(!params?.cursor){
      if(changed&&mode==='malformed'){
        process.stdout.write('not-json\n')
        process.exitCode=0
        break
      }
      send({result:{tools:[],nextCursor:'second'}})
    }else if(changed&&mode==='expired'){
      send({error:{code:-32602,message:'Expired cursor'}})
    }else{
      const name=changed&&mode==='renamed'?'renamed':'echo'
      send({result:{tools:[{name,inputSchema:{type:'object',properties:{}}}],
        ...(changed&&mode==='repeated'?{nextCursor:'second'}:{})}})
    }
  }else if(method==='tools/call'&&mode==='lost'){
    process.exit(0)
  }else send({error:{code:-32601,message:'Unsupported'}})
}
process.exit(0)
