import {closure} from './closure.ts'
export function compose(dependencies:Record<string,string[]>,requested:string[],verified:string[]){
  return closure(dependencies,requested).map(name=>{
    if (!verified.includes(name)||!/^@zebot\/[a-z][a-z0-9-]*$/.test(name))throw Error('ineligible feature '+name)
    return 'export { factory as feature_'+name.slice(7).replaceAll('-','_')+' } from '+JSON.stringify(name)
  }).join('\n')
}
