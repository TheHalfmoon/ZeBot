// Restore-review copy of probes-locking/holder-gc.mjs. Changes: the probe directory and the added variant
// mainHoldExposeGcAsInTest, which starts the holder with --expose-gc as acceptance/W05.test.mjs now does.
// Locking-review probe L1 (W05-R43), adapted from probes-migration/holder-gc.mjs. Changes: the probe directory,
// five rounds by default, a further check 5 s after 'holding', and a check that the holder is still alive.
// Runs the AW05 sequence (holder prints 'holding', then a second owner is opened) with:
// - main.ts hold, no forced GC (as in the acceptance test)
// - main.ts hold with forced full GCs every 200 ms in the holder (--expose-gc and gc-preload.mjs)
// - a holder that keeps a reference to its owner, with the same forced GCs (control)
// Usage: node holder-gc.mjs <repo> [rounds]
import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'

const repo = resolve(process.argv[2] ?? '.')
const rounds = Number(process.argv[3] ?? 5)
const here = join(repo, 'docs/zebot/execution/W05-review/probes-recovery-final')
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
    : variant === 'mainHoldExposeGcAsInTest' ? ['--expose-gc', 'apps/owner/main.ts', 'hold']
    : variant === 'mainHoldForcedGc' ? [...gcFlags, 'apps/owner/main.ts', 'hold']
      : [...gcFlags, join(here, 'retaining-holder.mjs'), repo, p.database, p.witness]
  if (variant !== 'retainingHolderForcedGc') {
    args.push('--database', p.database, '--witness', p.witness, '--workspace', fixture.workspace, '--owner-key', fixture.ownerKey,
      '--profile', fixture.profile, '--wall', String(fixture.clock.wall), '--fixture', 'fixtures/W05.json')
  }
  const holder = spawn(process.execPath, args, {cwd: repo, stdio: ['pipe', 'pipe', 'pipe']})
  let exited = false
  holder.on('exit', () => { exited = true })
  await new Promise((resolveHolding, reject) => {
    const timer = setTimeout(() => reject(Error('holder did not report holding')), 30_000)
    holder.stdout.on('data', (chunk) => { if (String(chunk).includes('holding')) { clearTimeout(timer); resolveHolding() } })
    holder.on('exit', (code) => { clearTimeout(timer); reject(Error('holder exited ' + code)) })
  })
  const immediately = tryOpen(p)
  await new Promise((r) => setTimeout(r, 1500))
  const after1500ms = tryOpen(p)
  await new Promise((r) => setTimeout(r, 3500))
  const after5000ms = tryOpen(p)
  const holderAliveAt5000ms = !exited
  holder.kill()
  if (!exited) await new Promise((r) => holder.on('exit', r))
  const afterKill = tryOpen(p)
  return {immediately, after1500ms, after5000ms, holderAliveAt5000ms, afterKill}
}
function tryOpen(p) {
  try { const g = open(p); g.close(); return 'second owner opened' } catch (error) { return 'refused: ' + error.message }
}

const out = {}
for (const variant of ['mainHold', 'mainHoldExposeGcAsInTest', 'mainHoldForcedGc', 'retainingHolderForcedGc']) {
  out[variant] = []
  for (let i = 0; i < rounds; i++) out[variant].push(await round(variant))
}
const summary = {}
for (const [variant, list] of Object.entries(out)) {
  summary[variant] = {rounds: list.length,
    refusedImmediately: list.filter((r) => r.immediately.startsWith('refused')).length,
    refusedAt1500ms: list.filter((r) => r.after1500ms.startsWith('refused')).length,
    refusedAt5000ms: list.filter((r) => r.after5000ms.startsWith('refused')).length,
    holderAlive: list.filter((r) => r.holderAliveAt5000ms).length,
    openedAfterKill: list.filter((r) => r.afterKill === 'second owner opened').length}
}
console.log(JSON.stringify({summary, rounds: out}, null, 2))
