import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createBlankDocument } from '@/lib/document'
import { createMemoryAdapter } from '../dev/memoryAdapter'
import { EditorProvider } from '../EditorProvider'
import { EditorEngine } from '../engine/editor'
import { FindReplacePanel } from './FindReplacePanel'

const engines: EditorEngine[] = []
function open() {
  const doc = createBlankDocument(800, 600)
  doc.pages = ['p1', 'p2'].map((id) => ({ ...doc.pages[0], id, objects: [{ id: 'g', type: 'group', objects: [
    { id: 'text', type: 'textbox', text: 'Summer sale', width: 300 },
  ] }] }))
  const engine = new EditorEngine({ adapter: createMemoryAdapter().adapter, document: doc, meta: { id: 'live-find', title: 'Find', mode: 'guest' }, ephemeral: true })
  engines.push(engine)
  render(<EditorProvider engine={engine} portalRoot={document.body}><FindReplacePanel /></EditorProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'Find text' }), { target: { value: 'Summer' } })
  return engine
}
const count = () => screen.getByRole('status', { name: 'Matches' })

afterEach(() => {
  cleanup()
  for (const engine of engines.splice(0)) engine.dispose()
  vi.restoreAllMocks()
})

describe('search results follow the document', () => {
  it('refreshes counts and previews after remote edits and page removal', async () => {
    const engine = open()
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }))
    const remote = structuredClone(engine.state.doc)
    remote.pages = remote.pages.slice(0, 1)
    await act(async () => { await engine.applyRemoteDocument(remote) })
    expect(count()).toHaveTextContent('1 / 1')
    expect(screen.getByTestId('find-replace-result')).toHaveTextContent('Summer sale')
    const changed = structuredClone(engine.state.doc)
    changed.pages[0].objects = []
    await act(async () => { await engine.applyRemoteDocument(changed) })
    expect(count()).toHaveTextContent('No matches')
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled()
    expect(engine.textSearch.highlightFor('p1')).toBeNull()
  })

  it('updates replacement availability when remote edit locks change without a document edit', () => {
    const engine = open()
    const doc = engine.state.doc
    act(() => engine.setRemoteEditLocks(new Map([['p1', new Set(['g'])], ['p2', new Set(['text'])]])))
    expect(engine.state.doc).toBe(doc)
    expect(count()).toHaveTextContent('1 / 2')
    expect(screen.getByRole('button', { name: 'Replace' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled()
    expect(screen.getByText('Locked, hidden or remotely edited text is skipped during replacement.')).toBeVisible()
    act(() => engine.setRemoteEditLocks(new Map()))
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeEnabled()
  })

  it('disables editing immediately when access becomes read-only', () => {
    const engine = open()
    act(() => engine.setLiveReadOnly(true))
    expect(count()).toHaveTextContent('1 / 2')
    expect(screen.getByRole('textbox', { name: 'Find text' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled()
  })

  it('keeps a new query and replacement when an earlier operation finishes', async () => {
    const engine = open()
    let finish!: (count: number) => void
    vi.spyOn(engine.textSearch, 'replaceAll').mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'Replace all' }))
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox', { name: 'Find text' }), { target: { value: 'sale' } })
    await act(async () => { finish(2) })
    expect(screen.getByRole('textbox', { name: 'Find text' })).toHaveValue('sale')
    expect(screen.queryByText('Replacements made 2')).toBeNull()
    expect(count()).toHaveTextContent('1 / 2')
  })

  it('clears its highlight on unmount and never changes the saved document by navigation', () => {
    const engine = open()
    const doc = engine.state.doc
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }))
    expect(engine.textSearch.highlightFor('p2')).not.toBeNull()
    cleanup()
    expect(engine.textSearch.highlightFor('p2')).toBeNull()
    expect(engine.state.doc).toBe(doc)
    expect(engine.state.history.canUndo).toBe(false)
  })

  it('keeps complete Unicode characters when shortening a long result preview', async () => {
    const engine = open()
    const doc = structuredClone(engine.state.doc)
    doc.pages[0].objects = [{ id: 'text', type: 'textbox', text: '👍🏽'.repeat(40) + 'Summer' + '👩‍👩‍👧‍👦'.repeat(40), width: 300 }]
    await act(async () => { await engine.applyRemoteDocument(doc) })
    expect(screen.getByTestId('find-replace-result').querySelector('p')?.textContent).toBe('👍🏽'.repeat(35) + 'Summer' + '👩‍👩‍👧‍👦'.repeat(35))
  })
})
