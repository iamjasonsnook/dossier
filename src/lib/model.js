/**
 * The document model.
 *
 * One shape, mutated by every tool, read by every panel. Deliberately plain
 * data: no class instances and no pdf.js or pdf-lib objects, so the whole
 * document can be cloned for undo and compared cheaply.
 *
 * A DOCUMENT is an ordered list of PAGES. A page is a REFERENCE into a loaded
 * source file (`sourceId` + `sourceIndex`) plus everything the user has done
 * to it. Pages are never copies of page content, which is what makes insert,
 * duplicate, extract and reorder cheap and lossless — the bytes are only
 * touched at export.
 */

let _uid = 0
export const uid = (prefix = 'id') => `${prefix}-${++_uid}-${Math.random().toString(36).slice(2, 7)}`

/** Annotation kinds that are drawn by dragging a box rather than one click. */
export const BOX_TOOLS = new Set(['redact', 'highlight', 'underline', 'strikeout',
  'rect', 'oval', 'callout', 'field-text', 'field-checkbox', 'field-radio',
  'field-dropdown', 'field-list', 'field-signature'])

/** Annotation kinds drawn by dragging from one point to another. */
export const LINE_TOOLS = new Set(['line', 'arrow'])

/** Annotation kinds placed with a single click. */
export const POINT_TOOLS = new Set(['text', 'signature', 'initials', 'note',
  'check', 'cross', 'dot', 'stamp'])

/** Kinds that become real AcroForm fields rather than painted marks. */
export const FIELD_TOOLS = new Set(['field-text', 'field-checkbox', 'field-radio',
  'field-dropdown', 'field-list', 'field-signature'])

export const isBoxTool = (t) => BOX_TOOLS.has(t)
export const isLineTool = (t) => LINE_TOOLS.has(t)
export const isPointTool = (t) => POINT_TOOLS.has(t)
export const isFieldTool = (t) => FIELD_TOOLS.has(t)

/**
 * Marks that destroy content and must be burned into the page bitmap or
 * drawn opaquely, as opposed to ones that may ride along as PDF annotations.
 * Redaction is the one that matters: it has to remove, not cover.
 */
export const DESTRUCTIVE = new Set(['redact'])

export function createPage({ sourceId, sourceIndex, width, height, nativeRotation = 0 }) {
  return {
    id: uid('pg'),
    sourceId,
    sourceIndex,
    width,              // native point size, before any user rotation
    height,
    nativeRotation,     // the page's own /Rotate, from the file
    rotation: 0,        // clockwise delta the user has applied
    crop: null,         // fractional {x,y,w,h} of the visible area, or null
    label: null,        // custom page label, e.g. "iv" or "A-1"
    annotations: [],
  }
}

export function createDocument(name = 'Untitled.pdf') {
  return {
    name,
    pages: [],
    bookmarks: [],      // [{ id, title, pageId, children: [] }]
    attachments: [],    // [{ id, name, bytes, mime }]
    metadata: { title: '', author: '', subject: '', keywords: '', creator: 'dossier' },
    nextBates: null,    // Bates settings, applied at export
  }
}

/** Page size after the user's rotation — what the viewer and export must use. */
export function effectiveSize(page) {
  const quarter = ((page.rotation + page.nativeRotation) / 90) % 2 !== 0
  const w = quarter ? page.height : page.width
  const h = quarter ? page.width : page.height
  if (!page.crop) return { width: w, height: h }
  return { width: w * page.crop.w, height: h * page.crop.h }
}

/** Human page number, honouring any custom label. */
export function pageLabel(doc, index) {
  return doc.pages[index]?.label || String(index + 1)
}

/** Every annotation in the document, tagged with the page it lives on. */
export function allAnnotations(doc) {
  return doc.pages.flatMap((p, i) =>
    p.annotations.map((a) => ({ ...a, pageId: p.id, pageIndex: i })))
}

/**
 * Parse "1,3,5-9" into zero-based indices, which is how every Acrobat dialog
 * that touches a subset of pages takes its input. Out-of-range and reversed
 * ranges are dropped rather than throwing, so a half-typed box does not error.
 */
export function parsePageRange(spec, pageCount) {
  if (!spec || !spec.trim()) return [...Array(pageCount).keys()]
  const out = new Set()
  for (const part of spec.split(',')) {
    const piece = part.trim()
    if (!piece) continue
    const m = piece.match(/^(\d+)\s*-\s*(\d+)$/)
    if (m) {
      const [a, b] = [Number(m[1]), Number(m[2])]
      if (a <= b) for (let i = a; i <= b; i++) if (i >= 1 && i <= pageCount) out.add(i - 1)
    } else if (/^\d+$/.test(piece)) {
      const n = Number(piece)
      if (n >= 1 && n <= pageCount) out.add(n - 1)
    }
  }
  return [...out].sort((a, b) => a - b)
}
