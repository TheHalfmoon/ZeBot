import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {closure,noHooks,type Manifest} from './closure.ts'
import {readOrdinary} from './notice-check.ts'
export const profile=JSON.parse(readFileSync(new URL('./profile.json',import.meta.url),'utf8'))
export function sha(data:string|Buffer){return createHash('sha256').update(data).digest('hex')}
export function assertLock(lock:string,root:Manifest){
  if (sha(lock)!==profile.manifests['pnpm-lock.yaml']) throw Error('lock digest mismatch')
  noHooks(root)
  for (const field of ['dependencies','devDependencies','optionalDependencies','peerDependencies'] as const) {
    if(JSON.stringify(root[field]??{})!==JSON.stringify(profile[field]??{}))throw Error('unexpected dependency '+field)
  }
  const graph:Record<string,string[]>={}
  // Only accept the reviewed pnpm v9 document subset. The entire multi-document
  // lock is pinned above. Reject added or differently resolved snapshots.
  const body=lock.split('\n---\n').at(-1)!
  const entries=body.split('\npackages:\n')[1]!.split('\nsnapshots:\n')
  const checksums=new Map(Array.from(entries[0]!.matchAll(/^  '?([^'\n]+@[^'\n]+)'?:\n    resolution: \{integrity: (sha512-[^}]+)\}/gm),m=>[m[1],m[2]]))
  const edges=new Map<string,string[]>()
  let active=''
  for(const line of entries[1]!.split('\n')){
    const id=/^  '?(\S+?)'?:([ ]\{\})?$/.exec(line)?.[1]
    if(id){active=id;edges.set(active,[]);continue}
    if(!line.trim()||line==='    dependencies:')continue
    const dependency=/^      '?([^']+?)'?: (\S+)$/.exec(line)
    if(!dependency||!active)throw Error('unreviewed lock entry')
    edges.get(active)!.push(dependency[1]+'@'+dependency[2])
  }
  if (checksums.size!==profile.closure.length||edges.size!==checksums.size)throw Error('incomplete closure')
  for(const pkg of profile.closure){
    if(checksums.get(pkg.id)!==pkg.integrity)throw Error('archive integrity '+pkg.id)
    if(JSON.stringify(edges.get(pkg.id))!==JSON.stringify(pkg.needs))throw Error('dependency mismatch '+pkg.id)
    graph[pkg.id]=pkg.needs
  }
  if (closure(graph,profile.roots).length!==profile.closure.length)throw Error('unreachable dependency')
}
export function verifyManifests(root:string,files:string[]){
  const expected=Object.keys(profile.manifests).sort()
  if (files.sort().join()!==expected.join()) throw Error('workspace manifest set changed')
  for(const file of files){
    if (sha(readOrdinary(root,file))!==profile.manifests[file]) throw Error('manifest digest mismatch '+file)
  }
}
