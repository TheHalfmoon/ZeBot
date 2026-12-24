// Migration-review child: opens a version 1 owner database and terminates the process at a point
// inside or right after the version 2 migration transaction.
// Usage: node migration-kill-child.mjs <repo> <database> <witness> <after-002|after-log|before-commit|after-commit>
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {DatabaseSync} from 'node:sqlite'

const [repo, database, witnessDirectory, point] = process.argv.slice(2)
const migration2 = readFileSync(join(repo, 'apps/owner/migrations/002.sql'), 'utf8')
const realExec = DatabaseSync.prototype.exec
const realPrepare = DatabaseSync.prototype.prepare
let afterLog = false
DatabaseSync.prototype.exec = function (sql) {
  if (point === 'before-commit' && sql === 'COMMIT') process.exit(86)
  const result = realExec.call(this, sql)
  if (point === 'after-002' && sql === migration2) process.exit(86)
  if (point === 'after-commit' && sql === 'COMMIT' && afterLog) process.exit(86)
  return result
}
DatabaseSync.prototype.prepare = function (sql) {
  const statement = realPrepare.call(this, sql)
  if (typeof sql === 'string' && sql.startsWith('INSERT INTO migrationLog')) {
    const run = statement.run.bind(statement)
    return {run: (...args) => { const r = run(...args); afterLog = true; if (point === 'after-log') process.exit(86); return r }}
  }
  return statement
}
const owner = await import(pathToFileURL(join(repo, 'apps/owner/index.ts')).href)
const fixture = JSON.parse(readFileSync(join(repo, 'fixtures/W05.json'), 'utf8'))
const g = owner.openOwner({database, witnessDirectory, workspace: fixture.workspace, ownerKey: fixture.ownerKey, profile: fixture.profile,
  wallClock: () => fixture.clock.wall, approvers: ['approver-1'], approverCredentials: {'approver-1': 'synthetic-approver-credential-1'}})
g.close()
console.log('completed without termination')
