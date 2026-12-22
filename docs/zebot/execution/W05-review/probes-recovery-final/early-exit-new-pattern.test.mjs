// Restore-review probe H2 (W05-R49): the current AW05 wait and cleanup pattern (acceptance/W05.test.mjs lines 263
// to 281) with a child that exits before printing 'holding', and with a child that never reports and must be
// killed after the wait times out (timeout shortened to 2 s). Both tests are expected to fail promptly, not hang.
import {test} from 'node:test'
import {spawn} from 'node:child_process'

async function pattern(args, timeoutMs) {
  const holder = spawn(process.execPath, args, {stdio: ['pipe', 'pipe', 'pipe']})
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('holder did not report holding')), timeoutMs)
      holder.stdout.on('data', (chunk) => { if (String(chunk).includes('holding')) { clearTimeout(timer); resolve() } })
      holder.on('exit', () => { clearTimeout(timer); reject(Error('holder exited')) })
    })
  } finally {
    if (holder.exitCode === null && holder.signalCode === null) {
      const exited = new Promise((resolve) => holder.once('exit', resolve))
      holder.kill()
      await exited
    }
    holder.stdin.destroy()
    holder.stdout.destroy()
    holder.stderr.destroy()
  }
}

test('holder exits before holding', async () => {
  await pattern(['-e', 'process.exit(3)'], 30_000)
})

test('holder never reports holding', async () => {
  await pattern(['-e', 'setInterval(() => {}, 1000)'], 2_000)
})
