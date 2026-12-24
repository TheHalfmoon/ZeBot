// Resolves a local wall time in an IANA zone to a UTC instant. During a
// daylight-saving fold the same local time occurs twice: fold 0 selects the
// first instant and fold 1 selects the second.

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(zone: string): Intl.DateTimeFormat | null {
  const cached = formatters.get(zone)
  if (cached) return cached
  try {
    const created = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
    formatters.set(zone, created)
    return created
  } catch {
    return null
  }
}

function localAsUtc(zone: string, instant: number): number | null {
  const format = formatter(zone)
  if (!format) return null
  const parts: Record<string, number> = {}
  for (const part of format.formatToParts(new Date(instant))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour! % 24, parts.minute!, parts.second!)
}

export function canonicalZone(zone: unknown): string | null {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64) return null
  try {
    return new Intl.DateTimeFormat('en-US', {timeZone: zone}).resolvedOptions().timeZone
  } catch {
    return null
  }
}

export function localInstants(zone: string, localTime: string): number[] {
  const match = LOCAL.exec(localTime)
  if (!match || typeof zone !== 'string' || zone.length > 64) return []
  const target = Date.UTC(+match[1]!, +match[2]! - 1, +match[3]!, +match[4]!, +match[5]!, +match[6]!)
  if (new Date(target).toISOString().slice(0, 19) !== localTime) return []
  const day = 24 * 60 * 60 * 1000
  const offsets = new Set<number>()
  for (const probe of [target - day, target, target + day]) {
    const local = localAsUtc(zone, probe)
    if (local === null) return []
    offsets.add(local - probe)
  }
  const found = new Set<number>()
  for (const offset of offsets) {
    const candidate = target - offset
    if (localAsUtc(zone, candidate) === target) found.add(candidate)
  }
  return [...found].sort((a, b) => a - b)
}

export function resolveLocalTime(zone: string, localTime: string, fold: number): number | null {
  const instants = localInstants(zone, localTime)
  if (instants.length === 0) return null
  if (fold === 0) return instants[0]!
  if (fold === 1 && instants.length === 2) return instants[1]!
  return null
}
