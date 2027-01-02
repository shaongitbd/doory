import { createBlankDocument } from '@/lib/document'
import { createMemoryAdapter } from '../../dev/memoryAdapter'
import { EditorEngine } from '../editor'

const engines: EditorEngine[] = []
afterEach(() => { for (const e of engines.splice(0)) e.dispose() })

function setup() {
  const doc = createBlankDocument(800, 600)
  doc.pages[0].objects = [{ id: 'text', type: 'textbox', text: 'Summer sale', width: 300 }]
  const e = new EditorEngine({ adapter: createMemoryAdapter().adapter, document: doc, meta: { id: 'live-search', title: 'Search', mode: 'guest' }, ephemeral: true })
  engines.push(e)
  return e
}

it('invalidates highlights after an edit and rejects navigation to hidden or removed results', async () => {
  const e = setup()
  const pageId = e.state.activePageId
  const [match] = e.textSearch.find('Summer')
  expect(e.textSearch.reveal(match)).toBe(true)
  expect(e.textSearch.highlightFor(pageId)).toBe(match)
  const changed = structuredClone(e.state.doc)
  changed.pages[0].objects[0].text = 'Winter sale'
  await e.applyRemoteDocument(changed)
  expect(e.textSearch.highlightFor(pageId)).toBeNull()
  expect(e.textSearch.reveal(match)).toBe(false)
  const [winter] = e.textSearch.find('Winter')
  changed.pages[0].objects[0].visible = false
  expect(e.textSearch.reveal(winter)).toBe(false)
  e.textSearch.highlight(winter)
  expect(e.textSearch.highlightFor(pageId)).toBeNull()
})

it('takes its own copy of editing locks so presence changes always notify the panel', () => {
  const e = setup()
  const pageId = e.state.activePageId
  const locks = new Map([[pageId, new Set(['text'])]])
  e.setRemoteEditLocks(locks)
  const permissions = e.state.textEditLocks
  e.setRemoteEditLocks(new Map([[pageId, new Set(['text'])]]))
  expect(e.state.textEditLocks).toBe(permissions)
  locks.get(pageId)!.clear()
  expect(e.textSearch.find('Summer')[0].replaceable).toBe(false)
  e.setRemoteEditLocks(locks)
  expect(e.textSearch.find('Summer')[0].replaceable).toBe(true)
  expect(e.state.history.canUndo).toBe(false)
})
