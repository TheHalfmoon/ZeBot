// W30 reuse W06 reader.ts identity checks and exclusive report publication.
// Paths come from the native dialog only. No overwrite, network path or alternate stream.
const fs=require('node:fs')
const {isAbsolute,relative,dirname,basename,extname}=require('node:path')
const limit=4194304
function reject(){throw Error('Transfer unavailable')}
function check(file,extension){
  if(typeof file!=='string'||!isAbsolute(file)||/^[\\/]{2}/.test(file)||
     file.replace(/^[A-Za-z]:[\\/]/,'').includes(':')||extname(file).toLowerCase()!==extension||
     /[\p{Cc}\p{Cf}]/u.test(file)||basename(file).startsWith('.')||
     /^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])\./i.test(basename(file))||
     relative(dirname(file),fs.realpathSync.native(dirname(file))))reject()
}
exports.load=file=>load(file,'.json')
function load(file,extension){
  check(file,extension)
  const first=fs.lstatSync(file,{bigint:true})
  if(!first.isFile()||first.nlink!==1n||first.size>limit||relative(file,fs.realpathSync.native(file)))reject()
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0))
  try{
    const verify=()=>{
      const actual=fs.fstatSync(fd,{bigint:true})
      if(!actual.isFile()||actual.nlink!==1n||actual.size!==first.size||actual.dev!==first.dev||
         actual.ino!==first.ino||actual.mtimeNs!==first.mtimeNs)reject()
    }
    verify()
    const data=Buffer.alloc(Number(first.size)+1)
    let size=0
    while(size<data.length){
      const count=fs.readSync(fd,data,size,data.length-size,null)
      if(!count)break
      size+=count
    }
    verify()
    if(size!==Number(first.size))reject()
    return new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,size))
  }finally{fs.closeSync(fd)}
}
exports.save=(file,data)=>save(file,data,'.json')
exports.saveWorkbook=(file,data)=>save(file,data,'.xml')
function save(file,data,extension){
  check(file,extension)
  if(typeof data!=='string'||!data.length||Buffer.byteLength(data)>limit)reject()
  // Only an owner-exported transcript, comparison, worksheet or sealed memory repair file is supplied by chat-host.cjs.
  const staging=require('node:path').join(dirname(file),'ZeBot-'+require('node:crypto').randomUUID()+extension)
  const fd=fs.openSync(staging,'wx',0o600)
  const identity=fs.fstatSync(fd,{bigint:true})
  try{
    try{
      fs.writeFileSync(fd,data)
      fs.fsyncSync(fd)
    }finally{fs.closeSync(fd)}
    if(load(staging,extension)!==data)reject()
    // Hard link publishes the checked bytes atomically and fails if the
    // selected name exists. Never fall back to overwriting the destination.
    fs.linkSync(staging,file)
  }finally{
    const current=fs.lstatSync(staging,{bigint:true})
    if(current.ino!==identity.ino||current.dev!==identity.dev)reject()
    fs.unlinkSync(staging)
  }
  if(load(file,extension)!==data)reject()
  return {saved:true}
}
