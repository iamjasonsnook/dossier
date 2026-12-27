/**
 * Comparing two versions of a document.
 *
 * Text, not pixels. A pixel diff of two PDFs lights up on every page as soon
 * as one line reflows, which tells you nothing you did not know. Comparing
 * the words says what actually changed — the thing you want when a landlord
 * returns a lease or a funder returns an agreement.
 */

/** Longest common subsequence over word arrays, as added/removed runs. */
export function diffWords(before, after) {
  const n = before.length, m = after.length
  // Guard against a quadratic table on very long pages: fall back to a
  // whole-page replacement rather than locking the tab for a minute.
  if (n * m > 4_000_000) {
    return { added: after.length ? [after.join(' ')] : [], removed: before.length ? [before.join(' ')] : [] }
  }

  const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] = before[i] === after[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }

  const added = [], removed = []
  let i = 0, j = 0, addRun = [], remRun = []
  const flush = () => {
    if (remRun.length) { removed.push(remRun.join(' ')); remRun = [] }
    if (addRun.length) { added.push(addRun.join(' ')); addRun = [] }
  }
  while (i < n && j < m) {
    if (before[i] === after[j]) { flush(); i++; j++ }
    else if (table[i + 1][j] >= table[i][j + 1]) remRun.push(before[i++])
    else addRun.push(after[j++])
  }
  while (i < n) remRun.push(before[i++])
  while (j < m) addRun.push(after[j++])
  flush()
  return { added, removed }
}

const words = (s) => s.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)

/**
 * Compare page by page.
 *
 * Pages are matched by position, which is what a reader expects from "what
 * changed in version 2" and avoids guessing at page moves — a wrong guess
 * reports two pages as rewritten when one was simply inserted.
 */
export function comparePages(beforePages, afterPages) {
  const count = Math.max(beforePages.length, afterPages.length)
  const pages = []
  let changed = 0

  for (let i = 0; i < count; i++) {
    const b = beforePages[i]
    const a = afterPages[i]
    if (b == null) { pages.push({ pageIndex: i, status: 'added', added: [a || ''], removed: [] }); changed++; continue }
    if (a == null) { pages.push({ pageIndex: i, status: 'removed', added: [], removed: [b] }); changed++; continue }

    const { added, removed } = diffWords(words(b), words(a))
    if (!added.length && !removed.length) {
      pages.push({ pageIndex: i, status: 'unchanged', added: [], removed: [] })
    } else {
      pages.push({ pageIndex: i, status: 'changed', added, removed })
      changed++
    }
  }

  const summary = changed === 0
    ? `No text differences across ${count} page${count === 1 ? '' : 's'}.`
    : `${changed} of ${count} page${count === 1 ? '' : 's'} differ.`
  return { pages: pages.filter((p) => p.status !== 'unchanged'), summary, changed, total: count }
}
