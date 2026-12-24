// Recheck copy of probes/commit-window.mjs. Only change: the witness is read from and
// written to authority-witness.sqlite (witness-util.mjs) instead of authority-witness.json.
// Reproduce the on-disk state after a crash between the database COMMIT and the
// witness finalization in mutate(): database at S1, witness still holding the
// pending record that mutate() wrote before the transaction (built from S0).
import {mkdtempSync, mkdirSync, readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const repo = process.argv[2]
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const store = await import(pathToFileURL(join(repo, 'apps/owner/store.ts')).href)
const witnessUtil = await import(new URL('./witness-util.mjs', import.meta.url).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const root = mkdtempSync(join(tmpdir(), 'w05-window-'))
mkdirSync(join(root, 'data')); mkdirSync(join(root, 'protected'))
const opts = {database: join(root, 'data', 'o.sqlite'), witnessDirectory: join(root, 'protected'),
  workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile, wallClock: () => fixture.clock.wall}
const witnessDir = join(root, 'protected')
let g = owner.openOwner(opts)
g.addGrant(fixture.grant)
const s0 = witnessUtil.readWitness(witnessDir)
// Capture what mutate() writes as the pending record by intercepting the witness during the next mutation.
let pending
const realWrite = store.Witness.prototype.write
store.Witness.prototype.write = function (record) {
  if (record.phase === 'pending' && !pending) pending = structuredClone(record)
  return realWrite.call(this, record)
}
const r = g.submit({principal: fixture.principal, channel: fixture.channel, originalId: 'o1', commandId: 'c1', content: 'x', run: 'r1'})
store.Witness.prototype.write = realWrite
g.close()
// Crash window: database committed (S1), witness still holding the first pending record.
witnessUtil.writeWitness(witnessDir, pending, store.canonical)
g = owner.openOwner(opts)
console.log(JSON.stringify({
  submit: r.ok,
  pendingRecordDigestEqualsPrevious: pending.digest === pending.previousDigest,
  pendingAuthoritySeqEqualsPrevious: pending.authoritySeq === pending.previousSeq,
  s0Digest: s0.digest === pending.previousDigest,
  continuityAfterRestart: g.continuity(),
  committedRequestKept: g.counts().inbox,
}, null, 1))
g.close()
