import {existsSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {readOrdinary} from './notice-check.ts'
export type Manifest = {
  name:string, private:boolean, scripts?:Record<string,string>,
  dependencies?:Record<string,string>,devDependencies?:Record<string,string>,
  optionalDependencies?:Record<string,string>,peerDependencies?:Record<string,string>
}
export function noHooks(m:Manifest) {
  for (const hook of Object.keys(m.scripts??{})) {
    if (/^(?:pnpm:devPreinstall|(?:pre|post)?(?:install|prepare|pack)|prepublish)$/i.test(hook))
      throw Error('unreviewed lifecycle '+hook)
  }
}
export function workspaceNames(items:{path:string,manifest:Manifest}[]) {
  const seen=new Set<string>()
  for(const {path,manifest:m} of items){
    if (!m.private || !/^@zebot\/[a-z][a-z0-9-]*$/.test(m.name) ||
        m.name!=='@zebot/'+path.split('/').at(-1)) throw Error('package scope '+path)
    if (seen.has(m.name)) throw Error('duplicate package '+m.name)
    seen.add(m.name)
    noHooks(m)
  }
  return [...seen].sort()
}
export function members(root:string) {
  const items=[]
  for (const area of ['apps','packages','labs','tools']) {
    if (!existsSync(join(root,area))) continue
    for (const dir of readdirSync(join(root,area),{withFileTypes:true})){
      if (dir.isSymbolicLink()) throw Error('linked path')
      const path=area+'/'+dir.name
      const file=path+'/package.json'
      if (dir.isDirectory() && existsSync(join(root,file))) {
        const manifest:Manifest=JSON.parse(readOrdinary(root,file).toString())
        items.push({path,manifest})
      }
    }
  }
  workspaceNames(items)
  return items
}

export function closure(graph:Record<string,string[]>,roots:string[]) {
  const done=new Set<string>(), stack=new Set<string>()
  function visit(k:string){
    if(done.has(k))return
    if(stack.has(k))throw Error('cyclic dependency '+k)
    if(!Object.hasOwn(graph,k))throw Error('missing dependency '+k)
    stack.add(k)
    graph[k]!.forEach(visit)
    stack.delete(k)
    done.add(k)
  }
  roots.forEach(visit)
  return [...done]
}
