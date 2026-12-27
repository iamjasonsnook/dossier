/**
 * Export engine tests.
 *
 * These go through the COPY route, which is the one that matters for
 * fidelity: real text, real fonts, annotations drawn on top. The raster
 * route needs a canvas and is covered by driving the app in a browser.
 */
import { describe, it, expect, beforeAll } from 'vitest'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { buildPdf, needsRaster, pagesLosingText } from './export.js'
import { createDocument, createPage, uid } from './model.js'
import { pageContent, drawnText } from './testutil.js'

let sources, srcBytes

beforeAll(async () => {
  const src = await PDFDocument.create()
  const font = await src.embedFont(StandardFonts.Helvetica)
  for (const t of ['FIRST PAGE TEXT', 'SECOND PAGE TEXT']) {
    const p = src.addPage([612, 792])
    p.drawText(t, { x: 72, y: 700, size: 18, font })
  }
  srcBytes = await src.save()
  sources = new Map([['s1', { id: 's1', name: 'in.pdf', bytes: srcBytes, encrypted: false, pageCount: 2 }]])
})

const threePageDoc = () => {
  const doc = createDocument('out.pdf')
  doc.pages = [
    createPage({ sourceId: 's1', sourceIndex: 1, width: 612, height: 792 }),
    createPage({ sourceId: 's1', sourceIndex: 0, width: 612, height: 792 }),
    createPage({ sourceId: 's1', sourceIndex: 0, width: 612, height: 792 }),
  ]
  return doc
}

const latin1 = (bytes) => Buffer.from(bytes).toString('latin1')

describe('page assembly', () => {
  it('reorders, duplicates and rotates without touching page content', async () => {
    const doc = threePageDoc()
    doc.pages[1].rotation = 90
    const out = await PDFDocument.load(await buildPdf(doc, sources))
    expect(out.getPageCount()).toBe(3)
    expect(out.getPage(1).getRotation().angle).toBe(90)
  })

  it('keeps real text on copied pages', async () => {
    const doc = threePageDoc()
    const text = latin1(await buildPdf(doc, sources))
    // Uncompressed object streams are off only when encrypting, so look for
    // the font rather than the glyphs: a rasterized page would carry neither.
    expect(text).toContain('/Font')
    expect(text).not.toContain('/Subtype /Image')
  })

  it('applies a crop box without discarding content', async () => {
    const doc = threePageDoc()
    doc.pages[0].crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }
    const out = await PDFDocument.load(await buildPdf(doc, sources))
    const box = out.getPage(0).getCropBox()
    expect(box.width).toBeCloseTo(612 * 0.8, 0)
    expect(box.height).toBeCloseTo(792 * 0.8, 0)
  })
})

describe('annotations', () => {
  it('actually writes annotation text into the page content stream', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [
      { id: uid(), kind: 'text', rect: { x: .1, y: .3, w: .5 }, value: 'Typed annotation' },
      { id: uid(), kind: 'stamp', rect: { x: .3, y: .9 }, value: 'APPROVED' },
    ]
    const content = await pageContent(await buildPdf(doc, sources), 0)
    expect(content).toContain(drawnText('Typed annotation'))
    expect(content).toContain(drawnText('APPROVED'))
  })

  it('draws every mark kind without throwing', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [
      { id: uid(), kind: 'highlight', rect: { x: .1, y: .1, w: .3, h: .03 } },
      { id: uid(), kind: 'underline', rect: { x: .1, y: .2, w: .3, h: .02 } },
      { id: uid(), kind: 'strikeout', rect: { x: .1, y: .25, w: .3, h: .02 } },
      { id: uid(), kind: 'text', rect: { x: .1, y: .3, w: .5 }, value: 'Typed annotation' },
      { id: uid(), kind: 'callout', rect: { x: .5, y: .35, w: .3, h: .1 }, value: 'See clause 4', anchor: [.2, .3] },
      { id: uid(), kind: 'rect', rect: { x: .5, y: .5, w: .2, h: .1 } },
      { id: uid(), kind: 'oval', rect: { x: .2, y: .5, w: .2, h: .1 } },
      { id: uid(), kind: 'line', from: [.1, .6], to: [.4, .65] },
      { id: uid(), kind: 'arrow', from: [.2, .6], to: [.5, .75] },
      { id: uid(), kind: 'ink', strokes: [[[.1, .8], [.2, .82], [.3, .79]]] },
      { id: uid(), kind: 'check', rect: { x: .6, y: .2 } },
      { id: uid(), kind: 'cross', rect: { x: .65, y: .2 } },
      { id: uid(), kind: 'dot', rect: { x: .7, y: .2 } },
      { id: uid(), kind: 'stamp', rect: { x: .3, y: .9 }, value: 'APPROVED' },
    ]
    const out = await PDFDocument.load(await buildPdf(doc, sources))
    expect(out.getPageCount()).toBe(3)
  })

  it('writes a sticky note as a collapsible PDF annotation, not paint', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [
      { id: uid(), kind: 'note', rect: { x: .8, y: .1 }, value: 'Check this clause', author: 'Jason' },
    ]
    const text = latin1(await buildPdf(doc, sources, { password: { user: 'x' } }))
    // Annotation dictionaries are not inside a content stream, so they stay
    // readable in the file; encrypting keeps object streams off.
    expect(text).toMatch(/\/Subtype\s*\/Text/)
  })

  it('wraps long text onto several lines instead of running off the page', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [{
      id: uid(), kind: 'text', rect: { x: .1, y: .3, w: .3 },
      value: 'A very long annotation that must wrap across several lines rather than running off the edge of the page entirely',
    }]
    const content = await pageContent(await buildPdf(doc, sources), 0)
    // One Tj per line, and pdf-lib writes hex strings, so count those.
    expect((content.match(/> Tj/g) || []).length).toBeGreaterThan(2)
    expect(content).not.toContain(drawnText(
      'A very long annotation that must wrap across several lines rather than running off the edge of the page entirely'))
  })
})

