// Historical 18-cut harness digest across later workspace additions.
// W05 adds the apps/owner workspace importer to pnpm-lock.yaml, as its work order
// requires. This check removes that exact importer block and the reviewed empty
// importer entries listed below. It accepts the result only when the
// remaining lockfile has the digest pinned before W05. Every other lockfile
// change, and every change to the harness files, still changes the digest.
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'
import {digest} from '../index.ts'

export const historicalHarness = 'a539d0a60db5966a86720b2bec9b1cce9e6d58483276c08b7d7aaa2e512b7490'
const historicalLock = '92ad43662324569fa9f8f6f0f525b327eee53d66e91df7164402b8719220e6be'

const w05Importers = `
  apps/owner:
    dependencies:
      '@zebot/contracts':
        specifier: workspace:*
        version: link:../../packages/contracts
      '@zebot/policy':
        specifier: workspace:*
        version: link:../../packages/policy
`
const w05EmptyImporters = `
  packages/contracts: {}

  packages/policy: {}
`

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

export function historicalLockfile(lock: string): string | null {
  if (sha(lock) === historicalLock) return lock
  // Dependency-free synthetic workspaces added after W05.
  for (const name of ['build-bridge','devices','fencing','memory','providers','report','teams']) {
    lock = lock.replace(`\n  packages/${name}: {}\n`, '')
  }
  if (!lock.includes(w05Importers) || !lock.includes(w05EmptyImporters)) return null
  const restored = lock.replace(w05Importers, '').replace(w05EmptyImporters, '')
  return sha(restored) === historicalLock ? restored : null
}

/** Digest of the historical harness, with only the recorded lockfile additions removed. */
export function historicalDigest(): string {
  const root = join(import.meta.dirname, '..')
  const lock = readFileSync(join(root, '../../pnpm-lock.yaml'), 'utf8')
  const restored = historicalLockfile(lock)
  if (restored === null || restored === lock) return digest()
  const hash = createHash('sha256')
  const files = readdirSync(root).filter((file) => /\.(ts|json)$/.test(file)).sort()
  for (const path of [...files, '../../fixtures/report-01.json', '../../fixtures/W02.json', '../../pnpm-lock.yaml']) {
    hash.update(path + '\0').update(path === '../../pnpm-lock.yaml' ? restored : readFileSync(join(root, path)))
  }
  return hash.digest('hex')
}

export function historicalHarnessUnchanged(): boolean {
  return historicalDigest() === historicalHarness
}
