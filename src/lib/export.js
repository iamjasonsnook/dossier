/**
 * Export: turning the document model back into a PDF.
 *
 * Two routes per page, and choosing between them is the whole design:
 *
 *   COPY   The page is lifted from its source with copyPages, keeping real
 *          text, vectors and fonts. Marks are drawn on top as PDF content.
 *          This is the default, because it preserves searchable text.
 *
 *   RASTER The page is rendered to a bitmap and embedded as an image. Used
 *          when the page carries a REDACTION, or when the source is
 *          encrypted and pdf-lib cannot read its objects.
 *
 * The renderer is INJECTED rather than imported. Importing pdf.js here would
 * pull its whole canvas display stack into the export engine, tying a module
 * that is otherwise pure document-to-bytes to a browser — and making it
 * untestable outside one. Callers pass `render`; only the raster route uses it.
 *
 * Redaction is the reason RASTER exists. A black rectangle drawn over text in
 * a copied page hides nothing: the text is still in the content stream and
 * comes straight back out with select-all or any extraction tool. Flattening
 * the page to pixels and painting the rectangle onto those pixels is what
 * makes the removal real. It costs the text layer on that page, which the UI
 * says plainly before anyone relies on it.
 */
import { PDFDocument, StandardFonts, degrees, rgb } from '@cantoo/pdf-lib'
import { toPdfRect, toPdfPoint, rotateFractionalRect, rotatePoints } from './geometry.js'
import { DESTRUCTIVE, isFieldTool } from './model.js'

const RASTER_SCALE = 2      // ~144 dpi for a letter page; legible without bloat
const HIGHLIGHT = rgb(0.992, 0.906, 0.404)

const hexToRgb = (hex) => {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

/** Does this page have to be flattened to pixels? */
export function needsRaster(page, source) {
  if (source?.encrypted) return true
  return page.annotations.some((a) => DESTRUCTIVE.has(a.kind))
}

/** Pages that will lose their text layer, so the UI can warn before export. */
export function pagesLosingText(doc, sources) {
  return doc.pages
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => needsRaster(p, sources.get(p.sourceId)))
    .map(({ i }) => i)
}

/**
 * Render one page to a bitmap with its destructive marks burned in.
 * Everything else is left to be drawn as vector content afterwards, so a
 * rasterized page still gets crisp text from annotations.
 */
async function rasterizePage(page, source, render) {
  if (!render) {
    throw new Error(
      `Page ${page.sourceIndex + 1} needs to be flattened to an image ` +
      '(it carries a redaction, or its source is encrypted) but no renderer was supplied.',
    )
  }
  const base = Math.max(page.width, page.height) * RASTER_SCALE
  const targetWidth = (page.rotation / 90) % 2 !== 0
    ? page.height * RASTER_SCALE
    : page.width * RASTER_SCALE
  const { canvas } = await render(source, page.sourceIndex, {
    width: Math.min(targetWidth, base * 2),
    rotation: page.rotation,
    dpr: 1,
  })

  const ctx = canvas.getContext('2d')
  for (const a of page.annotations) {
    if (!DESTRUCTIVE.has(a.kind)) continue
    const r = a.rect
    ctx.fillStyle = a.color || '#000000'
    ctx.fillRect(r.x * canvas.width, r.y * canvas.height, r.w * canvas.width, r.h * canvas.height)
  }

  // JPEG at high quality is a fraction of PNG's size on scanned pages and
  // indistinguishable at print resolution. Pages are opaque white, so there
  // is no alpha to lose.
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
  return { dataUrl, width: canvas.width, height: canvas.height }
}

