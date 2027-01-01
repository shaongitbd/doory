import { IText, util } from 'fabric'
import { createBlankDocument } from '@/lib/document'
import type { DocObject, DoryDocument } from '@/types/document'
import { replaceText } from './replace'
import { searchText } from './search'

function fixture(text = 'red sale red', styles: unknown = [{ start: 0, end: 3, style: { fill: '#ff0000', fontWeight: 700 } }, { start: 9, end: 12, style: { fill: '#0000ff', underline: true } }]) {
  const doc = createBlankDocument(800, 600)
  doc.pages[0].objects = [{ id: 'text', type: 'textbox', text, styles, left: 10, top: 20, width: 300, height: 80, angle: 15, fontFamily: 'Inter', fontSize: 30 }]
  return doc
}
const object = (doc: DoryDocument) => doc.pages[0].objects[0]
const stylesOf = (obj: DocObject) => util.stylesFromArray(obj.styles as Parameters<typeof util.stylesFromArray>[0], String(obj.text))

describe('text replacement', () => {
  it('shifts surrounding styles and inherits the first matched character style', () => {
    const doc = fixture()
    const matches = searchText(doc, 'red')
    const result = replaceText(doc, [matches[0]], 'winter')
    const after = object(result.document)
    expect(result.count).toBe(1)
    expect(after).toMatchObject({ text: 'winter sale red', left: 10, top: 20, width: 300, height: 80, angle: 15, fontFamily: 'Inter', fontSize: 30 })
    for (let i = 0; i < 6; i++) expect(stylesOf(after)[0][i]).toEqual({ fill: '#ff0000', fontWeight: 700 })
    expect(stylesOf(after)[0][12]).toEqual({ fill: '#0000ff', underline: true })
    expect(object(doc).text).toBe('red sale red')
    expect(object(doc).styles).toHaveLength(2)
  })

  it('replaces several original ranges once, including shorter and empty replacements', () => {
    for (const replacement of ['r', '', 'red red', '$&']) {
      const doc = fixture()
      const { document: next, count } = replaceText(doc, searchText(doc, 'red'), replacement)
      expect(count).toBe(2)
      expect(object(next).text).toBe(`${replacement} sale ${replacement}`)
    }
  })

  it('moves styles across multiline edits and CRLF without counting line breaks as styled characters', () => {
    for (const newline of ['\n', '\r\n']) {
      const doc = fixture(`A${newline}BC`, [{ start: 0, end: 1, style: { fill: '#ff0000' } }, { start: 2, end: 3, style: { fontStyle: 'italic' } }])
      const after = object(replaceText(doc, searchText(doc, `A${newline}B`), `X${newline}Y${newline}Z`).document)
      expect(after.text).toBe(`X${newline}Y${newline}ZC`)
      expect(stylesOf(after)[2][1]).toEqual({ fontStyle: 'italic' })
      expect(stylesOf(after)[1][0]).toEqual({ fill: '#ff0000' })
    }
  })

  it('uses Fabric grapheme indices for emoji, accents and joined replacement characters', () => {
    const doc = fixture('👍🏽 e\u0301 red X', [{ start: 4, end: 7, style: { fontWeight: 700 } }, { start: 8, end: 9, style: { underline: true } }])
    const after = object(replaceText(doc, searchText(doc, 'red'), '👩‍👩‍👧‍👦').document)
    expect(after.text).toBe('👍🏽 e\u0301 👩‍👩‍👧‍👦 X')
    const roundtrip = new IText(String(after.text), { styles: stylesOf(after) })
    expect(roundtrip.getSelectionStyles(6, 7)[0]).toMatchObject({ underline: true })
    const combined = fixture('aX b', [{ start: 3, end: 4, style: { fill: '#123456' } }])
    const joined = object(replaceText(combined, searchText(combined, 'X'), '\u0301').document)
    expect(joined.text).toBe('a\u0301 b')
    expect(stylesOf(joined)[0][2]).toEqual({ fill: '#123456' })
  })

  it('supports legacy per-line styles and clears stale letter-case source text', () => {
    const doc = fixture('SALE', { 0: { 0: { fontStyle: 'italic' } } })
    Object.assign(object(doc), { textCase: 'upper', caseSource: 'sale' })
    const after = object(replaceText(doc, searchText(doc, 'SALE'), 'WINTER').document)
    expect(stylesOf(after)[0][5]).toEqual({ fontStyle: 'italic' })
    expect(after.textCase).toBe('none')
    expect(after).not.toHaveProperty('caseSource')
  })

  it('rejects stale source text, out-of-bounds, overlapping and partial-grapheme ranges', () => {
    const doc = fixture()
    const [match] = searchText(doc, 'red')
    const changed = fixture('old red red')
    expect(replaceText(changed, [match], 'new')).toEqual({ document: changed, count: 0 })
    for (const patch of [{ start: -1 }, { end: 100 }, { text: 'fake' }]) expect(replaceText(doc, [{ ...match, ...patch }], 'new').count).toBe(0)
    expect(replaceText(doc, [match, match], 'x').count).toBe(1)
    const emoji = fixture('👍🏽')
    expect(replaceText(emoji, [{ ...match, source: '👍🏽', start: 0, end: 2, text: '👍' }], 'x').count).toBe(0)
  })

  it('rechecks locks and visibility and retains unrelated document references', () => {
    const doc = fixture()
    const matches = searchText(doc, 'red')
    object(doc).locked = true
    expect(replaceText(doc, matches, 'new').document).toBe(doc)
    delete object(doc).locked
    object(doc).visible = false
    expect(replaceText(doc, matches, 'new').count).toBe(0)
    delete object(doc).visible
    doc.pages.push({ ...doc.pages[0], id: 'other', objects: [] })
    const next = replaceText(doc, matches, 'new').document
    expect(next.pages[1]).toBe(doc.pages[1])
    expect(next.pages[0].background).toBe(doc.pages[0].background)
    expect(replaceText(doc, matches, 'red').document).toBe(doc)
  })

  it('replaces grouped text while preserving the group and sibling geometry', () => {
    const doc = fixture()
    const text = object(doc)
    doc.pages[0].objects = [{ id: 'group', type: 'group', left: 80, top: 90, objects: [text, { id: 'shape', type: 'rect', width: 45 }] }]
    const matches = searchText(doc, 'red')
    const next = replaceText(doc, matches, 'blue').document
    expect(object(next)).toMatchObject({ left: 80, top: 90 })
    const children = object(next).objects as DocObject[]
    expect(children[0].text).toBe('blue sale blue')
    expect(children[1]).toBe((object(doc).objects as DocObject[])[1])
    object(doc).locked = true
    expect(replaceText(doc, matches, 'blue').count).toBe(0)
  })
})
