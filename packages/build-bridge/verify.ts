// C42 Ascout f9b539c6449277fa6c25021cd7a94ae5bf093b88 src/evidence/manifest.ts
// Apache-2.0. Adapt manifest_sha256 only. This local evidence is unsigned.
import {hash} from 'node:crypto'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Turn} from './turn.ts'

const digest=(text:string)=>hash('sha256',text)
// One inert configuration file. Never execute, import or interpolate
// worker code. A clean replay uses the owner's copy of the frozen base.
export function verify(turn:Turn,original:string,after:string){
  const allowed=['{"discount":"add"}\n','{"discount":"subtract"}\n']
  if(!allowed.includes(original)||!allowed.includes(after)||digest(original)!==turn.base)return
  const dir=mkdtempSync(join(tmpdir(),'ze-retest-'))
  try{
    const path=join(dir,'checkout.json')
    const checkout=(gross:number,discount:number)=>{
      const op=JSON.parse(readFileSync(path,'utf8')).discount
      return op==='add'?gross+discount:gross-discount
    }
    writeFileSync(path,original,{flag:'wx'})
    const before={actual:checkout(100,10),expected:90}
    if(before.actual===before.expected)return
    writeFileSync(path,after)
    const retest={actual:checkout(100,10),expected:90}
    const regression=checkout(17,0)===17&&checkout(42,42)===0
    if(retest.actual!==retest.expected||!regression)return
    const diff='--- a/checkout.json\n+++ b/checkout.json\n@@ -1 +1 @@\n-'+original+'+'+after
    const manifest={turn,before,after:retest,regression,diff,digest:digest(after)}
    return {...manifest,manifest_sha256:digest(JSON.stringify(manifest))}
  }finally{rmSync(dir,{recursive:true,force:true})}
}
