// Locking-review helper: compares each copied probe output with the migration-review output after normalising
// temporary paths, UUIDs, random hex suffixes and timing fields. Prints differing lines per probe.
// Usage: node compare-outputs.mjs <repo>
import {readFileSync, existsSync} from 'node:fs'
import {join, resolve} from 'node:path'

const repo = resolve(process.argv[2] ?? '.')
const base = join(repo, 'docs/zebot/execution/W05-review')
const names = ['crash-matrix', 'closing-crash', 'observer-trace', 'migration-M1', 'migration-M2', 'migration-M3', 'migration-M4', 'id-collision',
  'closing-K1', 'closing-K2', 'closing-K3', 'probes-recheck', 'followup-recheck', 'commit-window-recheck', 'midsession-recheck', 'final-recheck',
  'recheck-new', 'confirm-new', 'durability-timing']
const normalise = (text) => text.replace(/^\uFEFF/, '')
  .replace(/[A-Za-z]:\\\\[^"]*?(w05-[a-z-]+-|zebot-w05-)[A-Za-z0-9]+/g, '<tmp>')
  .replace(/[A-Za-z]:\/[^"]*?(w05-[a-z-]+-|zebot-w05-)[A-Za-z0-9]+/g, '<tmp>')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
  .replace(/"(ms|elapsedMs|seconds|median|p95|max|reopenMs|durationMs|[a-zA-Z]*Ms)": [0-9.]+/g, '"$1": <n>')
  .replace(/\d+(\.\d+)? ?ms\b/g, '<n> ms')
  .split(/\r?\n/)
// The migration review split migration-new and closing-new into one file per probe; this review ran each script once.
const split = {'migration-M1': ['migration-new', 'M1-upgrade-on-open'], 'migration-M2': ['migration-new', 'M2-interrupted-upgrade'],
  'migration-M3': ['migration-new', 'M3-restore'], 'migration-M4': ['migration-new', 'M4-compensation-id-collisions'],
  'closing-K1': ['closing-new', 'K1-compensation-after-unsent-cancellation'], 'closing-K2': ['closing-new', 'K2-index-uniqueness'],
  'closing-K3': ['closing-new', 'K3-database-with-earlier-index']}
function mineText(name) {
  if (!split[name]) return readFileSync(join(base, 'probes-locking', `${name}-out.json`), 'utf8')
  const [file, key] = split[name]
  const combined = JSON.parse(readFileSync(join(base, 'probes-locking', `${file}-out.json`), 'utf8').replace(/^\uFEFF/, ''))
  return JSON.stringify({[key]: combined[key]}, null, 2)
}
const out = {}
for (const name of names) {
  const mine = join(base, 'probes-locking', `${(split[name]?.[0]) ?? name}-out.json`)
  const theirs = join(base, 'probes-migration', `${name}-out.json`)
  if (!existsSync(mine) || !existsSync(theirs)) { out[name] = {missing: {mine: existsSync(mine), theirs: existsSync(theirs)}}; continue }
  const a = normalise(JSON.stringify(JSON.parse(readFileSync(theirs, 'utf8').replace(/^\uFEFF/, '')), null, 2))
  const b = normalise(JSON.stringify(JSON.parse(mineText(name).replace(/^\uFEFF/, '')), null, 2))
  const diffs = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffs.push({line: i + 1, migration: a[i] ?? null, locking: b[i] ?? null})
  out[name] = {lines: [a.length, b.length], differing: diffs.length, first: diffs.slice(0, 6)}
}
console.log(JSON.stringify(out, null, 2))
