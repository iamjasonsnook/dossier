import { describe, it, expect } from 'vitest'
import * as op from './operations.js'
import { createDocument, createPage } from './model.js'

const docOf = (n) => {
  const d = createDocument('t.pdf')
  d.pages = Array.from({ length: n }, (_, i) =>
    createPage({ sourceId: 's', sourceIndex: i, width: 612, height: 792 }))
  return d
}
const order = (d) => d.pages.map((p) => p.sourceIndex).join('')

describe('page operations', () => {
  it('moves a page without disturbing the rest', () => {
    expect(order(op.movePage(docOf(5), 0, 3))).toBe('12304')
    expect(order(op.movePage(docOf(5), 4, 0))).toBe('40123')
  })

  it('is a no-op when moving a page onto itself', () => {
    const d = docOf(3)
    expect(op.movePage(d, 1, 1)).toBe(d)
  })

  it('deletes pages', () => {
    expect(order(op.deletePages(docOf(5), [1, 3]))).toBe('024')
  })

  it('refuses to delete every page', () => {
    const d = docOf(3)
    expect(op.deletePages(d, [0, 1, 2])).toBe(d)
  })

  it('duplicates a page with its own copy of the marks', () => {
    let d = docOf(2)
    d = op.addAnnotation(d, 0, { kind: 'highlight', rect: { x: 0, y: 0, w: 1, h: 1 } })
    d = op.duplicatePages(d, [0])
    expect(order(d)).toBe('001')
    const [a, b] = [d.pages[0].annotations[0], d.pages[1].annotations[0]]
    expect(b.id).not.toBe(a.id)
    // Editing the copy must not reach back into the original.
    d = op.updateAnnotation(d, b.id, { color: '#000' })
    expect(d.pages[0].annotations[0].color).toBeUndefined()
  })

  it('extracts a subset into a new document', () => {
    const d = op.extractPages(docOf(6), [1, 2, 5])
    expect(order(d)).toBe('125')
    expect(d.name).toContain('extract')
  })

  it('splits at boundaries and loses no pages', () => {
    const parts = op.splitDocument(docOf(7), [1, 4])
    expect(parts.map(order)).toEqual(['01', '234', '56'])
    expect(parts.reduce((n, p) => n + p.pages.length, 0)).toBe(7)
  })

  it('splits every N pages, with a short final part', () => {
    expect(op.splitEvery(docOf(7), 3).map(order)).toEqual(['012', '345', '6'])
    expect(op.splitEvery(docOf(6), 3).map(order)).toEqual(['012', '345'])
  })

  it('inserts a source at a position', () => {
    const src = { id: 's2', pages: [{ width: 612, height: 792, rotation: 0 }, { width: 612, height: 792, rotation: 0 }] }
    const d = op.insertSourceAt(docOf(3), src, 1)
    expect(d.pages.map((p) => p.sourceId).join(',')).toBe('s,s2,s2,s,s')
  })
})

describe('rotation carries the marks with it', () => {
  it('rotates a box annotation so it stays over the same words', () => {
    let d = docOf(1)
    d = op.addAnnotation(d, 0, { kind: 'highlight', rect: { x: .1, y: .2, w: .3, h: .4 } })
    d = op.rotatePages(d, [0], 90)
    expect(d.pages[0].rotation).toBe(90)
    expect(d.pages[0].annotations[0].rect).toEqual({ x: .4, y: .1, w: .4, h: .3 })
  })

  it('rotates ink strokes, line endpoints and callout anchors', () => {
    let d = docOf(1)
    d = op.addAnnotation(d, 0, { kind: 'ink', strokes: [[[.1, .2], [.3, .4]]] })
    d = op.addAnnotation(d, 0, { kind: 'arrow', from: [.1, .2], to: [.3, .4] })
    d = op.addAnnotation(d, 0, { kind: 'callout', rect: { x: .5, y: .5, w: .2, h: .1 }, anchor: [.1, .2] })
    d = op.rotatePages(d, [0], 90)
    const [ink, arrow, callout] = d.pages[0].annotations
    expect(ink.strokes[0][0]).toEqual([.8, .1])
    expect(arrow.from).toEqual([.8, .1])
    expect(callout.anchor).toEqual([.8, .1])
  })

  it('returns to the original after four quarter turns', () => {
    let d = docOf(1)
    d = op.addAnnotation(d, 0, { kind: 'highlight', rect: { x: .1, y: .2, w: .3, h: .4 } })
    const before = d.pages[0].annotations[0].rect
    for (let i = 0; i < 4; i++) d = op.rotatePages(d, [0], 90)
    const after = d.pages[0].annotations[0].rect
    expect(d.pages[0].rotation).toBe(0)
    for (const k of ['x', 'y', 'w', 'h']) expect(after[k]).toBeCloseTo(before[k], 9)
  })
})

