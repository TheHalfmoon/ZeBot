// Reuse W06 bounded ordinary-file reader and O01 selection limits.
// Return plain text for explicit quotation. Never issue a reusable file handle.
import {basename,extname,isAbsolute} from 'node:path'
import {readInvoice,MAX_INPUT} from './reader.ts'
import {unsafe} from '../memory/indexer.ts'
import extensions from './extensions.cjs'

export function documents(paths){
  if(!Array.isArray(paths)||!paths.length||paths.length>3)throw Error('Selection')
  const names=new Set()
  let remaining=MAX_INPUT
  return paths.map(path=>{
    const name=basename(path)
    const key=name.normalize('NFC').toLowerCase()
    if(!isAbsolute(path)||names.has(key)||name.length>120||name.startsWith('.')||
       /[\p{Cc}\p{Cf}]/u.test(name)||!extensions.includes(extname(key).slice(1)))throw Error('Name')
    names.add(key)
    const bytes=readInvoice(path)
    remaining-=bytes.length
    if(remaining<0)throw Error('Limit')
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n?/g,'\n')
    if(unsafe(name,text)||!text.trim()||/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text))
      throw Error('Unsupported content')
    return {name,text}
  })
}
