// Final recovery review helper: compares each rerun probe output with the restore-review output after normalising
// temporary paths, UUIDs, random hex suffixes and timing fields. Prints differing lines per probe.
// Usage: node compare-outputs.mjs <repo>
import {readFileSync, existsSync} from 'node:fs'
import {join, resolve} from 'node:path'

const repo = resolve(process.argv[2] ?? '.')
const base = join(repo, 'docs/zebot/execution/W05-review')
const names = ['crash-matrix', 'closing-crash', 'observer-trace', 'migration-new', 'id-collision', 'closing-new', 'probes-recheck',
  'followup-recheck', 'commit-window-recheck', 'midsession-recheck', 'final-recheck', 'recheck-new', 'confirm-new', 'locking-new',
  'live-path-restore', 'double-fault-restore', 'durability-timing']
const normalise = (text) => text.replace(/^\uFEFF/, '')
  .replace(/[A-Za-z]:\\\\[^"]*?(w05-[a-z-]+-|zebot-w05-)[A-Za-z0-9]+/g, '<tmp>')
  .replace(/[A-Za-z]:\/[^"]*?(w05-[a-z-]+-|zebot-w05-)[A-Za-z0-9]+/g, '<tmp>')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
  .replace(/"(ms|elapsedMs|seconds|median|p95|max|reopenMs|durationMs|[a-zA-Z]*Ms)": [0-9.]+/g, '"$1": <n>')
  .replace(/\d+(\.\d+)? ?ms\b/g, '<n> ms')
  .split(/\r?\n/)
const read = (path) => normalise(JSON.stringify(JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')), null, 2))
const out = {}
for (const name of names) {
  const restore = join(base, 'probes-recovery-final', `${name}-out.json`)
  const locking = join(base, 'probes-restore', `${name}-out.json`)
  if (!existsSync(restore) || !existsSync(locking)) { out[name] = {missing: {final: existsSync(restore), restore: existsSync(locking)}}; continue }
  const a = read(locking)
  const b = read(restore)
  const diffs = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffs.push({line: i + 1, restore: a[i] ?? null, final: b[i] ?? null})
  out[name] = {lines: [a.length, b.length], differing: diffs.length, first: diffs.slice(0, 8)}
}
console.log(JSON.stringify(out, null, 2))
