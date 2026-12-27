/**
 * Redaction must REMOVE, not cover.
 *
 * The failure this guards against is silent and serious: a black rectangle
 * drawn over copied text looks identical on screen and in print, while the
 * words underneath come straight back out with select-all, any extraction
 * tool, or a text search. For a supportive housing provider that is a
 * resident's name leaving the building inside a file someone thought was
 * safe to send.
 *
 * The export engine takes an injected renderer, so the raster route can be
 * driven here with a stub canvas and checked without a browser.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { PDFDocument, StandardFonts, PDFName } from '@cantoo/pdf-lib'
import { buildPdf, needsRaster } from './export.js'
import { createDocument, createPage, uid } from './model.js'
import { pageContent } from './testutil.js'

/** A minimal stand-in for a rendered page: a 1x1 white JPEG, big enough to embed. */
const WHITE_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsL' +
  'DBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAAB' +
  'AAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=='

/** Records the rectangles painted, so the test can prove they were applied. */
function stubRenderer() {
  const painted = []
  const render = async () => ({
    canvas: {
      width: 1224, height: 1584,
      getContext: () => ({
        set fillStyle(v) { this._f = v },
        get fillStyle() { return this._f },
        fillRect: (x, y, w, h) => painted.push({ x, y, w, h }),
      }),
      toDataURL: () => WHITE_JPEG,
    },
  })
  return { render, painted }
}

let sources
beforeAll(async () => {
  const src = await PDFDocument.create()
  const font = await src.embedFont(StandardFonts.Helvetica)
  for (const t of ['CONFIDENTIAL RESIDENT NAME', 'ordinary second page']) {
    src.addPage([612, 792]).drawText(t, { x: 72, y: 700, size: 18, font })
  }
  const bytes = await src.save()
  sources = new Map([['s1', { id: 's1', name: 'in.pdf', bytes, encrypted: false, pageCount: 2 }]])
})

const twoPages = () => {
  const d = createDocument('out.pdf')
  d.pages = [
    createPage({ sourceId: 's1', sourceIndex: 0, width: 612, height: 792 }),
    createPage({ sourceId: 's1', sourceIndex: 1, width: 612, height: 792 }),
  ]
  return d
}
const hex = (s) => Buffer.from(s, 'latin1').toString('hex').toUpperCase()

describe('redaction removes the text underneath', () => {
  it('leaves no text operators on the redacted page', async () => {
    const doc = twoPages()
    doc.pages[0].annotations = [{ id: uid(), kind: 'redact', rect: { x: .05, y: .05, w: .9, h: .9 } }]
    const { render } = stubRenderer()
    const bytes = await buildPdf(doc, sources, { render })

    const redacted = await pageContent(bytes, 0)
    expect(redacted).not.toContain('Tj')
    expect(redacted).not.toContain(hex('CONFIDENTIAL'))
  })

  it('does not touch the pages that were not redacted', async () => {
    const doc = twoPages()
    doc.pages[0].annotations = [{ id: uid(), kind: 'redact', rect: { x: .05, y: .05, w: .9, h: .9 } }]
    const { render } = stubRenderer()
    const bytes = await buildPdf(doc, sources, { render })

    const untouched = await pageContent(bytes, 1)
    expect(untouched).toContain('Tj')
    expect(untouched).toContain(hex('ordinary second page'))
  })

  it('paints the rectangle onto the bitmap, in the right place', async () => {
    const doc = twoPages()
    doc.pages[0].annotations = [{ id: uid(), kind: 'redact', rect: { x: .25, y: .5, w: .5, h: .1 } }]
    const { render, painted } = stubRenderer()
    await buildPdf(doc, sources, { render })

    expect(painted).toHaveLength(1)
    // Fractions of a 1224 x 1584 bitmap.
    expect(painted[0]).toEqual({ x: 306, y: 792, w: 612, h: 158.4 })
  })

  it('replaces the page with an image rather than overlaying one', async () => {
    const doc = twoPages()
    doc.pages[0].annotations = [{ id: uid(), kind: 'redact', rect: { x: .1, y: .1, w: .2, h: .05 } }]
    const { render } = stubRenderer()
    const bytes = await buildPdf(doc, sources, { render })

    const out = await PDFDocument.load(bytes)
    const res = out.context.lookup(out.getPage(0).node.get(PDFName.of('Resources')))
    const xobj = res?.get(PDFName.of('XObject'))
    expect(xobj).toBeTruthy()
  })

  it('refuses to export rather than silently dropping a redaction', async () => {
    const doc = twoPages()
    doc.pages[0].annotations = [{ id: uid(), kind: 'redact', rect: { x: .1, y: .1, w: .2, h: .05 } }]
    // No renderer supplied: the page cannot be flattened, so the redaction
    // could not be applied. Exporting anyway would hand someone a file they
    // believe is redacted and is not.
    await expect(buildPdf(doc, sources, {})).rejects.toThrow(/flattened to an image/)
  })

  it('flags an encrypted source for raster even with no marks on it', () => {
    const page = createPage({ sourceId: 'e', sourceIndex: 0, width: 612, height: 792 })
    expect(needsRaster(page, { id: 'e', encrypted: true })).toBe(true)
  })
})