describe('form fields', () => {
  it('creates real AcroForm fields', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [
      { id: uid(), kind: 'field-text', rect: { x: .1, y: .9, w: .3, h: .03 }, name: 'tenant_name' },
      { id: uid(), kind: 'field-checkbox', rect: { x: .5, y: .9, w: .02, h: .02 }, name: 'agreed' },
      { id: uid(), kind: 'field-dropdown', rect: { x: .6, y: .9, w: .2, h: .03 }, name: 'unit', options: ['101', '102'] },
    ]
    const out = await PDFDocument.load(await buildPdf(doc, sources))
    const names = out.getForm().getFields().map((f) => f.getName()).sort()
    expect(names).toEqual(['agreed', 'tenant_name', 'unit'])
  })

  it('flattens fields when asked, leaving none fillable', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [
      { id: uid(), kind: 'field-text', rect: { x: .1, y: .9, w: .3, h: .03 }, name: 'tenant_name', value: 'A. Tenant' },
    ]
    const out = await PDFDocument.load(await buildPdf(doc, sources, { flattenForms: true }))
    expect(out.getForm().getFields()).toHaveLength(0)
  })

  it('survives a duplicate field name rather than losing the export', async () => {
    const doc = threePageDoc()
    doc.pages[0].annotations = [
      { id: uid(), kind: 'field-text', rect: { x: .1, y: .9, w: .3, h: .03 }, name: 'dupe' },
      { id: uid(), kind: 'field-text', rect: { x: .1, y: .8, w: .3, h: .03 }, name: 'dupe' },
    ]
    const out = await PDFDocument.load(await buildPdf(doc, sources))
    expect(out.getForm().getFields().length).toBeGreaterThanOrEqual(1)
  })
})

describe('document furniture', () => {
  it('stamps Bates numbers that increment across pages', async () => {
    const doc = threePageDoc()
    const bytes = await buildPdf(doc, sources, { bates: { prefix: 'SWH-', start: 1, digits: 6 } })
    expect(await pageContent(bytes, 0)).toContain(drawnText('SWH-000001'))
    expect(await pageContent(bytes, 2)).toContain(drawnText('SWH-000003'))
  })

  it('expands header tokens per page', async () => {
    const doc = threePageDoc()
    const bytes = await buildPdf(doc, sources, {
      headersFooters: [{ position: 'header-center', text: 'page <<page>> of <<pages>>' }],
    })
    expect(await pageContent(bytes, 0)).toContain(drawnText('page 1 of 3'))
    expect(await pageContent(bytes, 2)).toContain(drawnText('page 3 of 3'))
  })

  it('writes an outline', async () => {
    const doc = threePageDoc()
    doc.bookmarks = [{
      id: 'b1', title: 'Lease', pageId: doc.pages[0].id,
      children: [{ id: 'b2', title: 'Signatures', pageId: doc.pages[2].id, children: [] }],
    }]
    const text = latin1(await buildPdf(doc, sources, { password: { user: 'x' } }))
    expect(text).toContain('/Outlines')
    expect(text).toContain('Signatures')
  })

  it('sets metadata', async () => {
    const doc = threePageDoc()
    doc.metadata = { title: 'Lease packet', author: 'SWH', subject: '', keywords: 'lease, 2026', creator: 'dossier' }
    const out = await PDFDocument.load(await buildPdf(doc, sources))
    expect(out.getTitle()).toBe('Lease packet')
    expect(out.getAuthor()).toBe('SWH')
  })
})

describe('protection', () => {
  it('encrypts with a user password', async () => {
    const doc = threePageDoc()
    const text = latin1(await buildPdf(doc, sources, { password: { user: 'open-me', owner: 'owner' } }))
    expect(text).toContain('/Encrypt')
  })

  it('scrubs identifying metadata when asked', async () => {
    const doc = threePageDoc()
    doc.metadata = { title: 'Confidential lease', author: 'Jason Snook', subject: '', keywords: '', creator: 'dossier' }
    const out = await PDFDocument.load(await buildPdf(doc, sources, { removeHiddenData: true }))
    expect(out.getTitle() || '').toBe('')
    expect(out.getAuthor() || '').toBe('')
  })

  it('routes a redacted page to raster so the text cannot come back', async () => {
    const page = createPage({ sourceId: 's1', sourceIndex: 0, width: 612, height: 792 })
    page.annotations = [{ id: uid(), kind: 'redact', rect: { x: .1, y: .1, w: .3, h: .05 } }]
    expect(needsRaster(page, sources.get('s1'))).toBe(true)

    const clean = createPage({ sourceId: 's1', sourceIndex: 0, width: 612, height: 792 })
    expect(needsRaster(clean, sources.get('s1'))).toBe(false)
  })

  it('routes every page of an encrypted source to raster', async () => {
    const page = createPage({ sourceId: 'enc', sourceIndex: 0, width: 612, height: 792 })
    expect(needsRaster(page, { id: 'enc', encrypted: true })).toBe(true)
  })

  it('reports which pages will lose their text layer', async () => {
    const doc = threePageDoc()
    doc.pages[1].annotations = [{ id: uid(), kind: 'redact', rect: { x: .1, y: .1, w: .2, h: .05 } }]
    expect(pagesLosingText(doc, sources)).toEqual([1])
  })
})
