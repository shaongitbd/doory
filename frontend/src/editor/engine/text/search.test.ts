import { createBlankDocument } from '@/lib/document'
import type { DocObject } from '@/types/document'
import { searchText } from './search'

function design() {
  const doc = createBlankDocument(800, 600)
  const text = (id: string, value = 'Summer Sale 2026'): DocObject => ({ id, type: 'textbox', text: value })
  doc.pages = [
    { ...doc.pages[0], id: 'p1', objects: [text('a'), { id: 'group', type: 'group', objects: [text('b', 'summer sale 2026')] }] },
    { ...doc.pages[0], id: 'p2', objects: [text('a', 'Summer Sale 2026 · Summer Sale 2026')] },
  ]
  return doc
}

describe('document text search', () => {
  it('returns every match in document order with an unambiguous group path', () => {
    const doc = design()
    expect(searchText(doc, 'Summer Sale 2026').map((m) => [m.pageId, m.objectPath, m.start, m.end])).toEqual([
      ['p1', ['a'], 0, 16], ['p1', ['group', 'b'], 0, 16], ['p2', ['a'], 0, 16], ['p2', ['a'], 19, 35],
    ])
    expect(searchText(doc, 'Summer Sale 2026')[1]).toMatchObject({ text: 'summer sale 2026', source: 'summer sale 2026', replaceable: true })
    expect(doc.pages[0].objects[0].text).toBe('Summer Sale 2026')
  })

  it('scopes to a page and optionally matches case', () => {
    expect(searchText(design(), 'Summer Sale 2026', { pageId: 'p1', matchCase: true })).toHaveLength(1)
    expect(searchText(design(), 'Summer Sale 2026', { pageId: 'p2' })).toHaveLength(2)
    expect(searchText(design(), 'Summer', { pageId: 'missing' })).toEqual([])
  })

  it('handles empty queries, no results and literal regular expression characters', () => {
    const doc = design()
    doc.pages[0].objects[0].text = 'Price $5.00 (sale) [x] a+b? \\ *'
    for (const query of ['$5.00', '(sale)', '[x]', 'a+b?', '\\', '*']) expect(searchText(doc, query)).toHaveLength(1)
    expect(searchText(doc, '')).toEqual([])
    expect(searchText(doc, 'absent')).toEqual([])
  })

  it('uses original offsets with Unicode case matching and skips partial graphemes', () => {
    const doc = design()
    doc.pages[0].objects[0].text = 'İ 👍🏽 café e\u0301\nCAFÉ 👩‍👩‍👧‍👦'
    const text = String(doc.pages[0].objects[0].text)
    expect(searchText(doc, 'café').map((m) => m.start)).toEqual([text.indexOf('café'), text.indexOf('CAFÉ')])
    expect(searchText(doc, '👍🏽')[0].text).toBe('👍🏽')
    expect(searchText(doc, '👍')).toEqual([])
    expect(searchText(doc, 'e\u0301\nCAFÉ')).toHaveLength(1)
    expect(searchText(doc, '\u0301')).toEqual([])
  })

  it('does not find overlapping matches or cross text object boundaries', () => {
    const doc = design()
    doc.pages[0].objects[0].text = 'banana'
    expect(searchText(doc, 'ana')).toHaveLength(1)
    expect(searchText(doc, '2026summer')).toEqual([])
  })

  it('marks locked and hidden descendants as unavailable for replacement', () => {
    const doc = design()
    doc.pages[0].objects[0].locked = true
    doc.pages[0].objects[1].visible = false
    expect(searchText(doc, 'Summer').map((m) => m.replaceable)).toEqual([false, false, true, true])
  })

  it('excludes tables, chart data, notes and text-like properties of images', () => {
    const doc = design()
    doc.pages[0].notes = 'needle'
    doc.pages[0].objects.push(
      { id: 'image', type: 'image', text: 'needle' },
      { id: 'chart', type: 'dorychart', text: 'needle', chart: { rows: [{ label: 'needle' }] } },
      { id: 'table', type: 'dorytable', objects: [{ id: 'cell', type: 'textbox', text: 'needle' }] },
    )
    expect(searchText(doc, 'needle')).toEqual([])
  })
})
