import { useEffect, useRef, useState, memo } from 'react'
import { renderPage, isCancelled } from '../lib/pdfsource.js'
import { allAnnotations } from '../lib/model.js'
import {
  IconPages, IconBookmark, IconComment, IconSearch, IconPaperclip,
  IconTrash, IconClose, IconRotateCW,
} from './icons.jsx'

const TABS = [
  { id: 'thumbnails',  label: 'Page thumbnails', Icon: IconPages },
  { id: 'bookmarks',   label: 'Bookmarks',       Icon: IconBookmark },
  { id: 'comments',    label: 'Comments',        Icon: IconComment },
  { id: 'search',      label: 'Search',          Icon: IconSearch },
  { id: 'attachments', label: 'Attachments',     Icon: IconPaperclip },
]

/**
 * The left navigation pane: Acrobat's rail of icons plus the panel it opens.
 *
 * Clicking the tab you are already on collapses the panel, which is how
 * Acrobat behaves and the only way to give the document the full width.
 */
export default function LeftPane({
  doc, sources, tab, onTab, currentPage, selection, onSelect, onGoToPage,
  onReorder, onRotate, onDelete, onAddBookmark, onRenameBookmark, onRemoveBookmark,
  search, onSearch, onGoToHit, onRemoveAttachment, onSelectMark, onUpdateMark, onRemoveMark,
}) {
  return (
    <div className="rail">
      <div className="rail-tabs" role="tablist" aria-orientation="vertical">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id} role="tab" className="rail-tab" title={label}
            aria-selected={tab === id} aria-label={label}
            onClick={() => onTab(tab === id ? null : id)}
          ><Icon /></button>
        ))}
      </div>

      <div className="leftpane" hidden={!tab}>
        {tab === 'thumbnails' && (
          <Thumbnails
            doc={doc} sources={sources} currentPage={currentPage} selection={selection}
            onSelect={onSelect} onGoToPage={onGoToPage} onReorder={onReorder}
            onRotate={onRotate} onDelete={onDelete}
          />
        )}
        {tab === 'bookmarks' && (
          <Bookmarks doc={doc} onGoToPage={onGoToPage} currentPage={currentPage}
                     onAdd={onAddBookmark} onRename={onRenameBookmark} onRemove={onRemoveBookmark} />
        )}
        {tab === 'comments' && (
          <Comments doc={doc} onGoToPage={onGoToPage} onSelectMark={onSelectMark}
                    onUpdateMark={onUpdateMark} onRemoveMark={onRemoveMark} />
        )}
        {tab === 'search' && <SearchPanel search={search} onSearch={onSearch} onGoToHit={onGoToHit} />}
        {tab === 'attachments' && <Attachments doc={doc} onRemove={onRemoveAttachment} />}
      </div>
    </div>
  )
}

/* ── Thumbnails ─────────────────────────────────────────────────────────── */

function Thumbnails({ doc, sources, currentPage, selection, onSelect, onGoToPage, onReorder, onRotate, onDelete }) {
  const [dragIndex, setDragIndex] = useState(null)
  const [dropIndex, setDropIndex] = useState(null)

  const commit = () => {
    if (dragIndex != null && dropIndex != null) {
      onReorder(dragIndex, dropIndex > dragIndex ? dropIndex - 1 : dropIndex)
    }
    setDragIndex(null); setDropIndex(null)
  }

  return (
    <>
      <div className="pane-head">
        <h2 className="pane-title">Page thumbnails</h2>
        <div className="list-actions">
          <button className="icon-btn" title="Rotate selected pages"
                  onClick={() => onRotate(selection.length ? selection : [currentPage], 90)}>
            <IconRotateCW size={14} />
          </button>
          <button className="icon-btn danger" title="Delete selected pages"
                  onClick={() => onDelete(selection.length ? selection : [currentPage])}>
            <IconTrash size={14} />
          </button>
        </div>
      </div>
      <div className="pane-body">
        <div className="thumb-grid">
          {doc.pages.map((page, i) => (
            <div key={page.id}
                 onDragOver={(e) => { e.preventDefault(); setDropIndex(i) }}>
              {dropIndex === i && dragIndex != null && <div className="thumb-drop" />}
              <button
                className={`thumb${dragIndex === i ? ' dragging' : ''}`}
                aria-current={i === currentPage}
                data-selected={selection.includes(i)}
                draggable
                onDragStart={() => setDragIndex(i)}
                onDragEnd={commit}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey) onSelect(i, true)
                  else { onSelect(i, false); onGoToPage(i) }
                }}
              >
                <Thumb page={page} source={sources.get(page.sourceId)} />
                <span className="thumb-num">{page.label || i + 1}</span>
              </button>
            </div>
          ))}
          <div style={{ height: 8 }} onDragOver={(e) => { e.preventDefault(); setDropIndex(doc.pages.length) }} />
        </div>
      </div>
    </>
  )
}

