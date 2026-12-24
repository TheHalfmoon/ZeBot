// W13 P4. Adapt verify-bench.mjs seeded fixture order and the acceptance
// suite's private loopback peer. Measure fresh client through successful probe.
import {connectPeer} from '../../packages/mcp/session.mjs'
import {httpPeer} from '../../acceptance/W13-peer.mjs'
import {platform,release,arch,cpus,totalmem} from 'node:os'
import {randomInt} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

if(!process.env.ZEBOT_MCP_STAGE)throw Error('Isolated SDK required')
const seed=randomInt(2**32)
let state=seed
const order=Array.from({length:200},(_,i)=>i<100?'stdio':'http')
for(let i=order.length-1;i>0;i--){
  state=(Math.imul(state,1664525)+1013904223)>>>0
  const j=state%(i+1)
  ;[order[i],order[j]]=[order[j],order[i]]
}
const samples=[]
const out={seed,started:new Date().toISOString(),node:process.version,os:platform(),release:release(),arch:arch(),
  cpu:cpus()[0]?.model,memory:totalmem(),samples,summary:{},
  scope:'Windows development observation. Fresh client to ready probe, local stdio launch included. HTTP peer prestarted on loopback. No network shaping, remote or platform qualification.'}
for(const kind of order){
  let dispose,session
  const peer=kind==='stdio'?{kind}:await httpPeer({after:fn=>{dispose=fn}})
  try{
    const start=performance.now()
    session=await connectPeer(peer,()=>true)
    const result=await session.probe()
    const ms=Math.ceil((performance.now()-start)*1000)/1000
    if(result.state!=='ready'||!session.discover()['tools/echo'])throw Error('Probe failed')
    samples.push({kind,ms})
  }finally{
    try{await session?.close()}finally{await dispose?.()}
  }
}
for(const kind of ['stdio','http']){
  const values=samples.filter(s=>s.kind===kind).map(s=>s.ms).sort((a,b)=>a-b)
  const median=(values[49]+values[50])/2
  out.summary[kind]={count:values.length,min:values[0],median,p95:values[94],max:values[99]}
}
writeFileSync(join(tmpdir(),'ze-mcp-'+seed+'.json'),JSON.stringify(out,null,2)+'\n',{flag:'wx',mode:0o600})
console.log(JSON.stringify({seed,summary:out.summary}))
