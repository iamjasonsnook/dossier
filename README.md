# dossier

A PDF workbench for [SupportWorks Housing](https://supportworkshousing.org).
Assemble, mark up, redact, fill and sign PDFs — leases, HUD and grant
paperwork, inspection reports, board packets, closing binders.

**Everything happens in the browser.** No file is uploaded, no server sees a
document, nothing leaves the machine it was opened on. That is not a
performance choice; it is why this exists rather than a hosted tool.

Live at **https://iamjasonsnook.github.io/dossier/**

## What it does

Laid out to be familiar to anyone who has used Acrobat Pro: quick toolbar,
left rail for thumbnails, bookmarks, comments, search and attachments, the
document in the middle, tools on the right.

| | |
|---|---|
| **View** | Continuous scroll, zoom, fit width/page, two-page view, text selection and copy, find in document |
| **Organise** | Reorder, rotate, delete, duplicate, insert from file, extract, split, crop, combine, page labels |
| **Comment** | Highlight, underline, strikethrough, sticky notes, freehand, lines, arrows, boxes, ovals, callouts, stamps — with a comment list that replies and resolves |
| **Fill & Sign** | Typed text, checkmarks, crosses, dots, signatures by typing, drawing or uploading |
| **Forms** | Fill existing AcroForm fields; create text, checkbox, radio, dropdown, list and signature fields; flatten |
| **Protect** | True redaction, remove hidden data, password to open, permissions password |
| **Document** | Headers and footers, Bates numbering, watermarks, bookmarks, attachments, properties |
| **Export** | PDF, pages as PNG or JPEG, side-by-side version compare |

## Two things worth knowing

**Redaction removes the text, it does not cover it.** A black rectangle drawn
over text in a PDF hides nothing — the words are still in the content stream
and come back out with select-all or any extraction tool. dossier flattens a
redacted page to an image and burns the rectangle into the pixels, so the
text is genuinely gone. The cost is that the page stops being searchable, and
the status bar says so before you export. `src/lib/redaction.test.js` asserts
the removal, because this is the kind of failure that is invisible until it
matters.

**A permissions password is a request, not a lock.** Readers are asked to
honour "no printing" and most do, but it is not what stops someone
determined. Only the open password actually encrypts the file.

## Running it

```bash
npm install
npm run dev      # http://localhost:5173/dossier/
npm test         # 53 tests
npm run lint
npm run build
```

Pushing to `main` deploys to GitHub Pages, after lint and tests pass.

## How it is put together

```
src/lib/          the engine — no React, testable without a browser
  model.js        the document: plain data, no class instances
  geometry.js     fractional page coordinates and rotation
  pdfsource.js    loading and rendering with pdf.js
  export.js       turning the model back into a PDF
  compare.js      word-level diff between two versions
  operations.js   every document change, as a pure function
src/components/   the Acrobat-style shell
```

A **document** is an ordered list of **pages**, and a page is a *reference*
into a loaded source file plus what the user has done to it — never a copy of
page content. That is what makes reorder, duplicate, extract and insert cost
nothing: the bytes are only touched at export.

Marks are stored as **fractions of the page box**, never pixels, so the same
highlight lands correctly on a 150px thumbnail, at 400% zoom, and at true
point size in the exported file.

The export engine takes its **renderer by injection** rather than importing
pdf.js. Importing it would drag the whole browser canvas stack into a module
that is otherwise pure document-to-bytes, and make it untestable outside a
browser.

Encryption uses `@cantoo/pdf-lib`, an API-compatible fork, because stock
pdf-lib cannot write an `/Encrypt` dictionary.

## Not in this version

Deliberately left out rather than shipped badly: editing existing PDF text
(matching an embedded font and reflowing a paragraph gives poor results on
real-world files — use white-out and retype), OCR, file-size optimisation,
export to Word or Excel, cryptographic digital signatures, PDF/A and
preflight, and send-for-signature workflows.
