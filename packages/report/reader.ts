// Adapted from tools/intake/notice-check.ts readOrdinary for a single
// explicit selection. No directory listing, implicit sibling or path in result.
import {closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync} from 'node:fs'
import {resolve, relative} from 'node:path'

export const MAX_INPUT = 8192

export function readInvoice(path: string) {
  if (!path || /^[\\/]{2}/.test(path) || path.replace(/^[A-Za-z]:[\\/]/,'').includes(':')) throw Error('FILE')
  const file = resolve(path)
  if (/^[\\/]{2}/.test(file)) throw Error('FILE')
  const selected = lstatSync(file,{bigint:true})
  if (!selected.isFile() || selected.nlink !== 1n || selected.size > MAX_INPUT ||
      relative(file,realpathSync.native(file)) !== '') throw Error('FILE')
  const fd = openSync(file,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const actual = fstatSync(fd,{bigint:true})
    if (!actual.isFile() || actual.nlink !== 1n || actual.dev !== selected.dev ||
        actual.ino !== selected.ino || actual.size !== selected.size) throw Error('FILE')
    const bytes = Buffer.alloc(MAX_INPUT+1)
    let size = 0
    while (size < bytes.length) {
      const count = readSync(fd,bytes,size,bytes.length-size,null)
      if (!count) break
      size += count
    }
    if (BigInt(size) !== selected.size) throw Error('FILE')
    return bytes.subarray(0,size)
  } finally {
    closeSync(fd)
  }
}
