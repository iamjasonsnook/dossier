import { describe, it, expect } from 'vitest'
import { diffWords, comparePages } from './compare.js'

describe('word diff', () => {
  it('finds an insertion', () => {
    expect(diffWords(['the', 'rent', 'is', 'due'], ['the', 'rent', 'is', 'now', 'due']))
      .toEqual({ added: ['now'], removed: [] })
  })
  it('finds a deletion', () => {
    expect(diffWords(['a', 'b', 'c'], ['a', 'c'])).toEqual({ added: [], removed: ['b'] })
  })
  it('finds a replacement as both sides', () => {
    const d = diffWords(['rent', 'is', '900'], ['rent', 'is', '950'])
    expect(d.removed).toEqual(['900'])
    expect(d.added).toEqual(['950'])
  })
  it('reports nothing for identical text', () => {
    expect(diffWords(['same', 'words'], ['same', 'words'])).toEqual({ added: [], removed: [] })
  })
  it('handles one side being empty', () => {
    expect(diffWords([], ['new'])).toEqual({ added: ['new'], removed: [] })
    expect(diffWords(['gone'], [])).toEqual({ added: [], removed: ['gone'] })
  })
})

describe('page comparison', () => {
  it('reports only the pages that differ', () => {
    const r = comparePages(['same', 'rent is 900', 'end'], ['same', 'rent is 950', 'end'])
    expect(r.pages).toHaveLength(1)
    expect(r.pages[0].pageIndex).toBe(1)
    expect(r.summary).toBe('1 of 3 pages differ.')
  })

  it('says so plainly when nothing changed', () => {
    const r = comparePages(['a', 'b'], ['a', 'b'])
    expect(r.pages).toHaveLength(0)
    expect(r.summary).toContain('No text differences')
  })

  it('marks added and removed pages', () => {
    expect(comparePages(['a'], ['a', 'b']).pages[0].status).toBe('added')
    expect(comparePages(['a', 'b'], ['a']).pages[0].status).toBe('removed')
  })

  it('does not lock up on two very long pages', () => {
    const long = Array.from({ length: 3000 }, (_, i) => `w${i}`).join(' ')
    const other = Array.from({ length: 3000 }, (_, i) => `x${i}`).join(' ')
    const started = Date.now()
    const r = comparePages([long], [other])
    expect(Date.now() - started).toBeLessThan(3000)
    expect(r.pages[0].status).toBe('changed')
  })
})
