/**
 * Loading and rendering source files with pdf.js.
 *
 * A SOURCE is one file the user opened. The document model points into
 * sources by id; sources own the bytes and the pdf.js handle. Keeping them
 * separate is what lets one page appear twice (duplicate), or pages from four
 * files interleave, without copying anything until export.
 */
import { getDocument, GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { uid } from './model.js'

GlobalWorkerOptions.workerSrc = workerUrl

// pdf.js ships optional wasm for JPEG 2000 and JBIG2 images, which show up in
// scanned documents from county recorders and banks. Without this they render
// blank, with no error.
// Resolved lazily, not at module load: evaluating `window` up here makes the
// whole module chain un-importable outside a browser, which costs us the
// ability to test the export engine in node.
const wasmUrl = () => new URL('wasm/', window.location.href).href

/**
 * pdf.js reports a cancelled render as an exception; it is not a failure.
 *
 * Matched on the exception NAME only. Matching the message for "cancelled"
 * also swallows "Cannot use the same canvas during multiple render()
 * operations. Use different canvas or ensure previous operations were
 * cancelled or completed." — a real bug, hidden by its own wording.
 */
export const isCancelled = (err) => err?.name === 'RenderingCancelledException'

/** The render currently drawing into each canvas. Weak, so a canvas that
 *  leaves the DOM is not held alive by this map. */
const inFlight = new WeakMap()

/** Thrown when a file needs a password we do not have yet. */
export class PasswordRequired extends Error {
  constructor(wrong = false) {
    super(wrong ? 'Incorrect password' : 'Password required')
    this.name = 'PasswordRequired'
    this.wrongPassword = wrong
  }
}

/**
 * Open a file. Resolves to a source, or rejects with PasswordRequired so the
 * caller can prompt and retry — pdf.js reports this through a callback on the
 * loading task rather than a rejected promise, which is easy to miss and the
 * reason encrypted files used to fail silently.
 */
export async function loadSource(file, password) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // pdf.js takes ownership of the buffer it is given, so hand it a copy and
  // keep our own for export; otherwise the bytes come back detached later.
  const task = getDocument({ data: bytes.slice(), wasmUrl: wasmUrl(), password })

  let wrongPassword = false
  task.onPassword = (_update, reason) => {
    wrongPassword = reason === PasswordResponses.INCORRECT_PASSWORD
    task.destroy()
  }

  let pdf
  try {
    pdf = await task.promise
  } catch (err) {
    if (err?.name === 'PasswordException' || wrongPassword) throw new PasswordRequired(wrongPassword)
    throw err
  }

  const pages = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const vp = page.getViewport({ scale: 1, rotation: 0 })
    pages.push({ width: vp.width, height: vp.height, rotation: page.rotate })
  }

  return {
    id: uid('src'),
    name: file.name,
    bytes,
    password: password || null,
    encrypted: Boolean(password),
    pdf,
    pageCount: pdf.numPages,
    pages,
  }
}

/**
 * Render one page to a canvas at a given CSS width.
 *
 * getViewport's rotation is ABSOLUTE, not additive, so the page's own /Rotate
 * has to be folded in — rotating a page that already had a /Rotate would
 * otherwise discard it and the page would spring back.
 */
export async function renderPage(source, pageIndex, {
  width, rotation = 0, dpr = window.devicePixelRatio || 1, canvas: target, taskRef,
} = {}) {
  const page = await source.pdf.getPage(pageIndex + 1)
  const base = page.getViewport({ scale: 1, rotation: page.rotate + rotation })
  const scale = width / base.width
  const vp = page.getViewport({ scale: scale * dpr, rotation: page.rotate + rotation })

  // Draw into a canvas the caller already has on the page when one is given.
  // Creating one here and splicing it in with replaceChildren puts DOM under
  // React that React does not know about, and it throws removeChild on the
  // next update — which is exactly how this failed the first time.
  const canvas = target || document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(vp.width))
  canvas.height = Math.max(1, Math.floor(vp.height))
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // One render at a time per canvas, enforced here rather than hoped for.
  //
  // pdf.js refuses to start while another render is drawing into the same
  // canvas, and cancel() does not settle synchronously — so "cancel the old
  // one then start a new one" still races and the page stays blank. React
  // StrictMode reproduces it on every mount; in production a zoom change
  // faster than a render does the same. Waiting for the previous task to
  // actually finish is the only thing that holds.
  const previous = inFlight.get(canvas)
  if (previous) {
    previous.task.cancel()
    await previous.settled.catch(() => {})
  }

  // The render task is handed back through taskRef so a caller can CANCEL it,
  // not merely ignore its result. pdf.js refuses a second render on a canvas
  // the first is still drawing into — "Cannot use the same canvas during
  // multiple render() operations" — so a React effect that only sets a
  // cancelled flag on cleanup leaves the page permanently blank. It bites in
  // StrictMode on every mount, and in production whenever zoom changes
  // faster than a page renders.
  const task = page.render({ canvasContext: ctx, viewport: vp })
  if (taskRef) taskRef.current = task
  const settled = task.promise
  inFlight.set(canvas, { task, settled })
  try {
    await settled
  } finally {
    if (taskRef && taskRef.current === task) taskRef.current = null
    if (inFlight.get(canvas)?.task === task) inFlight.delete(canvas)
  }

  return { canvas, cssWidth: width, cssHeight: base.height * scale }
}

