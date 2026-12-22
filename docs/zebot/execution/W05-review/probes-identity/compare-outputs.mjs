// Identity review helper: compares rerun probe outputs with probes-recovery-final after normalising temporary
// paths, UUIDs, identifiers and timing fields. Usage: node compare-outputs.mjs <repo>
import {readFileSync, existsSync} from 'node:fs'
import {join, resolve} from 'node:path'

const base = join(resolve(process.argv[2] ?? '.'), 'docs/zebot/execution/W05-review')
const names = ['restore-new-R1', 'restore-new-R2', 'restore-new-R3', 'restore-new-R4', 'observer-trace']
const normalise = (text) => text.replace(/^\uFEFF/, '')
  .replace(/[A-Za-z]:\\\\[^"]*?(w05-[a-z-]+-|zebot-w05-)[A-Za-z0-9]+/g, '<tmp>')
  .replace(/[A-Za-z]:\/[^"]*?(w05-[a-z-]+-|zebot-w05-)[A-Za-z0-9]+/g, '<tmp>')
  .replace(/W0[A-Z0-9]{3}~\d/g, '<short>')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>')
  .replace(/"(ms|[a-zA-Z]*Ms)": [0-9.]+/g, '"$1": <n>')
  .split(/\r?\n/)
const read = (path) => normalise(JSON.stringify(JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')), null, 2))
const out = {}
for (const name of names) {
  const previous = join(base, 'probes-recovery-final', `${name}-out.json`)
  const current = join(base, 'probes-identity', `${name}-out.json`)
  if (!existsSync(previous) || !existsSync(current)) { out[name] = {missing: {previous: existsSync(previous), current: existsSync(current)}}; continue }
  const a = read(previous)
  const b = read(current)
  const diffs = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) diffs.push({line: i + 1, previous: a[i] ?? null, current: b[i] ?? null})
  out[name] = {lines: [a.length, b.length], differing: diffs.length, first: diffs.slice(0, 6)}
}
console.log(JSON.stringify(out, null, 2))