/** A thumbnail renders once and is cached by page identity and rotation. */
const Thumb = memo(function Thumb({ page, source }) {
  const canvasRef = useRef(null)
  const renderTask = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!source || !canvasRef.current) return
    let cancelled = false
    renderPage(source, page.sourceIndex, {
      width: 150, rotation: page.rotation, dpr: 1,
      canvas: canvasRef.current, taskRef: renderTask,
    })
      .then(() => { if (!cancelled) setReady(true) })
      .catch((err) => { if (!cancelled && !isCancelled(err)) console.error('thumb render failed', err) })
    return () => { cancelled = true; renderTask.current?.cancel(); renderTask.current = null }
  }, [source, page.sourceIndex, page.rotation])

  return (
    <>
      <canvas ref={canvasRef} style={{ width: '100%', height: 'auto', display: ready ? 'block' : 'none' }} />
      {!ready && <div className="thumb-skeleton" />}
    </>
  )
}, (a, b) => a.page.sourceIndex === b.page.sourceIndex
  && a.page.rotation === b.page.rotation
  && a.source === b.source)

/* ── Bookmarks ──────────────────────────────────────────────────────────── */

function Bookmarks({ doc, onGoToPage, onAdd, onRename, onRemove, currentPage }) {
  const [editing, setEditing] = useState(null)
  const flat = []
  const walk = (nodes, depth) => nodes.forEach((n) => {
    flat.push({ ...n, depth })
    walk(n.children || [], depth + 1)
  })
  walk(doc.bookmarks, 0)

  return (
    <>
      <div className="pane-head">
        <h2 className="pane-title">Bookmarks</h2>
        <button className="icon-btn" title="Add bookmark for the current page"
                onClick={() => onAdd(`Page ${currentPage + 1}`, doc.pages[currentPage]?.id)}>+</button>
      </div>
      <div className="pane-body">
        {!flat.length && <p className="pane-empty">No bookmarks.<br />Add one for the page you are on.</p>}
        {flat.map((b) => {
          const pageIndex = doc.pages.findIndex((p) => p.id === b.pageId)
          return (
            <div key={b.id} className="list-row" style={{ paddingLeft: 8 + b.depth * 14 }}>
              {editing === b.id ? (
                <input
                  autoFocus defaultValue={b.title}
                  onBlur={(e) => { onRename(b.id, e.target.value.trim() || b.title); setEditing(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                />
              ) : (
                <span className="list-main" onClick={() => pageIndex >= 0 && onGoToPage(pageIndex)}
                      onDoubleClick={() => setEditing(b.id)}>
                  <span className="list-title">{b.title}</span>
                  {pageIndex >= 0 && <span className="list-sub">Page {pageIndex + 1}</span>}
                </span>
              )}
              <div className="list-actions">
                <button className="icon-btn danger" title="Remove" onClick={() => onRemove(b.id)}>
                  <IconClose size={12} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

/* ── Comments ───────────────────────────────────────────────────────────── */

const COMMENTABLE = new Set(['note', 'highlight', 'underline', 'strikeout', 'text', 'callout', 'ink', 'rect', 'oval', 'line', 'arrow', 'stamp'])

function Comments({ doc, onGoToPage, onSelectMark, onUpdateMark, onRemoveMark }) {
  const items = allAnnotations(doc).filter((a) => COMMENTABLE.has(a.kind))
  const [replyTo, setReplyTo] = useState(null)

  return (
    <>
      <div className="pane-head">
        <h2 className="pane-title">Comments ({items.length})</h2>
      </div>
      <div className="pane-body">
        {!items.length && <p className="pane-empty">No comments yet.<br />Use the markup tools to add some.</p>}
        {items.map((a) => (
          <div key={a.id} className={`list-row${a.resolved ? ' resolved' : ''}`} style={{ display: 'block' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <span className="list-main" onClick={() => { onGoToPage(a.pageIndex); onSelectMark(a.id) }}>
                <span className="list-title">{a.kind} · page {a.pageIndex + 1}</span>
                {a.value && <span className="list-body">{a.value}</span>}
                {(a.replies || []).map((r, i) => (
                  <span key={i} className="list-body" style={{ paddingLeft: 10, borderLeft: '2px solid var(--gray-200)' }}>
                    {r}
                  </span>
                ))}
              </span>
              <div className="list-actions">
                <button className="icon-btn" title={a.resolved ? 'Reopen' : 'Resolve'}
                        onClick={() => onUpdateMark(a.id, { resolved: !a.resolved })}>
                  {a.resolved ? '↺' : '✓'}
                </button>
                <button className="icon-btn danger" title="Delete" onClick={() => onRemoveMark(a.id)}>
                  <IconClose size={12} />
                </button>
              </div>
            </div>
            {replyTo === a.id ? (
              <input
                autoFocus placeholder="Reply…" style={{ marginTop: 6 }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !e.currentTarget.value.trim()) return
                  onUpdateMark(a.id, { replies: [...(a.replies || []), e.currentTarget.value.trim()] })
                  setReplyTo(null)
                }}
                onBlur={() => setReplyTo(null)}
              />
            ) : (
              <button className="btn" style={{ marginTop: 6, padding: '3px 8px', fontSize: 11 }}
                      onClick={() => setReplyTo(a.id)}>Reply</button>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

/* ── Search ─────────────────────────────────────────────────────────────── */

function SearchPanel({ search, onSearch, onGoToHit }) {
  const [q, setQ] = useState(search?.query || '')
  return (
    <>
      <div className="pane-head"><h2 className="pane-title">Search</h2></div>
      <div className="pane-body">
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); onSearch(q) }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find in document" />
          <button className="btn" type="submit">Find</button>
        </form>
        {search?.running && <p className="pane-empty">Searching…</p>}
        {search && !search.running && (
          <p className="list-sub" style={{ padding: '0 2px 8px' }}>
            {search.results.length
              ? `${search.results.length} result${search.results.length === 1 ? '' : 's'}`
              : `No results for “${search.query}”`}
          </p>
        )}
        {search?.results.map((r, i) => (
          <button key={i} className="list-row hit" onClick={() => onGoToHit(r)}>
            <span className="list-main">
              <span className="list-sub">Page {r.pageIndex + 1}</span>
              <span className="list-body">
                {r.before}<mark>{r.match}</mark>{r.after}
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  )
}

/* ── Attachments ────────────────────────────────────────────────────────── */

function Attachments({ doc, onRemove }) {
  return (
    <>
      <div className="pane-head"><h2 className="pane-title">Attachments</h2></div>
      <div className="pane-body">
        {!doc.attachments.length && <p className="pane-empty">No attachments.</p>}
        {doc.attachments.map((f) => (
          <div key={f.id} className="list-row">
            <span className="list-main">
              <span className="list-title">{f.name}</span>
              <span className="list-sub">{(f.bytes.length / 1024).toFixed(0)} KB</span>
            </span>
            <button className="icon-btn danger" onClick={() => onRemove(f.id)}><IconClose size={12} /></button>
          </div>
        ))}
      </div>
    </>
  )
}
