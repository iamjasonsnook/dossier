import { useRef, useState, useCallback, memo } from 'react'
import { clampRect } from '../lib/geometry.js'
import { IconTrash } from './icons.jsx'

/**
 * Marks over a page, and the direct manipulation of them.
 *
 * Everything positions from fractions of the page box, so a mark holds its
 * place through zoom and rotation without being recalculated. Rendering is
 * deliberately plain DOM rather than a canvas: text stays selectable and
 * editable in place, and hit-testing is the browser's job rather than ours.
 */
const pct = (n) => `${n * 100}%`

function MarkLayer({
  page, pageIndex, width, height, drawing, selectedMarkId,
  onSelectMark, onUpdateMark, onRemoveMark,
  onPointerDown, onPointerMove, onPointerUp, preview,
}) {
  const ref = useRef(null)

  return (
    <div
      ref={ref}
      className={`overlay${drawing ? ' drawing' : ''}`}
      style={{ pointerEvents: drawing ? 'auto' : 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {page.annotations.map((a) => (
        <Mark
          key={a.id} a={a} host={ref} width={width} height={height}
          selected={a.id === selectedMarkId}
          interactive={!drawing}
          onSelect={() => onSelectMark?.(a.id)}
          onUpdate={(patch) => onUpdateMark?.(a.id, patch)}
          onRemove={() => onRemoveMark?.(a.id)}
        />
      ))}
      {preview && <Preview preview={preview} />}
      <span className="sr-only">{page.annotations.length} marks on page {pageIndex + 1}</span>
    </div>
  )
}

/** What the user sees mid-drag, before the mark exists. */
function Preview({ preview }) {
  const { tool, start, current, strokes } = preview
  if (tool === 'draw' && strokes) {
    const d = strokes[0].map(([x, y], i) => `${i ? 'L' : 'M'} ${x * 100} ${y * 100}`).join(' ')
    return (
      <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ pointerEvents: 'none' }}>
        <path d={d} fill="none" stroke="var(--mark-red)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
      </svg>
    )
  }
  if (tool === 'line' || tool === 'arrow') {
    return (
      <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ pointerEvents: 'none' }}>
        <line x1={start.x * 100} y1={start.y * 100} x2={current.x * 100} y2={current.y * 100}
              stroke="var(--mark-red)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
      </svg>
    )
  }
  const l = Math.min(start.x, current.x), t = Math.min(start.y, current.y)
  return (
    <div className="marquee" style={{
      left: pct(l), top: pct(t),
      width: pct(Math.abs(current.x - start.x)), height: pct(Math.abs(current.y - start.y)),
    }} />
  )
}

