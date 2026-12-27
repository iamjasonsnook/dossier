/**
 * Page geometry.
 *
 * Every mark a user makes — a highlight, a redaction, a signature, a form
 * field — is stored as a FRACTION of the page box, never in pixels. The same
 * mark then lands correctly whether the page is being drawn as a 176px
 * thumbnail, viewed at 400% zoom, or written into the exported PDF at its
 * true point size. Storing pixels would tie a document to the window it
 * happened to be created in.
 */

/** Clockwise degrees, normalised into [0, 360). */
export const normalizeRotation = (deg) => ((deg % 360) + 360) % 360

/**
 * Turning a page turns everything drawn on it.
 *
 * Marks are fractions of the page box, so a clockwise quarter turn sends
 * (x, y) to (1 - y - h, x) and swaps width for height.
 *
 * A point-like mark (text, signature, stamp) has no stored height and goes
 * through with h = 0: the anchor lands in the right place and the wrap width
 * is left alone, which keeps text where it belongs even though a quarter turn
 * may re-wrap it.
 */
export function rotateFractionalRect({ x, y, w = 0, h = 0 }, delta) {
  switch (normalizeRotation(delta)) {
    case 90:  return { x: 1 - y - h, y: x,             w: h, h: w }
    case 180: return { x: 1 - x - w, y: 1 - y - h,     w,    h }
    case 270: return { x: y,         y: 1 - x - w,     w: h, h: w }
    default:  return { x, y, w, h }
  }
}

/** Rotate a list of fractional points (freehand ink, polygons). */
export function rotatePoints(points, delta) {
  switch (normalizeRotation(delta)) {
    case 90:  return points.map(([x, y]) => [1 - y, x])
    case 180: return points.map(([x, y]) => [1 - x, 1 - y])
    case 270: return points.map(([x, y]) => [y, 1 - x])
    default:  return points
  }
}

/** Normalise a drag into a rect with positive width and height. */
export function rectFromDrag(ax, ay, bx, by) {
  return {
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    w: Math.abs(bx - ax),
    h: Math.abs(by - ay),
  }
}

/** Clamp a fraction to the page, so nothing can be dragged off the edge. */
export const clamp01 = (n) => Math.max(0, Math.min(1, n))

export function clampRect({ x, y, w = 0, h = 0 }) {
  const cw = Math.min(w, 1)
  const ch = Math.min(h, 1)
  return { x: clamp01(Math.min(x, 1 - cw)), y: clamp01(Math.min(y, 1 - ch)), w: cw, h: ch }
}

/**
 * Where a mark sits on the page in PDF user space, whose origin is the
 * BOTTOM-left while every browser coordinate here is measured from the top.
 * Getting this flip wrong is the classic cause of annotations exporting a few
 * millimetres out, or upside down on landscape pages.
 */
export function toPdfRect({ x, y, w = 0, h = 0 }, pageWidth, pageHeight) {
  return {
    x: x * pageWidth,
    y: (1 - y - h) * pageHeight,
    width: w * pageWidth,
    height: h * pageHeight,
  }
}

/** A single fractional point in PDF user space. */
export function toPdfPoint([x, y], pageWidth, pageHeight) {
  return { x: x * pageWidth, y: (1 - y) * pageHeight }
}

/** Mouse position within an element, as a fraction of its box. */
export function fractionalPos(event, element) {
  const r = element.getBoundingClientRect()
  return {
    x: clamp01((event.clientX - r.left) / r.width),
    y: clamp01((event.clientY - r.top) / r.height),
  }
}

/** Do two fractional rects overlap at all? Used to find text under a redaction. */
export function rectsIntersect(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
}
