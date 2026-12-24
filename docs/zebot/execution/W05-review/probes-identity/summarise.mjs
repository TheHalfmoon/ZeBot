// Final recovery review helper: prints one line per case of restore-new-R2 to R5 outputs.
// Identity review copy: R5 is replaced by recovery-text.mjs here, so a missing output is skipped.
// Usage: node summarise.mjs <repo>
import {readFileSync, existsSync} from 'node:fs'
import {join, resolve} from 'node:path'

const dir = join(resolve(process.argv[2] ?? '.'), 'docs/zebot/execution/W05-review/probes-identity')
const read = (r) => existsSync(join(dir, `restore-new-${r}-out.json`))
  ? Object.values(JSON.parse(readFileSync(join(dir, `restore-new-${r}-out.json`), 'utf8').replace(/^\uFEFF/, '')))[0] : {}
const short = (s) => s && (s.opened === false ? `THROW ${s.threw.slice(0, 50)}` : `${s.continuity}/${s.inbox}`)
const files = (f) => JSON.stringify((f ?? []).map((n) => n.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, 'U')))
for (const [k, v] of Object.entries(read('R2'))) {
  if (k.startsWith('nextStartCrash')) console.log('R2', k, 'start', v.startExit, 'files', files(v.filesAfterCrashedStart), 'witness', v.witnessMarkerAfterCrashedStart,
    '| third', short(v.thirdStart), files(v.filesAfterThirdStart), '| fourth', short(v.fourthStart), '| sends', v.sends.length, v.sendsAfter.length)
  else console.log('R2', k, 'child', v.childExit, 'next', v.nextStart.continuity + '/' + v.nextStart.inbox, 'left', files(v.leftoversAfterStart),
    'witness', v.witnessMarkerAfterStart, 'later', short(v.laterRestart), files(v.leftoversAfterLaterRestart), 'extra sends', v.sendsAfterRestart.length,
    'eff2', v.nextStart.dispatchEff2?.outcome)
}
for (const [k, v] of Object.entries(read('R3'))) {
  console.log('R3', k, 'restored', JSON.stringify(v.restored).slice(0, 60), 'cont', v.continuity.state, v.continuity.dispatchAllowed, 'files', files(v.filesAfterFailure),
    'dispatch', JSON.stringify(v.dispatchAfterFailure).slice(0, 40), 'sends', v.sendsAfterFailure.length, 'whileOpen', v.newProcessWhileOpen.slice(0, 60),
    'close', JSON.stringify(v.close), 'after', v.newProcessAfterClose.slice(0, 120), 'next files', files(v.filesAfterNextStart), 'witness', v.witnessMarker, 'later', short(v.laterRestart))
}
for (const [k, v] of Object.entries(read('R4'))) console.log('R4', k, JSON.stringify(v))
for (const [k, v] of Object.entries(read('R5'))) console.log('R5', k, JSON.stringify(v))
