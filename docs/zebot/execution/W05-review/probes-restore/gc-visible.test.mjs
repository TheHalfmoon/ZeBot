// Locking-review check: reports whether gc is exposed inside a node --test subprocess and inside a child it spawns.
import {test} from 'node:test'
import {spawnSync} from 'node:child_process'

test('gc visibility', () => {
  const child = spawnSync(process.execPath, ['-e', 'console.log(typeof globalThis.gc)'], {encoding: 'utf8'})
  console.log(JSON.stringify({testProcess: typeof globalThis.gc, execArgv: process.execArgv, spawnedChild: child.stdout.trim(), nodeOptions: process.env.NODE_OPTIONS ?? null}))
})
