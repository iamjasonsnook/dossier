import { useState, useRef, useEffect } from 'react'
import {
  IconCursor, IconHand, IconZoomIn, IconZoomOut, IconFitWidth, IconFitPage,
  IconSpread, IconRotateCW, IconRotateCCW, IconUndo, IconRedo,
  IconOpen, IconTools,
} from './icons.jsx'

/** A menu that closes on outside click or Escape, like every other menu. */
function Menu({ label, items }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div className="menu" ref={ref}>
      <button className="menu-btn" aria-expanded={open} aria-haspopup="menu"
              onClick={() => setOpen((v) => !v)}>{label}</button>
      {open && (
        <div className="menu-list" role="menu">
          {items.map((it, i) => it === '-'
            ? <div key={i} className="menu-sep" />
            : (
              <button key={i} role="menuitem" className="menu-item" disabled={it.disabled}
                      onClick={() => { setOpen(false); it.onClick?.() }}>
                <span>{it.label}</span>
                {it.key && <kbd>{it.key}</kbd>}
              </button>
            ))}
        </div>
      )}
    </div>
  )
}

export default function TopBar({
  doc, menus, tool, onTool, zoom, onZoom, onFit, spread, onSpread,
  currentPage, pageCount, onGoToPage, onRotate, onUndo, onRedo, canUndo, canRedo,
  onOpen, onExport, rightPaneOpen, onToggleRightPane, busy, compact, phone,
}) {
  // On a phone the four menus do not fit beside the name and the export
  // button. Collapsed into one, with each group kept as a labelled section
  // so nothing moves anywhere unexpected.
  const menuEntries = Object.entries(menus)
  const collapsed = phone
    ? [['Menu', menuEntries.flatMap(([group, items], i) => [
        ...(i ? ['-'] : []), { label: group, disabled: true }, ...items,
      ])]]
    : menuEntries

  return (
    <>
      <header className="topbar">
        <img className="topbar-logo" src={`${import.meta.env.BASE_URL}logo-white.svg`} alt="SupportWorks Housing" />
        <div style={{ minWidth: 0 }}>
          <div className="topbar-name">{doc?.name || 'dossier'}</div>
          <div className="topbar-sub">
            {pageCount ? `${pageCount} page${pageCount === 1 ? '' : 's'}` : 'No document open'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 2, marginLeft: phone ? 2 : 10 }}>
          {collapsed.map(([label, items]) => <Menu key={label} label={label} items={items} />)}
        </div>
        <div className="topbar-spacer" />
        <button className="tbtn" style={{ color: '#fff' }} onClick={onOpen} title="Open a PDF">
          <IconOpen size={15} />{!phone && ' Open'}
        </button>
        <button className="btn btn-primary" onClick={onExport} disabled={!pageCount || busy}>
          {busy ? '…' : phone ? 'Export' : 'Export PDF'}
        </button>
      </header>

      <div className="toolbar" role="toolbar" aria-label="Quick tools">
        <button className="tbtn tbtn-icon" title="Select text (V)" aria-pressed={tool === 'select'}
                onClick={() => onTool('select')}><IconCursor /></button>
        <button className="tbtn tbtn-icon hide-compact" title="Pan (H)" aria-pressed={tool === 'hand'}
                onClick={() => onTool('hand')}><IconHand /></button>

        <span className="toolbar-sep hide-compact" />

        <button className="tbtn tbtn-icon" title="Undo (⌘Z)" onClick={onUndo} disabled={!canUndo}><IconUndo /></button>
        <button className="tbtn tbtn-icon hide-compact" title="Redo (⌘⇧Z)" onClick={onRedo} disabled={!canRedo}><IconRedo /></button>

        <span className="toolbar-sep" />

        <span className="pagebox">
          {/* Keyed on the current page so scrolling updates the box by
              remounting it. Mirroring the prop into state with an effect
              instead sets state during render and cascades. */}
          <input
            key={currentPage}
            defaultValue={currentPage + 1}
            aria-label="Page number"
            onBlur={(e) => {
              const n = Number(e.target.value)
              if (Number.isFinite(n) && n >= 1 && n <= pageCount) onGoToPage(n - 1)
              else e.target.value = String(currentPage + 1)
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          />
          <span>of {pageCount || 0}</span>
        </span>

        <span className="toolbar-sep" />

        <span className="zoombox">
          <button className="tbtn tbtn-icon" title="Zoom out" onClick={() => onZoom(zoom / 1.25)}><IconZoomOut /></button>
          <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
          <button className="tbtn tbtn-icon" title="Zoom in" onClick={() => onZoom(zoom * 1.25)}><IconZoomIn /></button>
        </span>
        <button className="tbtn tbtn-icon" title="Fit width" onClick={() => onFit('width')}><IconFitWidth /></button>
        <button className="tbtn tbtn-icon hide-compact" title="Fit page" onClick={() => onFit('page')}><IconFitPage /></button>
        <button className="tbtn tbtn-icon hide-compact" title="Two-page view" aria-pressed={spread}
                onClick={() => onSpread(!spread)}><IconSpread /></button>

        <span className="toolbar-sep hide-compact" />

        <button className="tbtn tbtn-icon hide-compact" title="Rotate page anticlockwise"
                onClick={() => onRotate(-90)}><IconRotateCCW /></button>
        <button className="tbtn tbtn-icon" title="Rotate page clockwise"
                onClick={() => onRotate(90)}><IconRotateCW /></button>

        <span className="toolbar-spacer" />

        <button className="tbtn" aria-pressed={rightPaneOpen} onClick={onToggleRightPane}
                title="Tools">
          <IconTools size={15} />{!compact && ' Tools'}
        </button>
      </div>
    </>
  )
}