describe('annotations', () => {
  it('adds, updates and removes', () => {
    let d = docOf(2)
    d = op.addAnnotation(d, 1, { kind: 'note', value: 'hi' })
    const id = d.pages[1].annotations[0].id
    d = op.updateAnnotation(d, id, { value: 'changed' })
    expect(d.pages[1].annotations[0].value).toBe('changed')
    d = op.removeAnnotation(d, id)
    expect(d.pages[1].annotations).toHaveLength(0)
  })

  it('leaves untouched pages identical, so React can skip them', () => {
    let d = docOf(3)
    d = op.addAnnotation(d, 0, { kind: 'note' })
    const before = d.pages[2]
    d = op.updateAnnotation(d, d.pages[0].annotations[0].id, { value: 'x' })
    expect(d.pages[2]).toBe(before)
  })
})

describe('bookmarks', () => {
  it('adds, renames and removes nested bookmarks', () => {
    let d = docOf(3)
    d = op.addBookmark(d, 'Lease', d.pages[0].id)
    const id = d.bookmarks[0].id
    d.bookmarks[0].children = [{ id: 'child', title: 'Sigs', pageId: d.pages[2].id, children: [] }]
    d = op.renameBookmark(d, 'child', 'Signatures')
    expect(d.bookmarks[0].children[0].title).toBe('Signatures')
    d = op.removeBookmark(d, 'child')
    expect(d.bookmarks[0].children).toHaveLength(0)
    d = op.removeBookmark(d, id)
    expect(d.bookmarks).toHaveLength(0)
  })
})

describe('undo history', () => {
  it('walks back and forward', () => {
    const a = docOf(3), b = docOf(4), c = docOf(5)
    let h = { past: [], future: [] }
    h = op.pushHistory(h, a)
    h = op.pushHistory(h, b)
    const back = op.undo(h, c)
    expect(back.doc).toBe(b)
    const back2 = op.undo(back.history, back.doc)
    expect(back2.doc).toBe(a)
    const fwd = op.redo(back2.history, back2.doc)
    expect(fwd.doc).toBe(b)
  })

  it('returns null at the ends rather than throwing', () => {
    expect(op.undo({ past: [], future: [] }, docOf(1))).toBeNull()
    expect(op.redo({ past: [], future: [] }, docOf(1))).toBeNull()
  })

  it('a new change clears the redo branch', () => {
    let h = op.pushHistory({ past: [], future: [] }, docOf(1))
    const back = op.undo(h, docOf(2))
    expect(back.history.future).toHaveLength(1)
    h = op.pushHistory(back.history, docOf(3))
    expect(h.future).toHaveLength(0)
  })

  it('is bounded so a long session cannot grow without limit', () => {
    let h = { past: [], future: [] }
    for (let i = 0; i < op.HISTORY_LIMIT + 20; i++) h = op.pushHistory(h, docOf(1))
    expect(h.past).toHaveLength(op.HISTORY_LIMIT)
  })
})
