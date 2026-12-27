import { useRef, useEffect, useCallback } from 'react'
import PageView from './PageView.jsx'

/**
 * The scrolling document.
 *
 * Owns scroll position and which page is "current"; everything else is the
 * page's own business. Jump-to-page writes scrollTop directly rather than
 * using scrollIntoView, which would also scroll the surrounding panes on some
 * browsers and fight the user's own scrolling mid-animation.
 */
export default function DocumentView({
  doc, sources, zoom, spread, currentPage, onCurrentPage, tool, toolOptions,
  findHits, activeHit, selectedMarkId, onSelectMark, onAddMark, onUpdateMark,
  onRemoveMark, scrollToPage, onScrolledToPage, onDropFiles, dragOver,
}) {
  const ref = useRef(null)

  useEffect(() => {
    if (scrollToPage == null || !ref.current) return
    const el = ref.current.querySelector(`[data-page="${scrollToPage}"]`)
    if (el) {
      ref.current.scrollTop = el.offsetTop - 20
      onScrolledToPage?.()
    }
  }, [scrollToPage, onScrolledToPage])

  const onDrop = useCallback((e) => {
    e.preventDefault()
    const files = [...(e.dataTransfer?.files || [])].filter((f) => /pdf$/i.test(f.name) || f.type === 'application/pdf')
    if (files.length) onDropFiles?.(files)
  }, [onDropFiles])

  return (
    <div
      className={`docview${spread ? ' spread' : ''}`}
      ref={ref}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      tabIndex={-1}
    >
      {dragOver && <div className="dropzone">Drop PDFs to add them</div>}
      <div className="docview-inner">
        {doc.pages.map((page, i) => (
          <PageView
            key={page.id}
            page={page}
            pageIndex={i}
            source={sources.get(page.sourceId)}
            zoom={zoom}
            isCurrent={i === currentPage}
            tool={tool}
            toolOptions={toolOptions}
            findHits={findHits?.get(i)}
            activeHit={activeHit?.pageIndex === i ? activeHit.itemIndex : null}
            selectedMarkId={selectedMarkId}
            onSelectMark={onSelectMark}
            onAddMark={onAddMark}
            onUpdateMark={onUpdateMark}
            onRemoveMark={onRemoveMark}
            onVisible={onCurrentPage}
          />
        ))}
      </div>
    </div>
  )
}