const dataUrlToBytes = (dataUrl) => {
  const bin = atob(dataUrl.split(',')[1])
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Wrap text to a width, measured in the font actually being written. */
function wrapText(text, font, size, maxWidth) {
  const lines = []
  for (const paragraph of String(text).split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !line) {
        line = candidate
      } else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  return lines
}

/**
 * Draw one annotation onto an output page.
 *
 * Marks are stored against the page as the user sees it; the page may also
 * carry its own /Rotate. Both are already folded into `size`, so coordinates
 * here are a straight fractional-to-points conversion.
 */
async function drawAnnotation(out, pdfPage, a, size, fonts) {
  const { width: pw, height: ph } = size
  const r = a.rect || { x: 0, y: 0, w: 0, h: 0 }

  switch (a.kind) {
    case 'redact':
      // Already burned into the bitmap. Drawn again only as belt and braces
      // for the impossible case of a redaction on a non-rasterized page.
      pdfPage.drawRectangle({ ...toPdfRect(r, pw, ph), color: rgb(0, 0, 0) })
      break

    case 'highlight':
      pdfPage.drawRectangle({
        ...toPdfRect(r, pw, ph),
        color: a.color ? hexToRgb(a.color) : HIGHLIGHT,
        // Multiply keeps the words underneath black and legible instead of
        // veiling them behind a translucent wash.
        blendMode: 'Multiply',
      })
      break

    case 'underline':
    case 'strikeout': {
      const box = toPdfRect(r, pw, ph)
      const y = a.kind === 'underline' ? box.y + 1 : box.y + box.height / 2
      pdfPage.drawLine({
        start: { x: box.x, y },
        end: { x: box.x + box.width, y },
        thickness: Math.max(1, box.height * 0.07),
        color: hexToRgb(a.color || '#D03B3B'),
      })
      break
    }

    case 'rect':
      pdfPage.drawRectangle({
        ...toPdfRect(r, pw, ph),
        borderColor: hexToRgb(a.color || '#D03B3B'),
        borderWidth: a.strokeWidth ?? 1.5,
        color: a.fill ? hexToRgb(a.fill) : undefined,
        opacity: a.fill ? (a.fillOpacity ?? 0.25) : undefined,
      })
      break

    case 'oval': {
      const b = toPdfRect(r, pw, ph)
      pdfPage.drawEllipse({
        x: b.x + b.width / 2,
        y: b.y + b.height / 2,
        xScale: b.width / 2,
        yScale: b.height / 2,
        borderColor: hexToRgb(a.color || '#D03B3B'),
        borderWidth: a.strokeWidth ?? 1.5,
        color: a.fill ? hexToRgb(a.fill) : undefined,
        opacity: a.fill ? (a.fillOpacity ?? 0.25) : undefined,
      })
      break
    }

    case 'line':
    case 'arrow': {
      const s = toPdfPoint([a.from[0], a.from[1]], pw, ph)
      const e = toPdfPoint([a.to[0], a.to[1]], pw, ph)
      const colour = hexToRgb(a.color || '#D03B3B')
      const thickness = a.strokeWidth ?? 1.5
      pdfPage.drawLine({ start: s, end: e, thickness, color: colour })
      if (a.kind === 'arrow') {
        const ang = Math.atan2(e.y - s.y, e.x - s.x)
        const head = Math.max(6, thickness * 4)
        for (const spread of [Math.PI * 0.82, -Math.PI * 0.82]) {
          pdfPage.drawLine({
            start: e,
            end: { x: e.x + head * Math.cos(ang + spread), y: e.y + head * Math.sin(ang + spread) },
            thickness,
            color: colour,
          })
        }
      }
      break
    }

    case 'ink': {
      const colour = hexToRgb(a.color || '#D03B3B')
      const thickness = a.strokeWidth ?? 2
      for (const stroke of a.strokes || []) {
        for (let i = 1; i < stroke.length; i++) {
          pdfPage.drawLine({
            start: toPdfPoint(stroke[i - 1], pw, ph),
            end: toPdfPoint(stroke[i], pw, ph),
            thickness,
            color: colour,
          })
        }
      }
      break
    }

    case 'text':
    case 'callout': {
      const font = fonts.body
      const size = (a.fontSize ?? 12)
      const maxWidth = (a.rect.w || 0.4) * pw
      const lines = wrapText(a.value ?? '', font, size, maxWidth)
      const lineHeight = size * 1.4
      const top = (1 - a.rect.y) * ph
      if (a.kind === 'callout') {
        const box = toPdfRect(a.rect, pw, ph)
        pdfPage.drawRectangle({
          ...box,
          height: Math.max(box.height, lines.length * lineHeight + 8),
          borderColor: hexToRgb(a.color || '#D03B3B'),
          borderWidth: 1,
          color: rgb(1, 1, 1),
          opacity: 0.92,
        })
        if (a.anchor) {
          pdfPage.drawLine({
            start: toPdfPoint(a.anchor, pw, ph),
            end: { x: box.x, y: box.y + box.height },
            thickness: 1,
            color: hexToRgb(a.color || '#D03B3B'),
          })
        }
      }
      lines.forEach((line, i) => {
        pdfPage.drawText(line, {
          x: a.rect.x * pw + (a.kind === 'callout' ? 4 : 0),
          y: top - size - i * lineHeight - (a.kind === 'callout' ? 4 : 0),
          size,
          font,
          color: hexToRgb(a.textColor || '#1A1A1A'),
        })
      })
      break
    }

    case 'signature':
    case 'initials':
    case 'stamp-image': {
      if (!a.image) break
      const bytes = dataUrlToBytes(a.image)
      const img = a.image.startsWith('data:image/png')
        ? await out.embedPng(bytes)
        : await out.embedJpg(bytes)
      const w = (a.rect.w || 0.22) * pw
      const h = w * (img.height / img.width)
      pdfPage.drawImage(img, { x: a.rect.x * pw, y: (1 - a.rect.y) * ph - h, width: w, height: h })
      break
    }

    case 'check':
    case 'cross':
    case 'dot': {
      const glyph = a.kind === 'check' ? '✓' : a.kind === 'cross' ? '✗' : '●'
      const size = (a.fontSize ?? 14)
      pdfPage.drawText(glyph, {
        x: a.rect.x * pw,
        y: (1 - a.rect.y) * ph - size,
        size,
        font: fonts.symbol,
        color: hexToRgb(a.color || '#1A1A1A'),
      })
      break
    }

    case 'stamp': {
      const size = a.fontSize ?? 18
      const label = a.value || 'APPROVED'
      const colour = hexToRgb(a.color || '#D03B3B')
      const textWidth = fonts.bold.widthOfTextAtSize(label, size)
      const x = a.rect.x * pw
      const y = (1 - a.rect.y) * ph - size
      pdfPage.drawRectangle({
        x: x - 6, y: y - 5, width: textWidth + 12, height: size + 10,
        borderColor: colour, borderWidth: 2,
      })
      pdfPage.drawText(label, { x, y, size, font: fonts.bold, color: colour })
      break
    }

    case 'note':
      // A sticky note is a comment, not page furniture. It is written as a
      // real PDF Text annotation below, not painted here, so it stays
      // collapsible in any reader instead of becoming a permanent blot.
      break

    default:
      break
  }
}

/** Headers, footers and Bates numbers: the same machinery with different text. */
function stampRunningText(pdfPage, size, text, { position, margin, fontSize, font, color }) {
  if (!text) return
  const { width: pw, height: ph } = size
  const w = font.widthOfTextAtSize(text, fontSize)
  const xs = {
    left: margin,
    center: (pw - w) / 2,
    right: pw - margin - w,
  }
  pdfPage.drawText(text, {
    x: xs[position.split('-')[1]] ?? margin,
    y: position.startsWith('header') ? ph - margin - fontSize : margin,
    size: fontSize,
    font,
    color: hexToRgb(color || '#4A4A4A'),
  })
}

const expandTokens = (template, { pageNumber, pageCount, name }) =>
  String(template)
    .replace(/<<page>>/gi, pageNumber)
    .replace(/<<pages>>/gi, pageCount)
    .replace(/<<date>>/gi, new Date().toLocaleDateString())
    .replace(/<<filename>>/gi, name)

/**
 * Build the output PDF.
 *
 * `options` carries everything the dialogs collect: headers/footers, Bates,
 * watermark, background, flattening and encryption.
 */
export async function buildPdf(doc, sources, options = {}) {
  const out = await PDFDocument.create()
  const fonts = {
    body: await out.embedFont(StandardFonts.Helvetica),
    bold: await out.embedFont(StandardFonts.HelveticaBold),
    symbol: await out.embedFont(StandardFonts.ZapfDingbats).catch(() => null)
      ?? await out.embedFont(StandardFonts.Helvetica),
  }

  // copyPages is per source document, so each source is loaded once and its
  // pages pulled in a single call — copying one page at a time re-parses the
  // whole file each time and is dramatically slower on large documents.
  const copyCache = new Map()
  const loadForCopy = async (source) => {
    if (copyCache.has(source.id)) return copyCache.get(source.id)
    const loaded = await PDFDocument.load(source.bytes, { ignoreEncryption: true })
    copyCache.set(source.id, loaded)
    return loaded
  }

  for (const [index, page] of doc.pages.entries()) {
    const source = sources.get(page.sourceId)
    if (!source) continue

    let pdfPage
    if (needsRaster(page, source)) {
      const { dataUrl, width, height } = await rasterizePage(page, source, options.render)
      const img = await out.embedJpg(dataUrlToBytes(dataUrl))
      const quarter = (page.rotation / 90) % 2 !== 0
      const pw = quarter ? page.height : page.width
      const ph = quarter ? page.width : page.height
      pdfPage = out.addPage([pw, ph])
      pdfPage.drawImage(img, { x: 0, y: 0, width: pw, height: ph })
      void width; void height
    } else {
      const donor = await loadForCopy(source)
      const [copied] = await out.copyPages(donor, [page.sourceIndex])
      pdfPage = out.addPage(copied)
      if (page.rotation) {
        pdfPage.setRotation(degrees((pdfPage.getRotation().angle + page.rotation) % 360))
      }
    }

    // Crop is applied as a CropBox so the content is preserved and the change
    // is reversible, which is what Acrobat does — destroying the surrounding
    // content would make a mis-crop unrecoverable.
    if (page.crop) {
      const { width: fw, height: fh } = pdfPage.getSize()
      pdfPage.setCropBox(
        page.crop.x * fw,
        (1 - page.crop.y - page.crop.h) * fh,
        page.crop.w * fw,
        page.crop.h * fh,
      )
    }

    const size = pdfPage.getSize()
    for (const a of page.annotations) {
      if (isFieldTool(a.kind)) continue          // form fields are added below
      await drawAnnotation(out, pdfPage, a, size, fonts)
    }

    if (options.background?.text) {
      stampRunningText(pdfPage, size, options.background.text, {
        position: 'footer-center', margin: size.height / 2,
        fontSize: options.background.fontSize ?? 60,
        font: fonts.bold, color: options.background.color ?? '#EEEEEE',
      })
    }
    if (options.watermark?.text) {
      const wm = options.watermark
      const fontSize = wm.fontSize ?? 48
      const w = fonts.bold.widthOfTextAtSize(wm.text, fontSize)
      pdfPage.drawText(wm.text, {
        x: (size.width - w) / 2,
        y: size.height / 2 - fontSize / 2,
        size: fontSize,
        font: fonts.bold,
        color: hexToRgb(wm.color || '#9B1B5D'),
        opacity: wm.opacity ?? 0.15,
        rotate: degrees(wm.rotation ?? 45),
      })
    }

    const ctx = { pageNumber: index + 1, pageCount: doc.pages.length, name: doc.name }
    for (const hf of options.headersFooters || []) {
      if (hf.pages && !hf.pages.includes(index)) continue
      stampRunningText(pdfPage, size, expandTokens(hf.text, ctx), {
        position: hf.position, margin: hf.margin ?? 36,
        fontSize: hf.fontSize ?? 9, font: fonts.body, color: hf.color,
      })
    }
    if (options.bates) {
      const b = options.bates
      const n = (b.start ?? 1) + index
      const text = `${b.prefix ?? ''}${String(n).padStart(b.digits ?? 6, '0')}${b.suffix ?? ''}`
      stampRunningText(pdfPage, size, text, {
        position: b.position ?? 'footer-right', margin: b.margin ?? 24,
        fontSize: b.fontSize ?? 9, font: fonts.body, color: b.color ?? '#4A4A4A',
      })
    }
  }

  await addFormFields(out, doc, fonts, options)
  addStickyNotes(out, doc)
  await addAttachments(out, doc)
  setBookmarks(out, doc)

  const md = doc.metadata || {}
  if (md.title) out.setTitle(md.title)
  if (md.author) out.setAuthor(md.author)
  if (md.subject) out.setSubject(md.subject)
  if (md.keywords) out.setKeywords(md.keywords.split(/,\s*/).filter(Boolean))
  out.setCreator(md.creator || 'dossier')
  out.setProducer('dossier')

  if (options.removeHiddenData) {
    // Scrub what a casual "save as" leaves behind: authorship, timestamps and
    // the producer trail. The visible content is untouched.
    out.setTitle(''); out.setAuthor(''); out.setSubject('')
    out.setKeywords([]); out.setCreator(''); out.setProducer('')
    out.setCreationDate(new Date(0))
    out.setModificationDate(new Date(0))
  }

  if (options.password?.user || options.password?.owner) {
    await out.encrypt({
      userPassword: options.password.user || undefined,
      ownerPassword: options.password.owner || options.password.user,
      permissions: options.password.permissions || {},
    })
  }

  return out.save({ useObjectStreams: !options.password })
}

/** Create real AcroForm fields for anything drawn with the form tools. */
async function addFormFields(out, doc, fonts, options) {
  const fields = doc.pages.flatMap((p, i) => p.annotations.filter((a) => isFieldTool(a.kind)).map((a) => ({ a, i })))
  if (!fields.length) return
  const form = out.getForm()
  const pages = out.getPages()

  for (const { a, i } of fields) {
    const pdfPage = pages[i]
    if (!pdfPage) continue
    const box = toPdfRect(a.rect, ...Object.values(pdfPage.getSize()))
    const name = a.name || `field_${i}_${a.id}`
    const place = { x: box.x, y: box.y, width: box.width, height: box.height }
    try {
      switch (a.kind) {
        case 'field-text': {
          const f = form.createTextField(name)
          if (a.multiline) f.enableMultiline()
          if (a.value) f.setText(String(a.value))
          f.addToPage(pdfPage, { ...place, font: fonts.body })
          break
        }
        case 'field-checkbox': {
          const f = form.createCheckBox(name)
          f.addToPage(pdfPage, place)
          if (a.value) f.check()
          break
        }
        case 'field-radio': {
          const group = form.createRadioGroup(name)
          for (const opt of a.options?.length ? a.options : ['Option 1']) {
            group.addOptionToPage(opt, pdfPage, place)
          }
          break
        }
        case 'field-dropdown': {
          const f = form.createDropdown(name)
          f.addOptions(a.options?.length ? a.options : ['Option 1'])
          if (a.value) f.select(String(a.value))
          f.addToPage(pdfPage, { ...place, font: fonts.body })
          break
        }
        case 'field-list': {
          const f = form.createOptionList(name)
          f.addOptions(a.options?.length ? a.options : ['Option 1'])
          f.addToPage(pdfPage, { ...place, font: fonts.body })
          break
        }
        case 'field-signature':
          // pdf-lib has no signature-field builder. A bordered text field
          // named for signing is what most readers show anyway, and it keeps
          // the slot fillable rather than leaving a painted box.
          form.createTextField(name).addToPage(pdfPage, { ...place, font: fonts.body })
          break
        default: break
      }
    } catch {
      // A duplicate field name is the usual cause. Skip rather than lose the
      // whole export over one field.
    }
  }

  if (options.flattenForms) form.flatten()
}

/** Sticky notes as real PDF Text annotations, so they stay collapsible. */
function addStickyNotes(out, doc) {
  const pages = out.getPages()
  doc.pages.forEach((page, i) => {
    const pdfPage = pages[i]
    if (!pdfPage) return
    for (const a of page.annotations) {
      if (a.kind !== 'note') continue
      const { width, height } = pdfPage.getSize()
      const x = a.rect.x * width
      const y = (1 - a.rect.y) * height
      const ref = out.context.register(out.context.obj({
        Type: 'Annot', Subtype: 'Text', Name: 'Comment',
        Rect: [x, y - 20, x + 20, y],
        T: String(a.author || 'dossier'),
        Contents: String(a.value || ''),
        C: [0.61, 0.11, 0.36],
      }))
      const existing = pdfPage.node.Annots()
      if (existing) existing.push(ref)
      else pdfPage.node.set(out.context.obj('Annots'), out.context.obj([ref]))
    }
  })
}

async function addAttachments(out, doc) {
  for (const att of doc.attachments || []) {
    try {
      await out.attach(att.bytes, att.name, { mimeType: att.mime || 'application/octet-stream' })
    } catch { /* one bad attachment should not fail the export */ }
  }
}

/** Write the outline. pdf-lib has no bookmark API, so build the dict by hand. */
function setBookmarks(out, doc) {
  const flat = []
  const walk = (items, depth = 0) => {
    for (const b of items) {
      flat.push({ ...b, depth })
      if (b.children?.length) walk(b.children, depth + 1)
    }
  }
  walk(doc.bookmarks || [])
  if (!flat.length) return

  const pages = out.getPages()
  const refs = flat.map(() => out.context.nextRef())
  const outlinesRef = out.context.nextRef()

  flat.forEach((b, i) => {
    const pageIndex = doc.pages.findIndex((p) => p.id === b.pageId)
    const target = pages[pageIndex >= 0 ? pageIndex : 0]
    const dict = {
      Title: b.title,
      Parent: outlinesRef,
      Dest: [target.ref, 'XYZ', null, target.getSize().height, null],
    }
    if (i > 0) dict.Prev = refs[i - 1]
    if (i < flat.length - 1) dict.Next = refs[i + 1]
    out.context.assign(refs[i], out.context.obj(dict))
  })

  out.context.assign(outlinesRef, out.context.obj({
    Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: flat.length,
  }))
  out.catalog.set(out.context.obj('Outlines'), outlinesRef)
}

/** Export selected pages as images, for slides and email. */
export async function exportImages(doc, sources, { indices, format = 'png', scale = 2, render }) {
  const files = []
  for (const i of indices) {
    const page = doc.pages[i]
    const source = sources.get(page.sourceId)
    if (!source) continue
    const quarter = (page.rotation / 90) % 2 !== 0
    const width = (quarter ? page.height : page.width) * scale
    const { canvas } = await render(source, page.sourceIndex, { width, rotation: page.rotation, dpr: 1 })
    const ctx = canvas.getContext('2d')
    for (const a of page.annotations) {
      if (!DESTRUCTIVE.has(a.kind)) continue
      ctx.fillStyle = a.color || '#000'
      ctx.fillRect(a.rect.x * canvas.width, a.rect.y * canvas.height, a.rect.w * canvas.width, a.rect.h * canvas.height)
    }
    files.push({
      name: `${doc.name.replace(/\.pdf$/i, '')}-${String(i + 1).padStart(3, '0')}.${format === 'jpeg' ? 'jpg' : 'png'}`,
      dataUrl: canvas.toDataURL(format === 'jpeg' ? 'image/jpeg' : 'image/png', 0.92),
    })
  }
  return files
}

export { rotateFractionalRect, rotatePoints }
