import { IText } from 'fabric'
import { createBlankDocument } from '@/lib/document'
import type { DoryDocument } from '@/types/document'
import { createMemoryAdapter } from '../../dev/memoryAdapter'
import { EditorEngine } from '../editor'

function design() {
  const doc = createBlankDocument(800, 600)
  doc.pages = ['p1', 'p2'].map((id) => ({ ...doc.pages[0], id, objects: [
    { id: 'text', type: 'textbox', text: 'Summer Sale 2026', width: 500, left: 80, top: 100, fontSize: 24, fontFamily: 'sans-serif', fill: '#124545' },
  ] }))
  return doc
}

const engines: EditorEngine[] = []
function setup(doc = design(), mode: 'guest' | 'shared-view' = 'guest') {
  const handle = createMemoryAdapter()
  const engine = new EditorEngine({ adapter: handle.adapter, document: doc, meta: { id: 'search-test', title: 'Search test', mode }, ephemeral: true })
  engines.push(engine)
  return { engine, handle }
}
afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose()
  document.body.innerHTML = ''
})
const texts = (doc: DoryDocument) => doc.pages.map((p) => p.objects[0].text)

describe('editor text search API', () => {
  it('searches without changing the document or history and scopes to the active page', () => {
    const { engine } = setup()
    const before = engine.state.doc
    expect(engine.textSearch.find('sale')).toHaveLength(2)
    expect(engine.textSearch.find('sale', { scope: 'page' })[0].pageId).toBe('p1')
    expect(engine.textSearch.find('sale', { matchCase: true })).toEqual([])
    engine.setActivePage('p2')
    expect(engine.textSearch.find('sale', { scope: 'page' })[0].pageId).toBe('p2')
    expect(engine.textSearch.find('sale', { scope: 'page', pageId: 'p1' })[0].pageId).toBe('p1')
    expect(engine.state.doc).toBe(before)
    expect(engine.state.history.canUndo).toBe(false)
  })

  it('replaces every page in a single undoable action without changing the active page', async () => {
    const { engine } = setup()
    engine.setActivePage('p2')
    const before = engine.state.doc
    expect(await engine.textSearch.replaceAll('Summer Sale 2026', 'Winter Sale 2027')).toBe(2)
    expect(texts(engine.state.doc)).toEqual(['Winter Sale 2027', 'Winter Sale 2027'])
    expect(engine.state.activePageId).toBe('p2')
    expect(engine.state.history.undoLabel).toBe('Replace all text')
    await engine.undo()
    expect(engine.state.doc).toBe(before)
    expect(engine.state.history.canUndo).toBe(false)
    await engine.redo()
    expect(texts(engine.state.doc)).toEqual(['Winter Sale 2027', 'Winter Sale 2027'])
  })

  it('keeps individual replacement steps separate and supports empty replacements', async () => {
    const { engine } = setup()
    expect(await engine.textSearch.replace(engine.textSearch.find('Summer ')[0], '')).toBe(1)
    expect(await engine.textSearch.replace(engine.textSearch.find('2026')[0], '2027')).toBe(1)
    expect(texts(engine.state.doc)[0]).toBe('Sale 2027')
    await engine.undo()
    expect(texts(engine.state.doc)[0]).toBe('Sale 2026')
    await engine.undo()
    expect(texts(engine.state.doc)[0]).toBe('Summer Sale 2026')
  })

  it('does not create a history entry for no results, an empty query or identical text', async () => {
    const { engine } = setup()
    const doc = engine.state.doc
    for (const [query, value] of [['absent', 'new'], ['', 'new'], ['Summer', 'Summer']]) {
      expect(await engine.textSearch.replaceAll(query, value)).toBe(0)
    }
    expect(engine.state.doc).toBe(doc)
    expect(engine.state.history.canUndo).toBe(false)
  })

  it('keeps the requested page when the active page changes while the canvas is settling', async () => {
    const { engine } = setup()
    const replacing = engine.textSearch.replaceAll('Summer', 'Winter', { scope: 'page' })
    engine.setActivePage('p2')
    expect(await replacing).toBe(1)
    expect(texts(engine.state.doc)).toEqual(['Winter Sale 2026', 'Summer Sale 2026'])
  })

  it('supports search in read-only designs while rejecting writes and changed permissions', async () => {
    const { engine } = setup(design(), 'shared-view')
    expect(engine.textSearch.find('Summer')).toHaveLength(2)
    expect(engine.textSearch.find('Summer').every((m) => !m.replaceable)).toBe(true)
    expect(await engine.textSearch.replaceAll('Summer', 'Winter')).toBe(0)
    engine.setMode('guest')
    const [match] = engine.textSearch.find('Summer')
    engine.setLiveReadOnly(true)
    expect(await engine.textSearch.replace(match, 'Winter')).toBe(0)
    expect(engine.state.history.canUndo).toBe(false)
  })

  it('rechecks locks on the text and its ancestors when applying an old match', async () => {
    const doc = design()
    doc.pages[0].objects = [{ id: 'g', type: 'group', objects: doc.pages[0].objects }]
    const { engine } = setup(doc)
    const [match] = engine.textSearch.find('Summer')
    engine.setRemoteEditLocks(new Map([['p1', new Set(['g'])]]))
    expect(engine.textSearch.find('Summer')[0].replaceable).toBe(false)
    expect(await engine.textSearch.replace(match, 'Winter')).toBe(0)
    engine.setRemoteEditLocks(new Map())
    engine.state.doc.pages[0].objects[0].locked = true
    expect(await engine.textSearch.replace(match, 'Winter')).toBe(0)
    expect(await engine.textSearch.replaceAll('Summer', 'Winter')).toBe(1)
  })

  it('rejects a stale or deleted result and replaces against the latest document', async () => {
    const { engine } = setup()
    const [match] = engine.textSearch.find('Sale')
    const doc = structuredClone(engine.state.doc)
    doc.pages[0].objects[0].text = 'Sale moved here'
    await engine.applyRemoteDocument(doc)
    expect(await engine.textSearch.replace(match, 'Offer')).toBe(0)
    expect(await engine.textSearch.replaceAll('Sale', 'Offer', { scope: 'page' })).toBe(1)
    expect(texts(engine.state.doc)[0]).toBe('Offer moved here')
    const [deleted] = engine.textSearch.find('Offer')
    const removed = structuredClone(engine.state.doc)
    removed.pages[0].objects = []
    await engine.applyRemoteDocument(removed)
    expect(await engine.textSearch.replace(deleted, 'Sale')).toBe(0)
  })

  it('uses fresh formatting when the match text has stayed the same', async () => {
    const { engine } = setup()
    const [match] = engine.textSearch.find('Summer')
    const doc = structuredClone(engine.state.doc)
    doc.pages[0].objects[0].styles = [{ start: 0, end: 6, style: { fill: '#ff0000', fontWeight: 700 } }]
    await engine.applyRemoteDocument(doc)
    await engine.textSearch.replace(match, 'Winter')
    expect(engine.state.doc.pages[0].objects[0].styles).toEqual([{ start: 0, end: 6, style: { fill: '#ff0000', fontWeight: 700 } }])
  })

  it('finishes an active typing session and updates the mounted canvas', async () => {
    const { engine } = setup()
    const host = document.createElement('div')
    document.body.appendChild(host)
    engine.mountPage('p1', host)
    const view = await engine.whenView('p1')
    view.setLayout(1, { x: 0, y: 0, width: 800, height: 600 })
    engine.select(['text'])
    const text = view.canvas.getActiveObject() as IText
    text.enterEditing()
    text.set('text', 'Summer Sale 2030')
    view.canvas.fire('text:changed', { target: text })
    await engine.textSearch.replaceAll('2030', '2031')
    expect(text.isEditing).toBe(false)
    expect((view.canvas.getObjects()[0] as IText).text).toBe('Summer Sale 2031')
    await engine.undo()
    await view.settled()
    expect((view.canvas.getObjects()[0] as IText).text).toBe('Summer Sale 2030')
  })
})
