// Final recovery review helper: reproduces one next-start crash and lists the files and the witness marker after
// each step, to check where interrupt-child.mjs stopped. Usage: node trace-start.mjs <repo> <first-point> <start-fault>
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {spawnSync} from 'node:child_process'

const repo = resolve(process.argv[2] ?? '.')
const [first, fault] = process.argv.slice(3)
const here = join(repo, 'docs/zebot/execution/W05-review/probes-recovery-final')
const root = fs.mkdtempSync(join(tmpdir(), 'w05-trace-'))
fs.mkdirSync(join(root, 'data')); fs.mkdirSync(join(root, 'protected'))
const database = join(root, 'data', 'owner.sqlite')
const witness = join(root, 'protected')
const list = () => ({data: fs.readdirSync(join(root, 'data')).map((n) => n.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, 'U')), protected: fs.readdirSync(witness)})
const run = (args) => spawnSync(process.execPath, [join(here, 'interrupt-child.mjs'), repo, database, witness, ...args, join(root, 'observer.log')].concat(args[0] === 'start' ? [] : []), {encoding: 'utf8', cwd: repo, env: {...process.env, W05_TRACE: '1'}})
const a = spawnSync(process.execPath, [join(here, 'interrupt-child.mjs'), repo, database, witness, first, join(root, 'observer.log')], {encoding: 'utf8', cwd: repo})
const afterFirst = list()
const b = spawnSync(process.execPath, [join(here, 'interrupt-child.mjs'), repo, database, witness, 'start', join(root, 'observer.log'), fault], {encoding: 'utf8', cwd: repo, env: {...process.env, W05_TRACE: '1'}})
console.log(JSON.stringify({first: a.status, afterFirst, start: b.status, startStderr: b.stderr.trim().split(/\r?\n/).slice(-30), afterStart: list()}, null, 2))
void run
