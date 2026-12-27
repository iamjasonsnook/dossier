import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { loadSource, PasswordRequired, pageText, renderPage, readFormFields, readOutline, readMetadata } from './lib/pdfsource.js'
import { createDocument, uid, isPointTool, isLineTool, allAnnotations } from './lib/model.js'
import * as ops from './lib/operations.js'
import { buildPdf, exportImages, pagesLosingText } from './lib/export.js'
import { comparePages } from './lib/compare.js'
import { useMedia, COMPACT, PHONE } from './lib/useMedia.js'
import TopBar from './components/TopBar.jsx'
import LeftPane from './components/LeftPane.jsx'
import DocumentView from './components/DocumentView.jsx'
import RightPane from './components/RightPane.jsx'
import * as D from './components/Dialogs.jsx'
import './styles/tokens.css'
import './styles/shell.css'

const DEFAULT_ZOOM = 1.0

export default function App() {
  const [doc, setDoc] = useState(() => createDocument())
  const [sources, setSources] = useState(() => new Map())
  const [history, setHistory] = useState({ past: [], future: [] })

  const [tool, setTool] = useState('select')
  const [toolOptions, setToolOptions] = useState({ color: '#FDE767' })
  const [zoom, setZoom] = useState(DEFAULT_ZOOM)
  const [spread, setSpread] = useState(false)
  const compact = useMedia(COMPACT)
  const phone = useMedia(PHONE)
  // On a narrow screen both panes start closed: they overlay the document,
  // and opening onto a drawer rather than the page would be the wrong first
  // thing to see.
  const [leftTab, setLeftTab] = useState(() => (window.matchMedia(COMPACT).matches ? null : 'thumbnails'))
  const [rightOpen, setRightOpen] = useState(() => !window.matchMedia(COMPACT).matches)
  const [currentPage, setCurrentPage] = useState(0)
  const [scrollTo, setScrollTo] = useState(null)
  const [selection, setSelection] = useState([])
  const [selectedMark, setSelectedMark] = useState(null)

  const [dialog, setDialog] = useState(null)
  const [pending, setPending] = useState(null)       // file waiting on a password
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [dragOver, setDragOver] = useState(false)

  const [search, setSearch] = useState(null)
  const [findHits, setFindHits] = useState(null)
  const [activeHit, setActiveHit] = useState(null)

  const [signature, setSignature] = useState(null)
  const [formFields, setFormFields] = useState([])
  const [exportOptions, setExportOptions] = useState({
    headersFooters: [], bates: null, watermark: null, password: null,
    removeHiddenData: false, flattenForms: false,
  })
  const [compare, setCompare] = useState(null)

  const fileInput = useRef(null)
  const attachInput = useRef(null)
  const insertInput = useRef(null)
  const pageCount = doc.pages.length

  /** Every document change goes through here so undo is automatic. */
  const change = useCallback((fn) => {
    setDoc((prev) => {
      const next = typeof fn === 'function' ? fn(prev) : fn
      if (next === prev) return prev
      setHistory((h) => ops.pushHistory(h, prev))
      return next
    })
  }, [])

  /* ── Opening files ─────────────────────────────────────────────────── */

  const openFiles = useCallback(async (files, { insertAt = null, password } = {}) => {
    setBusy(true)
    for (const file of files) {
      try {
        const source = await loadSource(file, password)
        setSources((m) => new Map(m).set(source.id, source))
        setDoc((prev) => {
          const first = prev.pages.length === 0
          const next = insertAt == null
            ? ops.appendSource(prev, source)
            : ops.insertSourceAt(prev, source, insertAt)
          return first ? { ...next, name: file.name } : next
        })
        setStatus(`Opened ${file.name}`)
        // Carry across what the file already knows about itself.
        readOutline(source).then((bm) => {
          if (!bm.length) return
          setDoc((prev) => ({
            ...prev,
            bookmarks: [...prev.bookmarks, ...bm.map((b) => ({
              ...b,
              pageId: prev.pages.find((p) => p.sourceId === source.id && p.sourceIndex === b.sourcePageIndex)?.id,
            }))],
          }))
        }).catch(() => {})
        readFormFields(source).then((f) => f.length && setFormFields((prev) => [...prev, ...f])).catch(() => {})
        readMetadata(source).then((md) => setDoc((prev) => ({
          ...prev, metadata: { ...prev.metadata, ...Object.fromEntries(Object.entries(md).filter(([, v]) => v)) },
        }))).catch(() => {})
      } catch (err) {
        if (err instanceof PasswordRequired) {
          setPending({ file, wrong: err.wrongPassword, insertAt })
          break
        }
        setStatus(`Could not open ${file.name}: ${err.message}`)
      }
    }
    setBusy(false)
  }, [])

  /* ── Marks ─────────────────────────────────────────────────────────── */

  const addMark = useCallback((pageIndex, { tool: t, rect, from, to, strokes, options }) => {
    const base = { color: options?.color }
    let mark
    if (t === 'draw') mark = { kind: 'ink', strokes, ...base }
    else if (isLineTool(t)) mark = { kind: t, from, to, ...base }
    else if (t === 'signature' || t === 'initials') {
      if (!signature) { setDialog('signature'); return }
      mark = { kind: t, rect: { x: rect.x, y: rect.y, w: t === 'initials' ? 0.08 : 0.2 }, image: signature }
    } else if (isPointTool(t)) {
      mark = {
        kind: t,
        rect: { x: rect.x, y: rect.y, w: t === 'text' ? 0.35 : undefined },
        value: t === 'stamp' ? 'APPROVED' : t === 'text' ? '' : undefined,
        fontSize: t === 'stamp' ? 18 : t === 'text' ? 12 : 14,
        ...base,
      }
    } else if (t?.startsWith('field-')) {
      mark = { kind: t, rect, name: `${t.replace('field-', '')}_${pageIndex + 1}_${Math.random().toString(36).slice(2, 5)}` }
    } else {
      // Boxes drawn too small to see are almost always an accidental click.
      if (rect.w < 0.004 && rect.h < 0.004) return
      mark = { kind: t, rect, ...base }
    }
    const id = uid('an')
    change((d) => ops.addAnnotation(d, pageIndex, { id, ...mark }))
    setSelectedMark(id)
    // One-shot tools: place one and go back to selecting, so the next click
    // does not stamp a second copy.
    if (['text', 'signature', 'initials', 'note', 'stamp'].includes(t)) setTool('select')
  }, [change, signature])

  const updateMark = useCallback((id, patch) => change((d) => ops.updateAnnotation(d, id, patch)), [change])
  const removeMark = useCallback((id) => {
    change((d) => ops.removeAnnotation(d, id))
    setSelectedMark(null)
  }, [change])

  /* ── Search ────────────────────────────────────────────────────────── */

  const runSearch = useCallback(async (query) => {
    if (!query.trim()) { setSearch(null); setFindHits(null); return }
    setSearch({ query, running: true, results: [] })
    const results = []
    const hits = new Map()
    const needle = query.toLowerCase()
    for (const [i, page] of doc.pages.entries()) {
      const source = sources.get(page.sourceId)
      if (!source) continue
      let items
      try { items = await pageText(source, page.sourceIndex, page.rotation) } catch { continue }
      const pageHits = new Map()
      items.forEach((it, idx) => {
        const at = it.str.toLowerCase().indexOf(needle)
        if (at < 0) return
        pageHits.set(idx, true)
        results.push({
          pageIndex: i, itemIndex: idx,
          before: it.str.slice(Math.max(0, at - 28), at),
          match: it.str.slice(at, at + query.length),
          after: it.str.slice(at + query.length, at + query.length + 28),
        })
      })
      if (pageHits.size) hits.set(i, pageHits)
    }
    setFindHits(hits)
    setSearch({ query, running: false, results })
  }, [doc.pages, sources])

  /* ── Export ────────────────────────────────────────────────────────── */

  const download = (bytes, name, mime = 'application/pdf') => {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
    const a = document.createElement('a')
    a.href = url; a.download = name
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  const doExport = useCallback(async (overrideDoc) => {
    const target = overrideDoc || doc
    if (!target.pages.length) return
    setBusy(true); setStatus('Building PDF…')
    try {
      const bytes = await buildPdf(target, sources, { ...exportOptions, render: renderPage })
      download(bytes, target.name || 'dossier.pdf')
      setStatus(`Exported ${target.name} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`)
    } catch (err) {
      setStatus(`Export failed: ${err.message}`)
    }
    setBusy(false)
  }, [doc, sources, exportOptions])

  /* ── Keyboard ──────────────────────────────────────────────────────── */

  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        const step = e.shiftKey ? ops.redo(history, doc) : ops.undo(history, doc)
        if (step) { setDoc(step.doc); setHistory(step.history) }
        return
      }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); doExport(); return }
      if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); fileInput.current?.click(); return }
      if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); setLeftTab('search'); return }
      if (typing) return
      if (e.key === 'Escape') { setTool('select'); setSelectedMark(null); return }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedMark) { e.preventDefault(); removeMark(selectedMark) }
        return
      }
      const keys = { v: 'select', h: 'hand', g: 'highlight', n: 'note', t: 'text', r: 'redact', d: 'draw' }
      if (keys[e.key.toLowerCase()]) { setTool(keys[e.key.toLowerCase()]); return }
      if (e.key === 'PageDown' || e.key === 'ArrowRight') setScrollTo(Math.min(pageCount - 1, currentPage + 1))
      if (e.key === 'PageUp' || e.key === 'ArrowLeft') setScrollTo(Math.max(0, currentPage - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [history, doc, doExport, selectedMark, removeMark, currentPage, pageCount])

  /* ── Fit ───────────────────────────────────────────────────────────── */

  const fit = useCallback((mode) => {
    const view = document.querySelector('.docview')
    const page = doc.pages[currentPage]
    if (!view || !page) return
    const pad = compact ? 16 : 56
    const w = page.rotation % 180 ? page.height : page.width
    const h = page.rotation % 180 ? page.width : page.height
    setZoom(mode === 'width'
      ? (view.clientWidth - pad) / w
      : Math.min((view.clientWidth - pad) / w, (view.clientHeight - pad) / h))
  }, [doc.pages, currentPage, compact])

  /**
   * Fit the first page to the screen when a document opens on a narrow
   * one. A letter page at 100% is 612px wide; on a 390px phone that is the
   * middle two-thirds of every line, with the margins cut off — which looks
   * like a broken viewer rather than a zoom setting.
   */
  const fitted = useRef(false)
  useEffect(() => {
    if (!compact || !pageCount || fitted.current) return
    fitted.current = true
    // After the first paint, so .docview has its real width.
    const id = requestAnimationFrame(() => fit('width'))
    return () => cancelAnimationFrame(id)
  }, [compact, pageCount, fit])
  useEffect(() => { if (!pageCount) fitted.current = false }, [pageCount])

  /* ── Menus ─────────────────────────────────────────────────────────── */

  // Memoised: a fresh array each render would change the menu memo's
  // dependencies every time and rebuild every menu on every keystroke.
  const targetPages = useMemo(
    () => (selection.length ? selection : [currentPage]),
    [selection, currentPage],
  )

  const menus = useMemo(() => ({
    File: [
      { label: 'Open…', key: '⌘O', onClick: () => fileInput.current?.click() },
      { label: 'Insert pages from file…', onClick: () => insertInput.current?.click(), disabled: !pageCount },
      '-',
      { label: 'Export PDF', key: '⌘S', onClick: () => doExport(), disabled: !pageCount },
      { label: 'Export pages as images…', onClick: () => setDialog('images'), disabled: !pageCount },
      { label: 'Split…', onClick: () => setDialog('split'), disabled: pageCount < 2 },
      '-',
      { label: 'Properties…', onClick: () => setDialog('properties'), disabled: !pageCount },
      { label: 'Close document', onClick: () => { setDoc(createDocument()); setSources(new Map()); setFormFields([]) }, disabled: !pageCount },
    ],
    Edit: [
      { label: 'Undo', key: '⌘Z', onClick: () => { const s = ops.undo(history, doc); if (s) { setDoc(s.doc); setHistory(s.history) } }, disabled: !history.past.length },
      { label: 'Redo', key: '⌘⇧Z', onClick: () => { const s = ops.redo(history, doc); if (s) { setDoc(s.doc); setHistory(s.history) } }, disabled: !history.future.length },
      '-',
      { label: 'Select all pages', onClick: () => setSelection([...Array(pageCount).keys()]) },
      { label: 'Deselect', onClick: () => setSelection([]) },
      '-',
      { label: 'Delete selected pages', onClick: () => change((d) => ops.deletePages(d, targetPages)), disabled: pageCount < 2 },
      { label: 'Duplicate selected pages', onClick: () => change((d) => ops.duplicatePages(d, targetPages)), disabled: !pageCount },
      { label: 'Clear marks on this page', onClick: () => change((d) => ops.clearAnnotations(d, currentPage)), disabled: !pageCount },
    ],
    View: [
      { label: 'Zoom in', onClick: () => setZoom((z) => z * 1.25) },
      { label: 'Zoom out', onClick: () => setZoom((z) => z / 1.25) },
      { label: 'Actual size', onClick: () => setZoom(1) },
      { label: 'Fit width', onClick: () => fit('width') },
      { label: 'Fit page', onClick: () => fit('page') },
      '-',
      { label: spread ? 'Single page' : 'Two-page view', onClick: () => setSpread((s) => !s) },
      { label: rightOpen ? 'Hide tools pane' : 'Show tools pane', onClick: () => setRightOpen((v) => !v) },
    ],
    Tools: [
      { label: 'Header and footer…', onClick: () => setDialog('headers'), disabled: !pageCount },
      { label: 'Bates numbering…', onClick: () => setDialog('bates'), disabled: !pageCount },
      { label: 'Watermark…', onClick: () => setDialog('watermark'), disabled: !pageCount },
      '-',
      { label: 'Crop pages…', onClick: () => setDialog('crop'), disabled: !pageCount },
      { label: 'Extract pages…', onClick: () => setDialog('extract'), disabled: !pageCount },
      { label: 'Page labels…', onClick: () => setDialog('labels'), disabled: !pageCount },
      '-',
      { label: 'Password protection…', onClick: () => setDialog('protect'), disabled: !pageCount },
      { label: 'Remove hidden data…', onClick: () => setDialog('sanitise'), disabled: !pageCount },
      { label: 'Attach a file…', onClick: () => attachInput.current?.click(), disabled: !pageCount },
      '-',
      { label: 'Compare with another version…', onClick: () => setDialog('compare'), disabled: !pageCount },
    ],
  }), [history, doc, pageCount, spread, rightOpen, currentPage, targetPages, change, doExport, fit])

  /* ── Export warnings ───────────────────────────────────────────────── */

  const flattened = useMemo(() => pagesLosingText(doc, sources), [doc, sources])

  /* ── Render ────────────────────────────────────────────────────────── */

  const stats = {
    pages: pageCount,
    sources: sources.size,
    marks: allAnnotations(doc).filter((a) => !a.kind.startsWith('field-')).length,
    fields: allAnnotations(doc).filter((a) => a.kind.startsWith('field-')).length,
  }

  return (
    <div className="shell"
         onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
         onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false) }}
         onDrop={() => setDragOver(false)}>
      <TopBar
        doc={doc} menus={menus} tool={tool} onTool={setTool}
        zoom={zoom} onZoom={(z) => setZoom(Math.min(8, Math.max(0.1, z)))}
        onFit={fit} spread={spread} onSpread={setSpread}
        currentPage={currentPage} pageCount={pageCount} onGoToPage={setScrollTo}
        onRotate={(d) => change((doc) => ops.rotatePages(doc, targetPages, d))}
        onUndo={() => { const s = ops.undo(history, doc); if (s) { setDoc(s.doc); setHistory(s.history) } }}
        onRedo={() => { const s = ops.redo(history, doc); if (s) { setDoc(s.doc); setHistory(s.history) } }}
        canUndo={history.past.length > 0} canRedo={history.future.length > 0}
        onOpen={() => fileInput.current?.click()} onExport={() => doExport()}
        rightPaneOpen={rightOpen} onToggleRightPane={() => setRightOpen((v) => !v)}
        busy={busy} compact={compact} phone={phone}
      />

      {compact && (leftTab || rightOpen) && (
        <div className="pane-scrim" onPointerDown={() => { setLeftTab(null); setRightOpen(false) }} />
      )}

      <LeftPane
        doc={doc} sources={sources} tab={leftTab} onTab={setLeftTab}
        currentPage={currentPage} selection={selection}
        onSelect={(i, additive) => setSelection((s) => (additive
          ? (s.includes(i) ? s.filter((n) => n !== i) : [...s, i].sort((a, b) => a - b))
          : [i]))}
        onGoToPage={(i) => { setScrollTo(i); if (compact) setLeftTab(null) }}
        onReorder={(from, to) => change((d) => ops.movePage(d, from, to))}
        onRotate={(idx, deg) => change((d) => ops.rotatePages(d, idx, deg))}
        onDelete={(idx) => { change((d) => ops.deletePages(d, idx)); setSelection([]) }}
        onAddBookmark={(title, pageId) => change((d) => ops.addBookmark(d, title, pageId))}
        onRenameBookmark={(id, title) => change((d) => ops.renameBookmark(d, id, title))}
        onRemoveBookmark={(id) => change((d) => ops.removeBookmark(d, id))}
        search={search} onSearch={runSearch}
        onGoToHit={(hit) => { setScrollTo(hit.pageIndex); setActiveHit(hit); if (compact) setLeftTab(null) }}
        onRemoveAttachment={(id) => change((d) => ({ ...d, attachments: d.attachments.filter((a) => a.id !== id) }))}
        onSelectMark={setSelectedMark} onUpdateMark={updateMark} onRemoveMark={removeMark}
      />

      {pageCount === 0 ? (
        <div className="docview">
          <div className="welcome">
            <div className="welcome-card">
              <h1>dossier</h1>
              <p>
                Assemble, mark up, redact, fill and sign PDFs. Everything happens in this
                browser — no file is uploaded anywhere.
              </p>
              <button className="btn btn-primary" onClick={() => fileInput.current?.click()}>
                Open a PDF
              </button>
              <p className="hint" style={{ marginTop: 14 }}>…or drop files anywhere on this window.</p>
            </div>
          </div>
        </div>
      ) : (
        <DocumentView
          doc={doc} sources={sources} zoom={zoom} spread={spread}
          currentPage={currentPage} onCurrentPage={setCurrentPage}
          tool={tool} toolOptions={toolOptions}
          findHits={findHits} activeHit={activeHit}
          selectedMarkId={selectedMark} onSelectMark={setSelectedMark}
          onAddMark={addMark} onUpdateMark={updateMark} onRemoveMark={removeMark}
          scrollToPage={scrollTo} onScrolledToPage={() => setScrollTo(null)}
          onDropFiles={(files) => openFiles(files)} dragOver={dragOver}
        />
      )}

      {rightOpen && (
        <RightPane
          tool={tool}
          onTool={(t) => { setTool(t); if (compact && t !== 'select') setRightOpen(false) }}
          toolOptions={toolOptions} onToolOptions={(o) => setToolOptions((t) => ({ ...t, ...o }))}
          onDialog={setDialog}
          onAction={(a) => {
            if (a === 'insert') insertInput.current?.click()
            if (a === 'attach') attachInput.current?.click()
            if (a === 'duplicate') change((d) => ops.duplicatePages(d, targetPages))
          }}
          hasSignature={Boolean(signature)}
          formFields={formFields}
          onFillField={(name, value) => setFormFields((f) => f.map((x) => (x.name === name ? { ...x, value } : x)))}
          flattenForms={exportOptions.flattenForms}
          onFlattenForms={(v) => setExportOptions((o) => ({ ...o, flattenForms: v }))}
        />
      )}

      <div className="statusbar">
        <span>{pageCount ? `Page ${currentPage + 1} of ${pageCount}` : 'No document'}</span>
        <span>{Math.round(zoom * 100)}%</span>
        {selection.length > 1 && <span className="hide-compact">{selection.length} pages selected</span>}
        {flattened.length > 0 && (
          <span className="status-warn">
            {flattened.length} page{flattened.length === 1 ? '' : 's'} will export as an image
            {' '}— text there stops being selectable
          </span>
        )}
        <span className="spacer" />
        <span className="hide-compact">{status}</span>
      </div>

      {/* Hidden pickers */}
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden
             onChange={(e) => { openFiles([...e.target.files]); e.target.value = '' }} />
      <input ref={insertInput} type="file" accept="application/pdf,.pdf" multiple hidden
             onChange={(e) => { openFiles([...e.target.files], { insertAt: currentPage + 1 }); e.target.value = '' }} />
      <input ref={attachInput} type="file" hidden
             onChange={async (e) => {
               const f = e.target.files?.[0]; e.target.value = ''
               if (!f) return
               const bytes = new Uint8Array(await f.arrayBuffer())
               change((d) => ({ ...d, attachments: [...d.attachments, { id: uid('att'), name: f.name, bytes, mime: f.type }] }))
               setLeftTab('attachments')
             }} />

      {/* Dialogs */}
      {pending && (
        <D.PasswordPrompt
          fileName={pending.file.name} wrong={pending.wrong}
          onClose={() => setPending(null)}
          onSubmit={(pw) => { const p = pending; setPending(null); openFiles([p.file], { insertAt: p.insertAt, password: pw }) }}
        />
      )}
      {dialog === 'signature' && (
        <D.SignatureDialog onClose={() => setDialog(null)}
          onApply={(img) => { setSignature(img); setDialog(null); setTool('signature') }} />
      )}
      {dialog === 'headers' && (
        <D.HeaderFooterDialog pageCount={pageCount} initial={exportOptions.headersFooters}
          onClose={() => setDialog(null)}
          onApply={(rows) => { setExportOptions((o) => ({ ...o, headersFooters: rows })); setDialog(null); setStatus(`${rows.length} header/footer rule${rows.length === 1 ? '' : 's'} set`) }} />
      )}
      {dialog === 'bates' && (
        <D.BatesDialog pageCount={pageCount} initial={exportOptions.bates}
          onClose={() => setDialog(null)}
          onApply={(b) => { setExportOptions((o) => ({ ...o, bates: b })); setDialog(null); setStatus(b ? 'Bates numbering set' : 'Bates numbering removed') }} />
      )}
      {dialog === 'watermark' && (
        <D.WatermarkDialog initial={exportOptions.watermark} onClose={() => setDialog(null)}
          onApply={(w) => { setExportOptions((o) => ({ ...o, watermark: w })); setDialog(null); setStatus(w ? 'Watermark set' : 'Watermark removed') }} />
      )}
      {dialog === 'protect' && (
        <D.ProtectDialog initial={exportOptions.password} onClose={() => setDialog(null)}
          onApply={(p) => { setExportOptions((o) => ({ ...o, password: p })); setDialog(null); setStatus(p?.user ? 'Export will be password protected' : 'Password removed') }} />
      )}
      {dialog === 'sanitise' && (
        <D.SanitiseDialog enabled={exportOptions.removeHiddenData} onClose={() => setDialog(null)}
          onApply={(v) => { setExportOptions((o) => ({ ...o, removeHiddenData: v })); setDialog(null) }} />
      )}
      {dialog === 'extract' && (
        <D.ExtractDialog pageCount={pageCount} onClose={() => setDialog(null)}
          onApply={(idx, alsoRemove) => {
            setDialog(null)
            if (!idx.length) return
            doExport(ops.extractPages(doc, idx))
            if (alsoRemove) change((d) => ops.deletePages(d, idx))
          }} />
      )}
      {dialog === 'split' && (
        <D.SplitDialog pageCount={pageCount} onClose={() => setDialog(null)}
          onApply={async (spec) => {
            setDialog(null)
            const parts = spec.every ? ops.splitEvery(doc, spec.every) : ops.splitDocument(doc, spec.after)
            setBusy(true); setStatus(`Splitting into ${parts.length}…`)
            for (const part of parts) {
              const bytes = await buildPdf(part, sources, { ...exportOptions, render: renderPage })
              download(bytes, part.name)
            }
            setBusy(false); setStatus(`Split into ${parts.length} files`)
          }} />
      )}
      {dialog === 'crop' && (
        <D.CropDialog pageCount={pageCount} current={doc.pages[currentPage]?.crop}
          onClose={() => setDialog(null)}
          onApply={(idx, crop) => { change((d) => ops.cropPages(d, idx, crop)); setDialog(null) }} />
      )}
      {dialog === 'labels' && (
        <D.LabelsDialog doc={doc} onClose={() => setDialog(null)}
          onApply={(labels) => {
            change((d) => labels.reduce((acc, l, i) => ops.setPageLabel(acc, i, l), d))
            setDialog(null)
          }} />
      )}
      {dialog === 'properties' && (
        <D.PropertiesDialog doc={doc} stats={stats} onClose={() => setDialog(null)}
          onApply={(m) => { change((d) => ({ ...d, metadata: m })); setDialog(null) }} />
      )}
      {dialog === 'images' && (
        <D.ImagesDialog pageCount={pageCount} onClose={() => setDialog(null)}
          onApply={async (idx, format, scale) => {
            setDialog(null); setBusy(true); setStatus('Rendering images…')
            const files = await exportImages(doc, sources, { indices: idx, format, scale, render: renderPage })
            for (const f of files) {
              const a = document.createElement('a')
              a.href = f.dataUrl; a.download = f.name
              document.body.appendChild(a); a.click(); a.remove()
            }
            setBusy(false); setStatus(`Exported ${files.length} image${files.length === 1 ? '' : 's'}`)
          }} />
      )}
      {dialog === 'compare' && (
        <D.CompareDialog result={compare?.result} busy={compare?.busy}
          onClose={() => { setDialog(null); setCompare(null) }}
          onPick={async (file) => {
            setCompare({ busy: true })
            try {
              const other = await loadSource(file)
              const readAll = async (src, count) => {
                const out = []
                for (let i = 0; i < count; i++) {
                  const items = await pageText(src, i, 0)
                  out.push(items.map((t) => t.str).join(' '))
                }
                return out
              }
              const mine = []
              for (const p of doc.pages) {
                const s = sources.get(p.sourceId)
                mine.push(s ? (await pageText(s, p.sourceIndex, p.rotation)).map((t) => t.str).join(' ') : '')
              }
              const theirs = await readAll(other, other.pageCount)
              setCompare({ busy: false, result: comparePages(mine, theirs) })
            } catch (err) {
              setCompare({ busy: false, result: { summary: `Could not read that file: ${err.message}`, pages: [] } })
            }
          }} />
      )}
    </div>
  )
}