const Mark = memo(function Mark({ a, host, width, height, selected, interactive, onSelect, onUpdate, onRemove }) {
  const [editing, setEditing] = useState(false)

  /** Drag to move, or drag the corner to resize. Both in page fractions. */
  const startDrag = useCallback((e, mode) => {
    if (!interactive) return
    e.stopPropagation()
    e.preventDefault()
    const box = host.current.getBoundingClientRect()
    const origin = { x: e.clientX, y: e.clientY }
    const base = { ...a.rect }

    const move = (ev) => {
      const dx = (ev.clientX - origin.x) / box.width
      const dy = (ev.clientY - origin.y) / box.height
      if (mode === 'move') {
        onUpdate({ rect: clampRect({ ...base, x: base.x + dx, y: base.y + dy }) })
      } else {
        onUpdate({ rect: clampRect({
          ...base,
          w: Math.max(0.02, (base.w ?? 0.2) + dx),
          h: base.h == null ? base.h : Math.max(0.01, base.h + dy),
        }) })
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }, [a.rect, host, interactive, onUpdate])

  const common = {
    onPointerDown: (e) => { onSelect(); startDrag(e, 'move') },
    style: { pointerEvents: interactive ? 'auto' : 'none', cursor: interactive ? 'move' : 'default' },
    className: `mark${selected ? ' selected' : ''}`,
  }
  const box = a.rect
    ? { left: pct(a.rect.x), top: pct(a.rect.y), width: pct(a.rect.w ?? 0), height: pct(a.rect.h ?? 0) }
    : {}

  const toolbar = selected && interactive && (
    <div className="mark-toolbar" onPointerDown={(e) => e.stopPropagation()}>
      {(a.kind === 'text' || a.kind === 'callout' || a.kind === 'note' || a.kind === 'stamp') && (
        <button className="icon-btn" title="Edit" onClick={() => setEditing(true)}>✎</button>
      )}
      <button className="icon-btn danger" title="Delete" onClick={onRemove}><IconTrash size={13} /></button>
    </div>
  )
  const handle = selected && interactive && a.rect?.w != null && (
    <span className="mark-handle" onPointerDown={(e) => startDrag(e, 'resize')} />
  )

  switch (a.kind) {
    case 'redact':
      return <div {...common} style={{ ...common.style, ...box }}>
        <div className="mark-redact" style={{ position: 'absolute', inset: 0 }} />{toolbar}{handle}
      </div>

    case 'highlight':
      return <div {...common} style={{ ...common.style, ...box, background: a.color || 'var(--mark-yellow)' }}
                  className={`${common.className} mark-highlight`}>{toolbar}{handle}</div>

    case 'underline':
    case 'strikeout':
      return <div {...common} style={{ ...common.style, ...box }}>
        <div style={{
          position: 'absolute', left: 0, right: 0,
          top: a.kind === 'underline' ? '100%' : '50%',
          height: 2, background: a.color || 'var(--mark-red)',
        }} />{toolbar}{handle}
      </div>

    case 'rect':
      return <div {...common} className={`${common.className} mark-box`}
                  style={{ ...common.style, ...box, color: a.color || 'var(--mark-red)' }}>{toolbar}{handle}</div>

    case 'oval':
      return <div {...common} className={`${common.className} mark-oval`}
                  style={{ ...common.style, ...box, color: a.color || 'var(--mark-red)' }}>{toolbar}{handle}</div>

    case 'line':
    case 'arrow': {
      const [x1, y1] = a.from, [x2, y2] = a.to
      return (
        <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none"
             style={{ pointerEvents: 'none' }}>
          <line x1={x1 * 100} y1={y1 * 100} x2={x2 * 100} y2={y2 * 100}
                stroke={a.color || 'var(--mark-red)'} strokeWidth="0.35"
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: interactive ? 'stroke' : 'none', cursor: 'pointer' }}
                onPointerDown={onSelect} />
          {a.kind === 'arrow' && <ArrowHead x1={x1} y1={y1} x2={x2} y2={y2} color={a.color} />}
        </svg>
      )
    }

    case 'ink':
      return (
        <svg className="overlay" viewBox="0 0 100 100" preserveAspectRatio="none" style={{ pointerEvents: 'none' }}>
          {(a.strokes || []).map((s, i) => (
            <path key={i} fill="none" stroke={a.color || 'var(--mark-red)'} strokeWidth="0.4"
                  vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round"
                  style={{ pointerEvents: interactive ? 'stroke' : 'none', cursor: 'pointer' }}
                  onPointerDown={onSelect}
                  d={s.map(([x, y], j) => `${j ? 'L' : 'M'} ${x * 100} ${y * 100}`).join(' ')} />
          ))}
        </svg>
      )

    case 'note':
      return (
        <div {...common} style={{ ...common.style, left: pct(a.rect.x), top: pct(a.rect.y) }}>
          <div className="mark-note" title={a.value}>!</div>
          {selected && (
            <div className="mark-toolbar" style={{ top: 26, left: 0, width: 220, display: 'block', padding: 6 }}
                 onPointerDown={(e) => e.stopPropagation()}>
              <textarea value={a.value || ''} placeholder="Note…" autoFocus
                        onChange={(e) => onUpdate({ value: e.target.value })} />
              <div className="btn-row" style={{ marginTop: 6 }}>
                <button className="btn" onClick={() => onUpdate({ resolved: !a.resolved })}>
                  {a.resolved ? 'Reopen' : 'Resolve'}
                </button>
                <button className="btn btn-danger" onClick={onRemove}>Delete</button>
              </div>
            </div>
          )}
        </div>
      )

    case 'text':
    case 'callout': {
      const fontPx = (a.fontSize ?? 12) * (height / (a.pageHeightAtCreation || height)) || (a.fontSize ?? 12)
      return (
        <div {...common}
             className={`${common.className} ${a.kind === 'callout' ? 'mark-callout' : 'mark-text'}`}
             style={{
               ...common.style, left: pct(a.rect.x), top: pct(a.rect.y),
               width: pct(a.rect.w ?? 0.4),
               color: a.kind === 'callout' ? (a.color || 'var(--mark-red)') : undefined,
               fontSize: fontPx * (width / 612),
             }}
             onDoubleClick={() => setEditing(true)}>
          {editing ? (
            <textarea
              autoFocus value={a.value || ''}
              style={{ width: '100%', font: 'inherit' }}
              onChange={(e) => onUpdate({ value: e.target.value })}
              onBlur={() => setEditing(false)}
              onPointerDown={(e) => e.stopPropagation()}
            />
          ) : (
            <span style={{ color: a.textColor || 'var(--text-dark)' }}>{a.value || 'Type here…'}</span>
          )}
          {toolbar}{handle}
        </div>
      )
    }

    case 'signature':
    case 'initials':
      return (
        <div {...common} style={{ ...common.style, left: pct(a.rect.x), top: pct(a.rect.y), width: pct(a.rect.w ?? 0.22) }}>
          <img src={a.image} alt={a.kind} style={{ width: '100%', display: 'block' }} draggable={false} />
          {toolbar}{handle}
        </div>
      )

    case 'check':
    case 'cross':
    case 'dot':
      return (
        <div {...common} style={{
          ...common.style, left: pct(a.rect.x), top: pct(a.rect.y),
          fontSize: (a.fontSize ?? 14) * (width / 612), lineHeight: 1,
          color: a.color || 'var(--text-dark)',
        }}>
          {a.kind === 'check' ? '✓' : a.kind === 'cross' ? '✗' : '●'}{toolbar}
        </div>
      )

    case 'stamp':
      return (
        <div {...common} style={{
          ...common.style, left: pct(a.rect.x), top: pct(a.rect.y),
          border: `2px solid ${a.color || 'var(--mark-red)'}`, color: a.color || 'var(--mark-red)',
          padding: '2px 6px', fontWeight: 700, letterSpacing: '.04em',
          fontSize: (a.fontSize ?? 18) * (width / 612),
        }}>
          {a.value || 'APPROVED'}{toolbar}
        </div>
      )

    default:
      if (a.kind?.startsWith('field-')) {
        return (
          <div {...common} className={`${common.className} mark-field`} style={{ ...common.style, ...box }}>
            {a.name || a.kind.replace('field-', '')}{toolbar}{handle}
          </div>
        )
      }
      return null
  }
})

function ArrowHead({ x1, y1, x2, y2, color }) {
  const ang = Math.atan2(y2 - y1, x2 - x1)
  const len = 3
  const p = (spread) => `${(x2 - len * Math.cos(ang - spread)) * 100},${(y2 - len * Math.sin(ang - spread)) * 100}`
  return <polyline points={`${p(0.5)} ${x2 * 100},${y2 * 100} ${p(-0.5)}`}
                   fill="none" stroke={color || 'var(--mark-red)'} strokeWidth="0.35"
                   vectorEffect="non-scaling-stroke" />
}

export default memo(MarkLayer)
