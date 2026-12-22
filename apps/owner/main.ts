// Process entry for the durable owner. Acceptance tests start this process and
// terminate it at injected fault points to exercise crash recovery.
import {readFileSync, writeFileSync} from 'node:fs'
import {openOwner} from './index.ts'

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const operation = process.argv[2]
const fixture = JSON.parse(readFileSync(argument('fixture') ?? 'fixtures/W05.json', 'utf8'))
const wall = Number(argument('wall') ?? fixture.clock.wall)
const fault = argument('fault')
const observer = argument('observer')

const owner = openOwner({
  database: argument('database')!,
  witnessDirectory: argument('witness')!,
  workspace: argument('workspace') ?? fixture.workspace,
  ownerKey: argument('owner-key') ?? fixture.ownerKey,
  profile: argument('profile') ?? fixture.profile,
  wallClock: () => wall,
  fault: fault === 'none' ? undefined : fault,
})

function observe(effect: {id: string; attempt: number}) {
  if (observer) writeFileSync(observer, `${effect.id}:${effect.attempt}\n`, {flag: 'a'})
  return {acknowledged: false}
}

switch (operation) {
  case 'submit': {
    const result = owner.submit({
      principal: fixture.principal,
      channel: fixture.channel,
      originalId: fixture.command.originalId,
      commandId: fixture.command.id,
      content: fixture.command.text,
      run: fixture.command.run,
    })
    console.log(JSON.stringify(result))
    break
  }
  case 'dispatch': {
    const result = owner.dispatch(fixture.effect.id, observe)
    console.log(JSON.stringify(result))
    break
  }
  case 'recover': {
    console.log(JSON.stringify(owner.recover()))
    if (fault === 'after-commit') process.exit(86)
    break
  }
  case 'hold': {
    // Collect unreachable objects before reporting, so the acceptance test can
    // check that the profile lock survives garbage collection in this process.
    const collect = (globalThis as {gc?: () => void}).gc
    if (collect) {
      collect()
      setInterval(() => collect(), 200)
    }
    console.log('holding')
    // Keep the owner referenced for as long as this process holds the lock.
    setInterval(() => { void owner.continuity() }, 1000)
    process.stdin.resume()
    break
  }
  default:
    console.error('unknown operation')
    owner.close()
    process.exit(2)
}

if (operation !== 'hold') {
  owner.close()
}
