import { useEffect, useRef, useState, useCallback, memo } from 'react'
import { renderPage, pageText, isCancelled } from '../lib/pdfsource.js'
import { effectiveSize } from '../lib/model.js'
import { fractionalPos, rectFromDrag, clampRect } from '../lib/geometry.js'
import MarkLayer from './MarkLayer.jsx'

/**
 * One page: paper, text layer, marks.
 *
 * The wrapper is sized from the model BEFORE anything renders, so the scroll
 * height of a 300-page document is right on the first frame. Rendering a page
 * only to discover how tall it is would make the scrollbar jump under the
 * user's hand as pages stream in.
 */
function PageView({
  page, pageIndex, source, zoom, isCurrent, tool, toolOptions, findHits, activeHit,
  selectedMarkId, onSelectMark, onAddMark, onUpdateMark, onRemoveMark, onVisible,
}) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const renderTask = useRef(null)
  const [rendered, setRendered] = useState(false)
  const [visible, setVisible] = useState(false)
  const [text, setText] = useState(null)
  const [drag, setDrag] = useState(null)

  const { width: nativeW, height: nativeH } = effectiveSize(page)
  const cssWidth = Math.round(nativeW * zoom)
  const cssHeight = Math.round(nativeH * zoom)

  // Two observers, deliberately.
  //
  // Rendering wants a generous rootMargin so a screen's worth either side is
  // already drawn when you get there. "Which page am I on" must NOT use that
  // margin: rootMargin inflates the box the ratio is measured against, so a
  // page 700px below the fold reads as more than half visible and becomes
  // the current page. The page indicator then names a page you cannot see,
  // and every action aimed at "the current page" — rotate, crop, insert —
  // lands on the wrong one.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const root = el.closest('.docview')
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting),
      { root, rootMargin: '800px 0px', threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const root = el.closest('.docview')
    const io = new IntersectionObserver(
      ([e]) => { if (e.intersectionRatio > 0.5) onVisible?.(pageIndex) },
      { root, threshold: [0.5, 0.75, 1] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [pageIndex, onVisible])

  useEffect(() => {
    if (!visible || !source) return
    let cancelled = false
    ;(async () => {
      try {
        if (!canvasRef.current) return
        await renderPage(source, page.sourceIndex, {
          width: cssWidth, rotation: page.rotation,
          canvas: canvasRef.current, taskRef: renderTask,
        })
        if (!cancelled) setRendered(true)
      } catch (err) {
        if (!isCancelled(err)) console.error('page render failed', err)
      }
    })()
    // Cancel the render, do not merely ignore it: the next effect reuses this
    // same canvas and pdf.js will refuse while a render is still running.
    return () => { cancelled = true; renderTask.current?.cancel(); renderTask.current = null }
  }, [visible, source, page.sourceIndex, page.rotation, cssWidth])

  // Text is stamped with the rotation it was measured at. Rotating a page
  // moves every box, so the stamp is what triggers a re-read — clearing the
  // state from a second effect would set state during render and cascade.
  useEffect(() => {
    if (!visible || !source || text?.rotation === page.rotation) return
    let cancelled = false
    pageText(source, page.sourceIndex, page.rotation)
      .then((items) => { if (!cancelled) setText({ rotation: page.rotation, items }) })
      .catch(() => { if (!cancelled) setText({ rotation: page.rotation, items: [] }) })
    return () => { cancelled = true }
  }, [visible, source, page.sourceIndex, page.rotation, text])

  const drawing = tool && tool !== 'select' && tool !== 'hand'

  const onPointerDown = useCallback((e) => {
    if (!drawing || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const start = fractionalPos(e, e.currentTarget)
    setDrag({ start, current: start, strokes: tool === 'draw' ? [[[start.x, start.y]]] : null })
  }, [drawing, tool])

  const onPointerMove = useCallback((e) => {
    if (!drag) return
    const p = fractionalPos(e, e.currentTarget)
    setDrag((d) => (d ? {
      ...d,
      current: p,
      strokes: d.strokes ? [[...d.strokes[0], [p.x, p.y]]] : null,
    } : d))
  }, [drag])

  const onPointerUp = useCallback((e) => {
    if (!drag) return
    const end = fractionalPos(e, e.currentTarget)
    const rect = clampRect(rectFromDrag(drag.start.x, drag.start.y, end.x, end.y))
    setDrag(null)
    onAddMark?.(pageIndex, { tool, rect, from: [drag.start.x, drag.start.y], to: [end.x, end.y], strokes: drag.strokes, options: toolOptions })
  }, [drag, tool, toolOptions, pageIndex, onAddMark])

  return (
    <div className="pagewrap" ref={wrapRef} data-page={pageIndex}>
      <div
        className={`page${isCurrent ? ' current' : ''}`}
        style={{ width: cssWidth, height: cssHeight }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
        {!rendered && <div className="page-placeholder" style={{ position: 'absolute', inset: 0 }} />}

        {text?.items?.length > 0 && (
          <TextLayer
            items={text.items} width={cssWidth} height={cssHeight}
            interactive={tool === 'select'}
            hits={findHits} activeHit={activeHit}
          />
        )}

        <MarkLayer
          page={page} pageIndex={pageIndex} zoom={zoom}
          width={cssWidth} height={cssHeight}
          drawing={drawing}
          selectedMarkId={selectedMarkId}
          onSelectMark={onSelectMark}
          onUpdateMark={onUpdateMark}
          onRemoveMark={onRemoveMark}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          preview={drag ? { tool, ...drag } : null}
        />
      </div>
      <div className="page-caption">{page.label || pageIndex + 1}</div>
    </div>
  )
}

/**
 * Invisible positioned glyphs over the canvas, so the browser's own text
 * selection, copy and find-in-page work on a rendered PDF. Colour is
 * transparent rather than opacity 0: opacity would take the selection
 * highlight with it and leave nothing visible when the user drags across.
 */
const TextLayer = memo(function TextLayer({ items, width, height, interactive, hits, activeHit }) {
  return (
    <div className={`textlayer${interactive ? '' : ' off'}`}>
      {items.map((it, i) => {
        const hit = hits?.get(i)
        return (
          <span
            key={i}
            className={hit ? `find-hit${hit === activeHit ? ' active' : ''}` : undefined}
            style={{
              left: it.x * width,
              top: it.y * height,
              fontSize: `${it.h * height}px`,
              // Each run is scaled to the width pdf.js measured, so selection
              // boxes line up with the glyphs actually painted underneath.
              transform: `scaleX(${(it.w * width) / Math.max(1, measure(it.str, it.h * height))})`,
            }}
          >{it.str}</span>
        )
      })}
    </div>
  )
})

// Rough advance width, good enough to scale a run onto its measured box.
let _ctx
function measure(str, fontSize) {
  if (!_ctx) _ctx = document.createElement('canvas').getContext('2d')
  _ctx.font = `${fontSize}px Helvetica, Arial, sans-serif`
  return _ctx.measureText(str).width || 1
}

export default memo(PageView)
