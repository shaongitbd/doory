import { createBlankDocument } from '@/lib/document'
import { type Peer, frames, open, owner } from './engineTesting'
import { FakeCollabServer } from './fakeServer'

const peers: Peer[] = []
vi.setConfig({ testTimeout: 30_000 })

async function pair() {
  const doc = createBlankDocument(800, 600)
  doc.pages = ['p1', 'p2'].map((id) => ({ ...doc.pages[0], id, objects: [
    { id: 'text', type: 'textbox', text: 'Summer Sale', width: 400, left: 50, top: 50, fontSize: 24, fontFamily: 'sans-serif' },
    { id: 'rect', type: 'rect', left: 300, top: 300, width: 40, height: 40, fill: '#ff0000' },
  ] }))
  const server = new FakeCollabServer(doc)
  const a = await open(server, owner('a', 'Ada'), doc)
  const b = await open(server, owner('b', 'Bo'), doc)
  peers.push(a, b)
  await frames()
  return { a, b }
}

afterEach(() => {
  for (const peer of peers.splice(0)) {
    peer.session.destroy()
    peer.engine.dispose()
    peer.host.remove()
  }
})

describe('text search during collaboration', () => {
  it('shares multi-page replacements and undoes only the local change', async () => {
    const { a, b } = await pair()
    expect(await a.engine.textSearch.replaceAll('Summer', 'Winter')).toBe(2)
    b.engine.select(['rect'])
    b.engine.arrange.nudge(15, 0)
    await frames()
    expect(b.engine.state.doc.pages.map((p) => p.objects[0].text)).toEqual(['Winter Sale', 'Winter Sale'])
    await a.engine.undo()
    await frames()
    expect(b.engine.state.doc.pages.map((p) => p.objects[0].text)).toEqual(['Summer Sale', 'Summer Sale'])
    expect(b.engine.state.doc.pages[0].objects[1].left).toBe(315)
    await a.engine.redo()
    await frames()
    expect(b.engine.textSearch.find('Winter')).toHaveLength(2)
  })

  it('rejects a result after another editor changes its source text', async () => {
    const { a, b } = await pair()
    const [stale] = a.engine.textSearch.find('Summer')
    await b.engine.textSearch.replaceAll('Summer', 'Autumn')
    await frames()
    expect(await a.engine.textSearch.replace(stale, 'Winter')).toBe(0)
    expect(a.engine.textSearch.find('Autumn')).toHaveLength(2)
    expect(await a.engine.textSearch.replaceAll('Autumn', 'Winter', { scope: 'page' })).toBe(1)
    await frames()
    expect(b.engine.state.doc.pages.map((p) => p.objects[0].text)).toEqual(['Winter Sale', 'Autumn Sale'])
  })
})
