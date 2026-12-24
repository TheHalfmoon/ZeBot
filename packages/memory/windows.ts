// Windows synthetic profile only. Adapt Nod identity.ts binding, refusal to
// regenerate missing key material and zeroing. See PROVENANCE.md.
import {createHash,randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {existsSync,lstatSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {Owner} from '../../apps/owner/index.ts'
import {openOwnerMemory} from './index.ts'

type Settings=Omit<Parameters<typeof openOwnerMemory>[1],'key'> & {
  profile:string,subject:string,envelope:string,create?:boolean
}
function denied():never{throw Error('Windows memory unavailable')}

// Use .NET Framework CurrentUser DPAPI via a fixed, noninteractive system
// executable. Only raw bytes travel in the anonymous pipes. No profile input
// is inserted into command text, environment variables or error messages.
export function dpapi(protect:boolean,binding:Buffer,value:Buffer){
  const root=process.env.SystemRoot
  if(process.platform!=='win32'||!root)denied()
  const script=`
    $ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $stream=[System.IO.MemoryStream]::new()
    [Console]::OpenStandardInput().CopyTo($stream)
    $bytes=$stream.ToArray()
    $entropy=[byte[]]$bytes[0..31]
    $payload=[byte[]]$bytes[32..($bytes.Length-1)]
    $scope=[System.Security.Cryptography.DataProtectionScope]::CurrentUser
    $out=[System.Security.Cryptography.ProtectedData]::${protect?'Protect':'Unprotect'}($payload,$entropy,$scope)
    [Console]::OpenStandardOutput().Write($out,0,$out.Length)
  `
  const input=Buffer.concat([binding,value])
  try {
    const result=spawnSync(join(root,'System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:15000,maxBuffer:8192,input,cwd:root,
       env:{SystemRoot:root,windir:root,Path:join(root,'System32')}})
    if(result.status!==0||result.stderr?.length||!result.stdout||
        (protect?result.stdout.length<=32:result.stdout.length!==32)){
      result.stdout?.fill(0)
      denied()
    }
    return result.stdout
  }finally{input.fill(0)}
}

// Trusted owner supplies stable identity and dedicated private local paths.
// Explicit provisioning requires a brand-new profile. Restore never provisions.
export function openWindowsMemory(owner:Owner,config:Settings){
  const {workspace,profile,subject,envelope,file,ledger,now,source,grantFor}=config
  const actor={workspace,subject}
  const authorized=()=>owner.memoryAllowed(workspace,subject,grantFor({...actor}))
  if(process.platform!=='win32'||![workspace,profile,subject].every(v=>typeof v==='string'&&/^[\w-]{1,80}$/.test(v))||
      !authorized())denied()
  const fresh=config.create===true
  for(const path of [envelope,file,ledger]){
    if(!/^[A-Za-z]:[\\/]/.test(path)||path.slice(2).includes(':')||existsSync(path)===fresh)denied()
    if(!fresh){
      const stat=lstatSync(path)
      if(!stat.isFile()||stat.nlink!==1||(path===envelope&&(stat.size<=32||stat.size>8192)))denied()
    }
  }
  const binding=createHash('sha256').update(JSON.stringify(['ZeBot.memory.dpapi.v1',workspace,profile,subject])).digest()
  const key=fresh?randomBytes(32):dpapi(false,binding,readFileSync(envelope))
  try {
    if(fresh){
      const wrapped=dpapi(true,binding,key)
      if(!authorized())denied()
      writeFileSync(envelope,wrapped,{flag:'wx',mode:0o600,flush:true})
    }
    if(!authorized())denied()
    return openOwnerMemory(owner,{anchor:config.anchor,recoveryOwner:actor,workspace,file,ledger,key,now,source,
      grantFor:member=>member.workspace===workspace&&member.subject===subject?grantFor(member):''})
  }finally{key.fill(0)}
}
