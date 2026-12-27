/**
 * Document operations.
 *
 * Every change to the document goes through here, as a pure function from one
 * document to the next. Nothing mutates in place: undo is then just keeping
 * the previous object, and React re-renders correctly because identity
 * changes. It also means each operation can be tested without a browser.
 */
import { createPage, uid, parsePageRange } from './model.js'
import { normalizeRotation, rotateFractionalRect, rotatePoints } from './geometry.js'

const replacePages = (doc, pages) => ({ ...doc, pages })

/** Add every page of a freshly opened source to the end of the document. */
export function appendSource(doc, source) {
  const pages = source.pages.map((p, i) => createPage({
    sourceId: source.id,
    sourceIndex: i,
    width: p.width,
    height: p.height,
    nativeRotation: p.rotation,
  }))
  return replacePages(doc, [...doc.pages, ...pages])
}

/** Insert a source's pages at a position, for Acrobat's "Insert from file". */
export function insertSourceAt(doc, source, at) {
  const pages = source.pages.map((p, i) => createPage({
    sourceId: source.id, sourceIndex: i, width: p.width, height: p.height, nativeRotation: p.rotation,
  }))
  const next = [...doc.pages]
  next.splice(Math.max(0, Math.min(at, next.length)), 0, ...pages)
  return replacePages(doc, next)
}

export function movePage(doc, from, to) {
  if (from === to || from < 0 || from >= doc.pages.length) return doc
  const next = [...doc.pages]
  const [page] = next.splice(from, 1)
  next.splice(Math.max(0, Math.min(to, next.length)), 0, page)
  return replacePages(doc, next)
}

export function deletePages(doc, indices) {
  const drop = new Set(indices)
  // Refuse to empty the document: an empty PDF is not a thing a user wants,
  // and every panel would need a second empty state for it.
  if (drop.size >= doc.pages.length) return doc
  return replacePages(doc, doc.pages.filter((_, i) => !drop.has(i)))
}

export function duplicatePages(doc, indices) {
  const next = []
  doc.pages.forEach((p, i) => {
    next.push(p)
    if (indices.includes(i)) {
      next.push({
        ...p,
        id: uid('pg'),
        // Deep-copy the marks, or editing the copy would edit the original.
        annotations: p.annotations.map((a) => ({ ...a, id: uid('an') })),
      })
    }
  })
  return replacePages(doc, next)
}

/**
 * Rotate pages, taking their marks with them.
 *
 * Rotating the page but not its annotations is the obvious bug here: the
 * highlight stays where it was on screen while the words move out from under
 * it.
 */
export function rotatePages(doc, indices, delta) {
  const set = new Set(indices)
  return replacePages(doc, doc.pages.map((p, i) => {
    if (!set.has(i)) return p
    return {
      ...p,
      rotation: normalizeRotation(p.rotation + delta),
      crop: p.crop ? rotateFractionalRect(p.crop, delta) : null,
      annotations: p.annotations.map((a) => ({
        ...a,
        rect: a.rect ? rotateFractionalRect(a.rect, delta) : a.rect,
        from: a.from ? rotatePoints([a.from], delta)[0] : a.from,
        to: a.to ? rotatePoints([a.to], delta)[0] : a.to,
        anchor: a.anchor ? rotatePoints([a.anchor], delta)[0] : a.anchor,
        strokes: a.strokes ? a.strokes.map((s) => rotatePoints(s, delta)) : a.strokes,
      })),
    }
  }))
}

export function cropPages(doc, indices, crop) {
  const set = new Set(indices)
  return replacePages(doc, doc.pages.map((p, i) => (set.has(i) ? { ...p, crop } : p)))
}

export function setPageLabel(doc, index, label) {
  return replacePages(doc, doc.pages.map((p, i) => (i === index ? { ...p, label: label || null } : p)))
}

/** Keep only the named pages — Acrobat's Extract, as a new document. */
export function extractPages(doc, indices) {
  const keep = new Set(indices)
  return { ...doc, name: doc.name.replace(/\.pdf$/i, '') + '-extract.pdf',
    pages: doc.pages.filter((_, i) => keep.has(i)), bookmarks: [] }
}

