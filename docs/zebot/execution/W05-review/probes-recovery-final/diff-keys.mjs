// Final recovery review helper: lists the second-level keys of a probe output that differ between probes-restore and
// probes-recovery-final after normalising UUIDs, temporary directory names and timing fields.
// Usage: node diff-keys.mjs <repo> <probe-name>
import {readFileSync} from 'node:fs'
import {join, resolve} from 'node:path'

const base = join(resolve(process.argv[2] ?? '.'), 'docs/zebot/execution/W05-review')
const read = (dir) => JSON.parse(readFileSync(join(base, dir, `${process.argv[3]}-out.json`), 'utf8').replace(/^\uFEFF/, ''))
const a = read('probes-restore')
const b = read('probes-recovery-final')
const n = (value) => JSON.stringify(value ?? null).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'U').replace(/w05-[a-z-]+-[A-Za-z0-9]+/g, 'T')
  .replace(/"[a-zA-Z]*Ms":[0-9.]+/g, '')
for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
  if (n(a[key]) === n(b[key])) continue
  console.log(`== ${key}`)
  const inner = new Set([...Object.keys(a[key] ?? {}), ...Object.keys(b[key] ?? {})])
  for (const sub of inner) {
    if (n(a[key]?.[sub]) === n(b[key]?.[sub])) continue
    console.log(`  ${sub}\n   restore: ${n(a[key]?.[sub]).slice(0, 500)}\n   final: ${n(b[key]?.[sub]).slice(0, 500)}`)
  }
}
