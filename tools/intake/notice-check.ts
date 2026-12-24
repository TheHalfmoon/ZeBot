import {createHash} from 'node:crypto'
import {lstatSync, readFileSync} from 'node:fs'
import {join} from 'node:path'

export type Pin = {path:string, blob:string}
export type Entry = Pin & {
  unit:string, notices:Pin[], dependencies:string[], disposition:string
}

export function blob(data:Buffer) {
  return createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex')
}

// Adapted from Addat tools/source-intake/verify (safe_path and ordinary_path).
// Validate each component, including junctions, before reading any source bytes.
export function safeRelative(path:string){
  return path.split('/').every(part=>part.length>0&&
    !/[<>:"\\|?*~\x00-\x1f\x7f\ud800-\udfff]|[ .]$|^\.git$|^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part))
}
export function readOrdinary(root:string, path:string) {
  if(!safeRelative(path)) throw Error('unsafe path')
  let current=root
  if (lstatSync(current).isSymbolicLink()) throw Error('linked path')
  for (const part of path.split('/')) {
    current=join(current,part)
    if (lstatSync(current).isSymbolicLink()) throw Error('linked path')
  }
  if (!lstatSync(current).isFile()) throw Error('ordinary file required')
  return readFileSync(current)
}
export function checkedFiles(root:string,entry:Entry) {
  if (!entry.notices?.length) throw Error('notice required')
  const paths=new Set<string>()
  return [entry,...entry.notices].map((pin,index)=>{
    const key=pin.path.toLowerCase()
    if (paths.has(key)) throw Error('duplicate file')
    paths.add(key)
    const bytes=readOrdinary(root,pin.path)
    if (!bytes.length || blob(bytes)!==pin.blob)
      throw Error((index?'notice':'blob')+' mismatch '+pin.path)
    return {path:pin.path,bytes}
  })
}
