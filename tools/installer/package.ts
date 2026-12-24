// Disposable manifest signing only. Reuse the portable build as read-only input.
import {lstatSync,mkdtempSync,readdirSync,readFileSync,writeFileSync,statfsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {check,digest} from './slots.ts'
import {activate,channel,createFixture} from './index.ts'

export function measure(folder:string){
  const input=join(folder,'manifest.json')
  check(lstatSync(folder).isDirectory()&&lstatSync(input).isFile()&&lstatSync(input).size<=4194304)
  const manifest=readFileSync(input,'utf8')
  const m=JSON.parse(manifest)
  const pin=JSON.parse(readFileSync(new URL('../intake/toolchains.json',import.meta.url),'utf8')).node
  check(m.mode==='portable'&&m.dirtyPreview===false&&m.smoke==='passed'&&m.node===pin.version&&
    m.platform==='win32-x64'&&m.electron==='44.10.1'&&/^[a-f0-9]{40}$/.test(m.revision))
  check(m.electronZipSha256==='5099bdc11c6a78edff35851491c1f8228a1c2e844e1b376eee219402c42c6011')
  check(m.sha256['ZeBot.exe']==='1b351de25beb14676416a83b93a685dc52d2eb1a8f71e8290ebbecdb9e029778'&&
    m.sha256['resources/node/node.exe']===pin.win32)
  for(const key of ['LICENSE','resources/node/LICENSE','resources/mcp/LICENSE','resources/app/package.json','smoke.txt'])
    check(Object.hasOwn(m.sha256,key))
  const remaining=new Set(Object.keys(m.sha256))
  let bytes=0
  function walk(prefix:string){
    for(const entry of readdirSync(join(folder,prefix),{withFileTypes:true})){
      const name=prefix+entry.name
      if(name==='manifest.json')continue
      if(entry.isDirectory())walk(name+'/')
      else{
        check(entry.isFile()&&remaining.delete(name))
        const data=readFileSync(join(folder,name))
        check(digest(data)===m.sha256[name])
        bytes+=data.length
      }
    }
  }
  walk('')
  check(!remaining.size)
  return {manifest,revision:m.revision,files:Object.keys(m.sha256).length,bytes}
}

if(import.meta.main){
  check(JSON.stringify(process.argv.slice(2))===JSON.stringify(['--platform','current','--test-key']))
  const root=process.env.ZEBOT_BUILD_ROOT??'D:/ZeBot-Astra/builds'
  const paths=readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory()&&/^ZeBot-.*-portable-/.test(d.name))
    .map(d=>join(root,d.name)).sort((a,b)=>lstatSync(b).birthtimeMs-lstatSync(a).birthtimeMs)
  check(paths[0])
  const {manifest,revision,files,bytes}=measure(paths[0])
  const signer=channel()
  const expires=Date.now()+3600000
  const release=signer.issue({sequence:2,schema:2,reader:2,minReader:1,expires,manifest})
  const folder=mkdtempSync(join(tmpdir(),'ze-w40-signed-'))
  const disk=statfsSync(folder)
  check(disk.bavail*disk.bsize>=2*bytes)
  const env={path:join(folder,'fixture.sqlite'),key:signer.key,now:Date.now,
    witness:()=>({epoch:8,deletion:19,holds:['uncertain']})}
  createFixture(env,signer.issue({sequence:1,schema:1,reader:2,minReader:1,expires,
    manifest:JSON.stringify({version:'1',platform:process.platform+'-'+process.arch,sha256:{fixture:digest('previous')}})}))
  const result=activate(env,release)
  check(result.writer===2)
  writeFileSync(join(folder,'release.json'),JSON.stringify(release))
  writeFileSync(join(folder,'test-key.pub'),signer.key.export({type:'spki',format:'pem'}))
  console.log(JSON.stringify({folder,revision,files,bytes,digest:digest(manifest),expires,...result}))
}
