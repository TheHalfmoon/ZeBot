// Fixed synthetic selection only. No owner commands, file writes or IPC paths.
import {fileURLToPath} from 'node:url'
import {calculateReport,identifyInvoice,verifyReport} from '../report/index.ts'
import {readInvoice} from '../report/reader.ts'

export function preview(){
  const input=readInvoice(fileURLToPath(new URL('../../fixtures/report-01.json',import.meta.url)))
  if(identifyInvoice(input).fixture!=='report-01') throw Error('unexpected fixture')
  const options={language:'en',date:'2028-02-29'} as const
  const report=calculateReport(input,options)
  if(!verifyReport(input,report,options)) throw Error('unverified preview')
  return report
}
