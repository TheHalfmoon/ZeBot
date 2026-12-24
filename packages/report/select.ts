// Owner only. Supply the one path returned by a user-approved native file picker.
// Return the reviewed fixture identity and C22-style current SHA-256, never a path.
import {isAbsolute} from 'node:path'
import {readInvoice} from './reader.ts'
import {identifyInvoice} from './index.ts'

export function selectInvoice(input:string){
  if(!isAbsolute(input)) throw Error('FILE')
  return identifyInvoice(readInvoice(input))
}

if(import.meta.main){
  try {
    if(process.argv.length!==3) throw Error('FILE')
    console.log(JSON.stringify(selectInvoice(process.argv[2]!)))
  } catch {
    console.error('UNSUPPORTED_FILE')
    process.exitCode=1
  }
}
