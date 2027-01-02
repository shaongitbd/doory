import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createBlankDocument } from '@/lib/document'
import { createMemoryAdapter } from '../dev/memoryAdapter'
import { EditorProvider } from '../EditorProvider'
import { EditorEngine } from '../engine/editor'
import { FindReplacePanel } from './FindReplacePanel'

const engines: EditorEngine[] = []
function open(readOnly = false) {
  const doc = createBlankDocument(800, 600)
  doc.pages = ['p1', 'p2'].map((id) => ({ ...doc.pages[0], id, objects: [
    { id: 'text', type: 'textbox', text: id === 'p1' ? 'Summer sale' : 'Summer SALE', fontSize: 24, width: 300 },
  ] }))
  const engine = new EditorEngine({ adapter: createMemoryAdapter().adapter, document: doc, meta: { id: 'find', title: 'Find', mode: readOnly ? 'shared-view' : 'guest' }, ephemeral: true })
  engines.push(engine)
  render(<EditorProvider engine={engine} portalRoot={document.body}><FindReplacePanel /></EditorProvider>)
  return engine
}
const query = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Find text' }), { target: { value } })
const replacement = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Replace with' }), { target: { value } })
const count = () => screen.getByRole('status', { name: 'Matches' })

afterEach(() => {
  cleanup()
  for (const engine of engines.splice(0)) engine.dispose()
})

describe('Find and replace panel', () => {
  it('counts matches, navigates pages and applies case and scope options', () => {
    const engine = open()
    expect(screen.getByRole('textbox', { name: 'Find text' })).toHaveFocus()
    query('sale')
    expect(count()).toHaveTextContent('1 / 2')
    fireEvent.click(screen.getByRole('button', { name: 'Next match' }))
    expect(count()).toHaveTextContent('2 / 2')
    expect(engine.state.activePageId).toBe('p2')
    fireEvent.click(screen.getByRole('button', { name: 'Previous match' }))
    expect(engine.state.activePageId).toBe('p1')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Match case' }))
    expect(count()).toHaveTextContent('1 / 1')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Match case' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Search in' }), { target: { value: 'page' } })
    expect(count()).toHaveTextContent('1 / 1')
    expect(engine.state.history.canUndo).toBe(false)
  })

  it('replaces one result and then all remaining results with undo support', async () => {
    const engine = open()
    query('Summer')
    replacement('Winter')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Replace' })) })
    expect(engine.state.doc.pages[0].objects[0].text).toBe('Winter sale')
    expect(count()).toHaveTextContent('1 / 1')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Replace all' })) })
    expect(engine.state.doc.pages[1].objects[0].text).toBe('Winter SALE')
    expect(count()).toHaveTextContent('No matches')
    await act(async () => { await engine.undo() })
    expect(engine.state.doc.pages[1].objects[0].text).toBe('Summer SALE')
    expect(engine.state.doc.pages[0].objects[0].text).toBe('Winter sale')
  })

  it('allows searching a read-only design while disabling replacement', () => {
    open(true)
    query('Summer')
    expect(count()).toHaveTextContent('1 / 2')
    expect(screen.getByRole('textbox', { name: 'Replace with' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Replace' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled()
    expect(screen.getByText('Search is available in this read-only design. Editing is disabled.')).toBeVisible()
  })

  it('handles empty queries, missing text, Enter navigation and repeated focus requests', () => {
    const engine = open()
    expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled()
    query('Summer')
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Find text' }), { key: 'Enter' })
    expect(count()).toHaveTextContent('2 / 2')
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Find text' }), { key: 'Enter', shiftKey: true })
    expect(count()).toHaveTextContent('1 / 2')
    screen.getByRole('textbox', { name: 'Replace with' }).focus()
    act(() => engine.patchUi({ findRequest: 1 }))
    expect(screen.getByRole('textbox', { name: 'Find text' })).toHaveFocus()
    query('Missing')
    expect(count()).toHaveTextContent('No matches')
    expect(screen.getByRole('button', { name: 'Replace all' })).toBeDisabled()
  })

  it('advances past text inserted by a replacement instead of replacing it repeatedly', async () => {
    const engine = open()
    query('Summer')
    replacement('Summer Summer')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Replace' })) })
    expect(count()).toHaveTextContent('3 / 3')
    expect(engine.state.activePageId).toBe('p2')
  })
})