/**
 * Split into several documents at the given boundaries.
 * `after` holds the zero-based index each part ends on.
 */
export function splitDocument(doc, after) {
  const bounds = [...new Set(after)].sort((a, b) => a - b).filter((i) => i >= 0 && i < doc.pages.length - 1)
  const parts = []
  let start = 0
  for (const end of [...bounds, doc.pages.length - 1]) {
    parts.push({
      ...doc,
      name: `${doc.name.replace(/\.pdf$/i, '')}-${parts.length + 1}.pdf`,
      pages: doc.pages.slice(start, end + 1),
      bookmarks: [],
    })
    start = end + 1
  }
  return parts
}

/** Split into fixed-size chunks — the common "every N pages" case. */
export function splitEvery(doc, n) {
  if (n < 1) return [doc]
  const after = []
  for (let i = n - 1; i < doc.pages.length - 1; i += n) after.push(i)
  return splitDocument(doc, after)
}

// ─── Annotations ─────────────────────────────────────────────────────────────

export function addAnnotation(doc, pageIndex, annotation) {
  return replacePages(doc, doc.pages.map((p, i) => (
    i === pageIndex ? { ...p, annotations: [...p.annotations, { id: uid('an'), ...annotation }] } : p
  )))
}

export function updateAnnotation(doc, annotationId, patch) {
  return replacePages(doc, doc.pages.map((p) => {
    if (!p.annotations.some((a) => a.id === annotationId)) return p
    return { ...p, annotations: p.annotations.map((a) => (a.id === annotationId ? { ...a, ...patch } : a)) }
  }))
}

export function removeAnnotation(doc, annotationId) {
  return replacePages(doc, doc.pages.map((p) => {
    if (!p.annotations.some((a) => a.id === annotationId)) return p
    return { ...p, annotations: p.annotations.filter((a) => a.id !== annotationId) }
  }))
}

export function clearAnnotations(doc, pageIndex) {
  return replacePages(doc, doc.pages.map((p, i) => (i === pageIndex ? { ...p, annotations: [] } : p)))
}

// ─── Bookmarks ───────────────────────────────────────────────────────────────

export function addBookmark(doc, title, pageId) {
  return { ...doc, bookmarks: [...doc.bookmarks, { id: uid('bm'), title, pageId, children: [] }] }
}

const mapTree = (nodes, fn) => nodes.map((n) => fn({ ...n, children: mapTree(n.children || [], fn) }))

export function renameBookmark(doc, id, title) {
  return { ...doc, bookmarks: mapTree(doc.bookmarks, (n) => (n.id === id ? { ...n, title } : n)) }
}

export function removeBookmark(doc, id) {
  const prune = (nodes) => nodes.filter((n) => n.id !== id).map((n) => ({ ...n, children: prune(n.children || []) }))
  return { ...doc, bookmarks: prune(doc.bookmarks) }
}

// ─── Undo ────────────────────────────────────────────────────────────────────

/**
 * A bounded history of whole documents.
 *
 * Documents here are references into sources, not page bytes, so a snapshot
 * is small — a few hundred objects even for a long document. Storing whole
 * snapshots instead of inverse operations means every operation gets undo for
 * free and none of them can get it subtly wrong.
 */
export const HISTORY_LIMIT = 50

export function pushHistory(history, doc) {
  const past = [...history.past, doc].slice(-HISTORY_LIMIT)
  return { past, future: [] }
}

export function undo(history, current) {
  if (!history.past.length) return null
  const past = [...history.past]
  const doc = past.pop()
  return { doc, history: { past, future: [current, ...history.future].slice(0, HISTORY_LIMIT) } }
}

export function redo(history, current) {
  if (!history.future.length) return null
  const [doc, ...future] = history.future
  return { doc, history: { past: [...history.past, current].slice(-HISTORY_LIMIT), future } }
}

export { parsePageRange }
