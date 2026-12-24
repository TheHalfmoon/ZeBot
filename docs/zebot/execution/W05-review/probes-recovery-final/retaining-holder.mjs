// Control holder for holder-gc.mjs: opens the owner like apps/owner/main.ts hold, but keeps a reference to it.
// Usage: node --expose-gc --import ./gc-preload.mjs retaining-holder.mjs <repo> <database> <witness>
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const [repo, database, witnessDirectory] = process.argv.slice(2)
const {openOwner} = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
globalThis.retainedOwner = openOwner({database, witnessDirectory, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => fixture.clock.wall})
console.log('holding')
setInterval(() => {}, 1000)
process.stdin.resume()
