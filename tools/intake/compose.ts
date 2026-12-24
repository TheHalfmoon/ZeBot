import {closure} from './closure.ts'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {dirname, join, resolve} from 'node:path'

export function compose(dependencies:Record<string,string[]>,requested:string[],verified:string[]){
  return closure(dependencies,requested).map(name=>{
    if (!verified.includes(name)||!/^@zebot\/[a-z][a-z0-9-]*$/.test(name))throw Error('ineligible feature '+name)
    return 'export { factory as feature_'+name.slice(7).replaceAll('-','_')+' } from '+JSON.stringify(name)
  }).join('\n')
}

interface CompositionProfile {
  generated: string
  sha256: string
  dependencies: Record<string, string[]>
  requested: string[]
  verified: string[]
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

function generatedBytes(text: string): string {
  return text + (text.endsWith('\n') ? '' : '\n')
}

/** Import the generated composition in a child process and report resources it started. */
function importSideEffects(file: string): {listeners: number; resources: string[]; loaded: string[]} {
  const script = `
    import {createHook} from 'node:async_hooks'
    const watched = new Set(['TCPSERVERWRAP', 'TCPWRAP', 'UDPSENDWRAP', 'UDPWRAP', 'PIPEWRAP', 'PIPESERVERWRAP', 'Timeout', 'Immediate', 'TTYWRAP', 'PROCESSWRAP', 'WORKER', 'FSREQCALLBACK', 'MESSAGEPORT', 'SIGNALWRAP', 'FSEVENTWRAP', 'STATWATCHER'])
    const created = []
    let tracking = false
    createHook({init(_id, type) { if (tracking && watched.has(type)) created.push(type) }}).enable()
    const eventNames = new Set([...process.eventNames(), 'SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK', 'exit', 'beforeExit', 'uncaughtException', 'unhandledRejection', 'warning', 'message'])
    const listenersBefore = new Map([...eventNames].map((name) => [name, process.listenerCount(name)]))
    tracking = true
    const module = await import(${JSON.stringify(pathToFileURL(file).href)})
    // Keep tracking while deferred callbacks run, including chains of setImmediate.
    const started = Date.now()
    while (Date.now() - started < 1000) await new Promise((resolve) => setImmediate(resolve))
    tracking = false
    let listeners = 0
    for (const name of new Set([...eventNames, ...process.eventNames()])) listeners += Math.max(0, process.listenerCount(name) - (listenersBefore.get(name) ?? 0))
    process.stdout.write(JSON.stringify({listeners, resources: created.filter((type) => type !== 'Immediate'), loaded: Object.keys(module).sort()}), () => process.exit(0))
  `
  // The permission model allows reading modules and refuses file writes, child
  // processes, workers and native addons during the import.
  const child = spawnSync(process.execPath, ['--permission', '--allow-fs-read=*', '--input-type=module', '-e', script], {encoding: 'utf8', cwd: root, timeout: 15_000, killSignal: 'SIGKILL'})
  if (child.error && (child.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') throw Error('composition import did not finish within 15 seconds; it may have started a service')
  if (child.signal) throw Error('composition import was stopped by ' + child.signal)
  if (child.status !== 0) throw Error('composition import failed: ' + child.stderr.trim())
  return JSON.parse(child.stdout)
}

export function checkComposition(seed?: string): {ok: boolean; checks: string[]; failures: string[]} {
  const profile = JSON.parse(readFileSync(join(root, 'tools/intake/profile.json'), 'utf8')) as {composition?: CompositionProfile}
  const checks: string[] = []
  const failures: string[] = []
  const composition = profile.composition
  if (!composition) return {ok: false, checks, failures: ['profile has no composition entry']}

  let dependencies = composition.dependencies
  let verified = composition.verified
  if (seed === 'changed-allowlist') verified = verified.filter((name) => name !== '@zebot/policy')
  if (seed === 'cycle') dependencies = {...dependencies, '@zebot/contracts': ['@zebot/policy'], '@zebot/policy': ['@zebot/contracts']}
  if (seed !== undefined && seed !== 'changed-allowlist' && seed !== 'cycle' && seed !== 'stale-output') failures.push('unknown seed ' + seed)

  let expected: string | undefined
  try {
    expected = generatedBytes(compose(dependencies, composition.requested, verified))
    checks.push('generated imports from the profile dependency graph')
  } catch (error) {
    failures.push('composition rejected: ' + (error instanceof Error ? error.message : String(error)))
  }

  const file = join(root, composition.generated)
  let actual: Buffer
  try {
    actual = readFileSync(file)
  } catch {
    actual = Buffer.alloc(0)
    failures.push('generated composition file is missing: ' + composition.generated)
  }
  if (seed === 'stale-output') actual = Buffer.concat([actual, Buffer.from('export { factory as feature_stale } from "@zebot/stale"\n')])

  if (sha256(actual) !== composition.sha256) failures.push('generated composition does not match the digest pinned in the profile')
  else checks.push('generated composition matches the digest pinned in the profile')
  if (expected !== undefined) {
    if (!actual.equals(Buffer.from(expected))) failures.push('generated composition differs from the regenerated imports')
    else checks.push('generated composition equals the regenerated imports')
  }

  if (failures.length === 0) {
    try {
      const side = importSideEffects(file)
      if (side.resources.length > 0 || side.listeners > 0) failures.push('importing the composition started resources: ' + JSON.stringify(side))
      else checks.push('importing the composition started no service, listener or timer; exports ' + side.loaded.join(', '))
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error))
    }
  }
  return {ok: failures.length === 0, checks, failures}
}

function main(args: string[]): number {
  if (args.length === 0 || args[0] !== '--check') {
    process.stderr.write('usage: node tools/intake/compose.ts --check [--seed changed-allowlist|cycle|stale-output]\n')
    return 2
  }
  let seed: string | undefined
  if (args.length === 3 && args[1] === '--seed') seed = args[2]
  else if (args.length !== 1) {
    process.stderr.write('unsupported arguments: ' + args.slice(1).join(' ') + '\n')
    return 2
  }
  const result = checkComposition(seed)
  process.stdout.write(JSON.stringify({command: 'compose --check', seed: seed ?? null, ...result}) + '\n')
  return result.ok ? 0 : 1
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
