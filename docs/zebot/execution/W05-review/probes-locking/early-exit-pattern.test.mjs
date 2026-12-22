// Locking-review probe L7: the AW05 holder wait pattern when the holder exits before printing 'holding'
// (for example because it cannot open the owner). Same structure as acceptance/W05.test.mjs lines 257 to 275,
// with a child that exits immediately. Shows whether the test reports a failure or hangs.
import {test} from 'node:test'
import {spawn} from 'node:child_process'

test('holder exits before holding', async () => {
  const holder = spawn(process.execPath, ['-e', 'process.exit(3)'], {stdio: ['pipe', 'pipe', 'pipe']})
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('holder did not report holding')), 30_000)
      holder.stdout.on('data', (chunk) => { if (String(chunk).includes('holding')) { clearTimeout(timer); resolve() } })
      holder.on('exit', () => { clearTimeout(timer); reject(Error('holder exited')) })
    })
  } finally {
    holder.kill()
    await new Promise((resolve) => holder.on('exit', resolve))
  }
})
