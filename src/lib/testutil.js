/**
 * Test helpers.
 *
 * Reading drawn text back out of a PDF needs more than a string search: text
 * lives in a page's content stream, and pdf-lib Flate-compresses those, so a
 * plaintext grep finds nothing whether the stamp landed or not — a check that
 * can only ever pass by accident.
 */
import { inflateSync } from 'node:zlib'
import { PDFDocument, PDFRawStream, PDFArray } from '@cantoo/pdf-lib'

/** The decoded content stream of one page, as text. */
export async function pageContent(bytes, pageIndex = 0) {
  const doc = await PDFDocument.load(bytes)
  const page = doc.getPage(pageIndex)
  const contents = page.node.Contents()
  const streams = contents instanceof PDFArray
    ? contents.asArray().map((ref) => doc.context.lookup(ref))
    : [contents]

  return streams
    .filter((s) => s instanceof PDFRawStream)
    .map((s) => {
      try { return inflateSync(Buffer.from(s.contents)).toString('latin1') }
      catch { return Buffer.from(s.contents).toString('latin1') }
    })
    .join('\n')
}

/** Content streams of every page, joined. */
export async function allContent(bytes) {
  const doc = await PDFDocument.load(bytes)
  const out = []
  for (let i = 0; i < doc.getPageCount(); i++) out.push(await pageContent(bytes, i))
  return out.join('\n')
}

/**
 * The show-text operator for a given string.
 *
 * PDF allows a literal string `(text) Tj` or a hex string `<74657874> Tj`,
 * and pdf-lib writes the hex form. Searching for the readable characters
 * finds nothing whether the text landed or not — the failure mode that makes
 * a test look like it passes when it is really blind.
 */
export const drawnText = (s) =>
  `<${Buffer.from(s, 'latin1').toString('hex').toUpperCase()}> Tj`