/**
 * Text items for a page, as fractional boxes.
 *
 * Powers selection, find, and — importantly — knowing which words sit under a
 * redaction rectangle so they can be reported and removed rather than merely
 * covered.
 */
export async function pageText(source, pageIndex, rotation = 0) {
  const page = await source.pdf.getPage(pageIndex + 1)
  const vp = page.getViewport({ scale: 1, rotation: page.rotate + rotation })
  const content = await page.getTextContent()

  return content.items
    .filter((it) => it.str)
    .map((it) => {
      // pdf.js gives a text-space matrix; the viewport transform puts it in
      // the same space the user is looking at.
      const [a, b, , d, e, f] = it.transform
      const [x, y] = vp.convertToViewportPoint(e, f)
      const h = Math.hypot(b, d) * (vp.scale || 1)
      const w = it.width * (vp.scale || 1)
      return {
        str: it.str,
        x: x / vp.width,
        y: (y - h) / vp.height,
        w: w / vp.width,
        h: h / vp.height,
        dir: it.dir,
        fontHeight: h,
        skew: Math.abs(a) < 1e-6 && Math.abs(d) < 1e-6, // rotated text
      }
    })
}

/** Outline (bookmarks) as stored in the file, flattened to our shape. */
export async function readOutline(source) {
  const outline = await source.pdf.getOutline()
  if (!outline) return []
  const walk = async (items) => {
    const out = []
    for (const it of items) {
      let pageIndex = null
      try {
        const dest = typeof it.dest === 'string' ? await source.pdf.getDestination(it.dest) : it.dest
        if (dest?.[0]) pageIndex = await source.pdf.getPageIndex(dest[0])
      } catch { /* a broken destination should not lose the whole outline */ }
      out.push({
        id: uid('bm'),
        title: it.title || 'Untitled',
        sourcePageIndex: pageIndex,
        children: it.items?.length ? await walk(it.items) : [],
      })
    }
    return out
  }
  return walk(outline)
}

/** Existing AcroForm fields, so they can be filled rather than recreated. */
export async function readFormFields(source) {
  const out = []
  for (let i = 0; i < source.pdf.numPages; i++) {
    const page = await source.pdf.getPage(i + 1)
    const vp = page.getViewport({ scale: 1, rotation: 0 })
    let annots
    try { annots = await page.getAnnotations() } catch { continue }
    for (const a of annots) {
      if (a.subtype !== 'Widget' || !a.fieldName) continue
      const [x1, y1, x2, y2] = a.rect
      out.push({
        name: a.fieldName,
        type: a.fieldType,              // Tx, Btn, Ch, Sig
        readOnly: Boolean(a.readOnly),
        value: a.fieldValue ?? '',
        options: a.options?.map((o) => o.displayValue ?? o.exportValue) ?? [],
        multiline: Boolean(a.multiLine),
        checkBox: a.checkBox,
        radioButton: a.radioButton,
        pageIndex: i,
        rect: {
          x: Math.min(x1, x2) / vp.width,
          y: 1 - Math.max(y1, y2) / vp.height,
          w: Math.abs(x2 - x1) / vp.width,
          h: Math.abs(y2 - y1) / vp.height,
        },
      })
    }
  }
  return out
}

/** Metadata as the file reports it, for the properties dialog. */
export async function readMetadata(source) {
  const { info } = await source.pdf.getMetadata()
  return {
    title: info?.Title || '',
    author: info?.Author || '',
    subject: info?.Subject || '',
    keywords: info?.Keywords || '',
    creator: info?.Creator || '',
    producer: info?.Producer || '',
  }
}
