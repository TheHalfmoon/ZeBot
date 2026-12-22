// Migration-review probe G1: does the single-owner lock held by `apps/owner/main.ts hold` survive garbage
// collection? Runs the AW05 sequence (holder prints 'holding', then a second owner is opened) with:
// - main.ts hold, no forced GC (as in the acceptance test)
// - main.ts hold with forced full GCs in the holder (--expose-gc and a preload that calls gc())
// - a holder that keeps a reference to its owner, with the same forced GCs (control)
// Usage: node holder-gc.mjs <repo> [rounds]
import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'

const repo = resolve(process.argv[2] ?? '.')
const rounds = Number(process.argv[3] ?? 3)
const here = join(repo, 'docs/zebot/execution/W05-review/probes-migration')
const {openOwner} = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))

function place() {
  const root = mkdtempSync(join(tmpdir(), 'w05-holder-gc-'))
  mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
  return {witness: join(root, 'protected'), database: join(root, 'data', 'owner.sqlite')}
}
const open = (p) => openOwner({database: p.database, witnessDirectory: p.witness, workspace: fixture.workspace, ownerKey: fixture.ownerKey,
  profile: fixture.profile, wallClock: () => fixture.clock.wall})

async function round(variant) {
  const p = place()
  open(p).close()
  const gcFlags = ['--expose-gc', '--import', pathToFileURL(join(here, 'gc-preload.mjs')).href]
  const args = variant === 'mainHold' ? ['apps/owner/main.ts', 'hold']
    : variant === 'mainHoldForcedGc' ? [...gcFlags, 'apps/owner/main.ts', 'hold']
      : [...gcFlags, join(here, 'retaining-holder.mjs'), repo, p.database, p.witness]
  if (variant !== 'retainingHolderForcedGc') {
    args.push('--database', p.database, '--witness', p.witness, '--workspace', fixture.workspace, '--owner-key', fixture.ownerKey,
      '--profile', fixture.profile, '--wall', String(fixture.clock.wall), '--fixture', 'fixtures/W05.json')
  }
  const holder = spawn(process.execPath, args, {cwd: repo, stdio: ['pipe', 'pipe', 'pipe']})
  await new Promise((resolveHolding, reject) => {
    holder.stdout.on('data', (chunk) => { if (String(chunk).includes('holding')) resolveHolding() })
    holder.on('exit', (code) => reject(Error('holder exited ' + code)))
  })
  const immediately = tryOpen(p)
  await new Promise((r) => setTimeout(r, 1500))
  const after1500ms = tryOpen(p)
  holder.kill()
  await new Promise((r) => holder.on('exit', r))
  return {immediately, after1500ms}
}
function tryOpen(p) {
  try { const g = open(p); g.close(); return 'second owner opened' } catch (error) { return 'refused: ' + error.message }
}

const out = {}
for (const variant of ['mainHold', 'mainHoldForcedGc', 'retainingHolderForcedGc']) {
  out[variant] = []
  for (let i = 0; i < rounds; i++) out[variant].push(await round(variant))
}
console.log(JSON.stringify(out, null, 2))
