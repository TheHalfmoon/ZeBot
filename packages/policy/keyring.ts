// Secrets stay in OS-protected storage. This module holds references only and
// never accepts, stores or returns secret material.

export interface KeyReference {
  ref: string
  owner: string
  locked: boolean
}

export type KeyLookup =
  | {ok: true, value: {ref: string}}
  | {ok: false, error: {code: 'DENIED'}}

const REFERENCE = /^oskey:[A-Za-z0-9_-]{1,120}$/
const HIDDEN = '[hidden]'
const MAX_TEXT = 1024 * 1024

const SECRET_NAME = /token|secret|password|passwd|pwd|credential|api[_-]?key|private[_-]?key/i
const NAME_CHAR = /[A-Za-z0-9_.-]/
const PROSE_NAMES = new Set(['password', 'passcode', 'secret', 'token'])
const AUTH_SCHEMES = new Set(['basic', 'bearer', 'token'])
const PREFIXED_TOKEN = /^(?:(?:sk|rk|pk)[-_][A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|xox[abposr]-[A-Za-z0-9-]{8,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{20,})$/
const JWT = /^eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}(?:\.[A-Za-z0-9_-]*)?$/
const PRIVATE_BLOCK = /-----begin [a-z ]*private key-----/i
const MARKER_LINE = /\b(?:mnemonic|seed phrase|recovery phrase|recovery code)\b/i

export function isKeyReference(value: unknown): value is string {
  return typeof value === 'string' && REFERENCE.test(value)
}

function isSchemeChar(code: number): boolean {
  return (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57) ||
    code === 43 || code === 45 || code === 46
}

// Replaces user:password@ inside URLs. Each '://' is located with a forward
// search, so the work is linear in the length of the text.
function hideUrlCredentials(text: string): string {
  let out = ''
  let copied = 0
  let search = 0
  for (;;) {
    const marker = text.indexOf('://', search)
    if (marker < 0) break
    search = marker + 3
    let schemeStart = marker
    while (schemeStart > 0 && marker - schemeStart < 32 && isSchemeChar(text.charCodeAt(schemeStart - 1))) schemeStart--
    if (schemeStart === marker || !/[A-Za-z]/.test(text[schemeStart]!)) continue
    const start = marker + 3
    let authorityEnd = start
    while (authorityEnd < text.length && !/[\s/?#]/.test(text[authorityEnd]!)) authorityEnd++
    let at = -1
    let colon = -1
    for (let i = start; i < authorityEnd; i++) {
      if (text[i] === '@') at = i
      if (text[i] === ':' && colon < 0) colon = i
    }
    search = Math.max(search, authorityEnd)
    if (at < 0 || colon < 0 || colon > at || at === colon + 1) continue
    if (start < copied) continue
    out += text.slice(copied, start) + HIDDEN
    copied = at
  }
  return out + text.slice(copied)
}

function isSpace(char: string | undefined): boolean {
  return char !== undefined && /\s/.test(char)
}

// Hides the value of `name = value`, `name: value` and quoted JSON keys.
// Names are read backwards from each separator, and each character is visited
// a bounded number of times.
function hideAssignments(line: string, structured: boolean): string {
  let out = ''
  let copied = 0
  let index = 0
  while (index < line.length) {
    const char = line[index]!
    if (char !== '=' && char !== ':' && char !== '\uFF1A') {
      index++
      continue
    }
    let nameEnd = index
    while (nameEnd > copied && isSpace(line[nameEnd - 1])) nameEnd--
    if (nameEnd > copied && (line[nameEnd - 1] === '"' || line[nameEnd - 1] === "'")) nameEnd--
    let nameStart = nameEnd
    while (nameStart > copied && nameEnd - nameStart <= 128 && NAME_CHAR.test(line[nameStart - 1]!)) nameStart--
    const name = line.slice(nameStart, nameEnd)
    let valueStart = index + 1
    while (valueStart < line.length && (line[valueStart] === ' ' || line[valueStart] === '\t')) valueStart++
    if (name.length === 0 || name.length > 128 || !SECRET_NAME.test(name) || valueStart >= line.length) {
      index++
      continue
    }
    let valueEnd = valueStart
    const opener = line[valueStart]!
    if (opener === '"' || opener === "'") {
      valueEnd = valueStart + 1
      while (valueEnd < line.length && line[valueEnd] !== opener) valueEnd += line[valueEnd] === '\\' ? 2 : 1
      valueEnd = Math.min(line.length, valueEnd + 1)
    } else if (structured) {
      while (valueEnd < line.length && !/[,;}]/.test(line[valueEnd]!)) valueEnd++
    } else {
      valueEnd = line.length
    }
    while (valueEnd > valueStart && isSpace(line[valueEnd - 1])) valueEnd--
    if (valueEnd === valueStart) {
      index++
      continue
    }
    out += line.slice(copied, valueStart) + HIDDEN
    copied = valueEnd
    index = valueEnd
  }
  return out + line.slice(copied)
}

function hideWords(line: string): string {
  const pieces = line.split(/(\s+)/)
  // Capturing the whitespace separator keeps every word at an even index.
  // After a prose secret, every later word is hidden unconditionally.
  const first = pieces[0] ? 0 : 2
  const end = pieces.length - (pieces.at(-1) ? 0 : 1)
  const hidden = new Set<number>()
  let suffixFrom = end
  let lastRaw: string | undefined
  for (let position = first; position < suffixFrom; position += 2) {
    const piece = pieces[position]!
    const previous = lastRaw
    lastRaw = piece
    let from = 0
    let to = piece.length
    while (from < to && '"\'('.includes(piece[from]!)) from++
    while (to > from && '"\'),.;'.includes(piece[to - 1]!)) to--
    const bare = piece.slice(from, to)
    if (PREFIXED_TOKEN.test(bare) || JWT.test(bare)) {
      pieces[position] = piece.replace(bare, HIDDEN)
      continue
    }
    let lower = bare.toLowerCase()
    const next = pieces[position + 2]
    const attached = /^(.*authorization["']?\s*[:=]\s*["']?)(basic|bearer|token)$/i.exec(bare)
    if (attached) lower = attached[2]!.toLowerCase()
    const authorization = lower === 'bearer' || attached !== null ||
      (previous !== undefined && /authorization["']?\s*[:=]?$/i.test(previous))
    if (AUTH_SCHEMES.has(lower) && authorization && next && next !== HIDDEN) hidden.add(position + 2)
    if (PROSE_NAMES.has(lower) && next && ['is', 'was'].includes(next.toLowerCase()) && pieces[position + 4]) {
      suffixFrom = Math.min(suffixFrom, position + 4)
    }
    if (lower === 'api' && next && next.toLowerCase() === 'key' && pieces[position + 4] &&
      ['is', 'was'].includes(pieces[position + 4]!.toLowerCase()) && pieces[position + 6]) {
      suffixFrom = Math.min(suffixFrom, position + 6)
    }
  }
  for (let position = first; position < end; position += 2) {
    if (position < suffixFrom && !hidden.has(position)) continue
    const piece = pieces[position]!
    const quoted = (piece.startsWith('"') && piece.endsWith('"')) || (piece.startsWith("'") && piece.endsWith("'"))
    pieces[position] = quoted && piece.length >= 2 ? piece[0] + HIDDEN + piece[0] : HIDDEN
  }
  return pieces.join('')
}

export function hideSecrets(input: string): string {
  const text = String(input)
  if (text.length > MAX_TEXT) return HIDDEN
  if (PRIVATE_BLOCK.test(text) || MARKER_LINE.test(text)) return HIDDEN
  const lines = hideUrlCredentials(text).split('\n')
  const result: string[] = []
  let hideNextLine = false
  for (const line of lines) {
    if (hideNextLine && line.trim().length > 0) {
      result.push(HIDDEN)
      hideNextLine = false
      continue
    }
    const structured = line.includes('{') || line.includes('[') || line.includes('}')
    const assigned = hideAssignments(line, structured)
    // A secret name followed by a separator at the end of the line puts its
    // value on the next line.
    if (/(?:token|secret|password|passwd|pwd|credential|api[_-]?key|private[_-]?key)[A-Za-z0-9_.-]{0,128}["']?\s*[=:\uFF1A]\s*$/i.test(line.slice(-200))) {
      hideNextLine = true
    }
    result.push(hideWords(assigned))
  }
  return result.join('\n')
}

export class Keyring {
  private readonly references = new Map<string, KeyReference>()

  constructor(entries: KeyReference[] = []) {
    for (const entry of entries) {
      if (!isKeyReference(entry.ref)) throw Error('key references must use the oskey: form')
      if (this.references.has(entry.ref)) throw Error('duplicate key reference')
      this.references.set(entry.ref, {ref: entry.ref, owner: entry.owner, locked: entry.locked !== false})
    }
  }

  isUnlocked(ref: string): boolean {
    const entry = this.references.get(ref)
    return entry !== undefined && !entry.locked
  }

  lookup(ref: unknown, principal: string): KeyLookup {
    if (!isKeyReference(ref)) return {ok: false, error: {code: 'DENIED'}}
    const entry = this.references.get(ref)
    if (!entry || entry.locked || entry.owner !== principal) return {ok: false, error: {code: 'DENIED'}}
    return {ok: true, value: {ref: entry.ref}}
  }

  lock(ref: string): void {
    const entry = this.references.get(ref)
    if (entry) entry.locked = true
  }

  list(): {ref: string, owner: string, locked: boolean}[] {
    return [...this.references.values()].map(({ref, owner, locked}) => ({ref, owner, locked}))
  }
}
