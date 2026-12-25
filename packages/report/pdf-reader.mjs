// Pure-Node deterministic PDF text & page extractor (Journey 11).
// Supports standard uncompressed and FlateDecode PDF content streams without
// executing scripts or invoking external binaries. Bounded for local safety.
import {inflateSync} from 'node:zlib'

export const MAX_PDF_BYTES = 2 * 1024 * 1024
export const MAX_EXTRACTED_CHARS = 65536

function decodePdfLiteral(raw) {
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = raw[++i]
    if (next === undefined) break
    if (next === 'n') out += '\n'
    else if (next === 'r') out += '\r'
    else if (next === 't') out += '\t'
    else if (next === 'b') out += '\b'
    else if (next === 'f') out += '\f'
    else if (next === '(' || next === ')' || next === '\\') out += next
    else if (next >= '0' && next <= '7') {
      let oct = next
      for (let k = 0; k < 2 && i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7'; k++) {
        oct += raw[++i]
      }
      out += String.fromCharCode(parseInt(oct, 8))
    } else {
      out += next
    }
  }
  return out
}

function decodeHexString(hex) {
  const clean = hex.replace(/\s+/g, '')
  const padded = clean.length % 2 === 1 ? clean + '0' : clean
  const bytes = Buffer.from(padded, 'hex')
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let s = ''
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1])
    }
    return s
  }
  return bytes.toString('latin1')
}

function extractTextFromContentStream(streamText) {
  const lines = []
  let current = ''
  // Walk PDF text operators inside or outside BT...ET
  const tokenRe = /\((?:\\.|[^\\)])*\)\s*Tj|\[(?:[^\]])*?\]\s*TJ|<[0-9a-fA-F\s]+>\s*Tj|\b(?:T\*|Td|TD|Tm|ET)\b/g
  for (const m of streamText.matchAll(tokenRe)) {
    const tok = m[0]
    if (tok.endsWith('Tj')) {
      const inner = tok.slice(0, -2).trim()
      if (inner.startsWith('(') && inner.endsWith(')')) {
        current += decodePdfLiteral(inner.slice(1, -1))
      } else if (inner.startsWith('<') && inner.endsWith('>')) {
        current += decodeHexString(inner.slice(1, -1))
      }
    } else if (tok.endsWith('TJ')) {
      const arr = tok.slice(1, tok.lastIndexOf(']'))
      for (const item of arr.matchAll(/\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]+>|-?\d+(?:\.\d+)?/g)) {
        const part = item[0]
        if (part.startsWith('(')) current += decodePdfLiteral(part.slice(1, -1))
        else if (part.startsWith('<')) current += decodeHexString(part.slice(1, -1))
        else if (Number(part) < -180) current += ' '
      }
    } else {
      if (current.trim()) {
        lines.push(current.trim())
        current = ''
      }
    }
  }
  if (current.trim()) lines.push(current.trim())
  return lines
}

export function extractPdfText(buffer) {
  if (!Buffer.isBuffer(buffer) && !(buffer instanceof Uint8Array)) {
    throw Error('Invalid PDF buffer')
  }
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (buf.length < 16 || buf.length > MAX_PDF_BYTES) {
    throw Error('PDF size outside bounds')
  }
  const header = buf.subarray(0, 8).toString('latin1')
  if (!header.startsWith('%PDF-')) {
    throw Error('Not a PDF document')
  }

  const latin = buf.toString('latin1')
  const pages = []
  let pos = 0
  while (pos < latin.length) {
    const sIdx = latin.indexOf('stream', pos)
    if (sIdx === -1) break
    const dictStart = Math.max(0, latin.lastIndexOf('<<', sIdx))
    const dict = latin.slice(dictStart, sIdx)
    let dataStart = sIdx + 6
    if (latin[dataStart] === '\r' && latin[dataStart + 1] === '\n') dataStart += 2
    else if (latin[dataStart] === '\n' || latin[dataStart] === '\r') dataStart += 1
    const eIdx = latin.indexOf('endstream', dataStart)
    if (eIdx === -1) break
    pos = eIdx + 9

    const rawSlice = buf.subarray(dataStart, eIdx)
    const isFlate = /\/FlateDecode\b/.test(dict)
    let content = ''
    try {
      const decoded = isFlate ? inflateSync(rawSlice, {maxOutputLength: MAX_PDF_BYTES * 2}) : rawSlice
      content = decoded.toString('utf8')
    } catch {
      try {
        content = rawSlice.toString('latin1')
      } catch {
        continue
      }
    }
    if (!/\b(Tj|TJ|BT)\b/.test(content)) continue
    const lines = extractTextFromContentStream(content)
    if (lines.length) {
      pages.push(lines.join('\n'))
    }
  }

  if (!pages.length) {
    throw Error('No extractable text found in PDF')
  }
  const joined = pages
    .map((p, idx) => `[Page ${idx + 1}]\n${p}`)
    .join('\n')
    .slice(0, MAX_EXTRACTED_CHARS)
  return {
    pageCount: pages.length,
    pages,
    text: joined,
  }
}

export function createSimpleTestPdf(pages) {
  // Deterministic valid minimal PDF 1.4 generator for disposable test fixtures.
  const objects = []
  const addObj = (body) => {
    objects.push(body)
    return objects.length
  }
  const catalogId = addObj('')
  const pagesId = addObj('')
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  const pageIds = []
  for (const lines of pages) {
    const safeLines = (Array.isArray(lines) ? lines : String(lines).split('\n'))
      .map((l) => l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'))
    const streamBody = ['BT', '/F1 12 Tf', '72 720 Td', '16 TL']
      .concat(safeLines.map((l, i) => (i === 0 ? `(${l}) Tj` : `T* (${l}) Tj`)))
      .concat(['ET'])
      .join('\n')
    const contentId = addObj(`<< /Length ${Buffer.byteLength(streamBody, 'latin1')} >>\nstream\n${streamBody}\nendstream`)
    const pageId = addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`)
    pageIds.push(pageId)
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`

  let out = '%PDF-1.4\n'
  const offsets = [0]
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(out, 'latin1'))
    out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`
  }
  const xrefStart = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}
