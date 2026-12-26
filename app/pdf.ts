import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
} from 'pdf-lib'

import { repairCMap } from './cmap'
export { repairCMap } from './cmap'

export function improveSearch(file: PDFDocument) {
  const ctx = file.context
  const entries = ctx.enumerateIndirectObjects()
  const unicode = PDFName.of('ToUnicode')
  const procs = PDFName.of('CharProcs')
  const visited = new Set<string>()
  for (const [, d] of entries) {
    if (!(d instanceof PDFDict)) continue
    const ref = d.get(unicode)
    if (ref instanceof PDFRef && !visited.has(ref.toString())) {
      visited.add(ref.toString())
      const obj = ctx.lookup(ref)
      if (obj instanceof PDFRawStream) {
        const text = Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1')
        const fixed = repairCMap(text)
        if (fixed !== text) ctx.assign(ref, ctx.flateStream(Buffer.from(fixed, 'latin1')))
      }
    }
    // Some Type 3 blank characters have a degenerate cache box. A 1-unit box
    // changes no painting or advance, and avoids warnings in Poppler readers.
    const glyphs = d.lookup(procs)
    if (glyphs instanceof PDFDict) {
      // Chromium's Type 3 font box can exclude the origin for punctuation.
      // The repaired empty glyph cache box must also fit within FontBBox.
      const key = PDFName.of('FontBBox')
      const bbox = d.lookup(key)
      if (bbox instanceof PDFArray && bbox.size() === 4) {
        const values = bbox.asArray()
        if (values.every((n) => n instanceof PDFNumber)) {
          const [x1, y1, x2, y2] = values.map((n) => n.asNumber())
          d.set(
            key,
            ctx.obj([Math.min(x1, x2, 0), Math.min(y1, y2, 0), Math.max(x1, x2, 1), Math.max(y1, y2, 1)]),
          )
        }
      }
      for (const [, id] of glyphs.entries()) {
        if (!(id instanceof PDFRef) || visited.has(id.toString())) continue
        visited.add(id.toString())
        const stream = ctx.lookup(id)
        if (!(stream instanceof PDFRawStream) || stream.contents.length > 70) continue
        const bytes = Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')
        if (/^[0-9.]+ 0 0 0 0 0 d1\s*$/.test(bytes)) {
          ctx.assign(id, ctx.flateStream(bytes.replace(' 0 0 0 0 d1', ' 0 0 1 1 d1')))
        }
      }
    }
  }
}
