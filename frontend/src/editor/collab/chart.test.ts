import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBlankDocument } from '@/lib/document'
import { DEFAULT_CHART_STYLE, MAX_CHART_ROWS, readChart } from '../charts/model'
import { DoryChart } from '../engine/objects/DoryChart'
import { FakeCollabServer } from './fakeServer'
import { type Peer, frames, live, objects, open, owner } from './engineTesting'

const peers: Peer[] = []
vi.setConfig({ testTimeout: 30_000 })

async function pair() {
  const doc = createBlankDocument(800, 600)
  const server = new FakeCollabServer(doc)
  const a = await open(server, owner('a', 'Ada'), doc)
  const b = await open(server, owner('b', 'Bo'), doc)
  peers.push(a, b)
  await frames()
  await a.engine.insert.chart('bar')
  await frames()
  const id = objects(a)[0].id
  a.engine.select([id])
  b.engine.select([id])
  return { a, b, id }
}

afterEach(() => {
  for (const peer of peers.splice(0)) {
    peer.session.destroy()
    peer.engine.dispose()
    peer.host.remove()
  }
})

function chart(peer: Peer, i = 0) {
  const spec = readChart(objects(peer)[i].chart)
  if (!spec) throw new Error('Expected a valid chart')
  return spec
}

describe('charts in the editor', () => {
  it('merges simultaneous label and value changes on the same row and undoes only local edits', async () => {
    const { a, b, id } = await pair()
    const before = chart(a)
    const rows = before.rows
    a.engine.style.setChart({ ...before, rows: [{ ...rows[0], label: 'April' }, ...rows.slice(1)] })
    b.engine.style.setChart({ ...before, rows: [{ ...rows[0], value: 71.5 }, ...rows.slice(1)] })
    await frames()
    for (const peer of [a, b]) {
      expect(chart(peer).rows[0]).toMatchObject({ label: 'April', value: 71.5 })
      expect(live(peer)[0]).toBeInstanceOf(DoryChart)
      expect((live(peer)[0] as DoryChart).chart).toEqual(chart(peer))
      expect(peer.engine.state.selection.ids).toEqual([id])
    }
    await a.engine.undo()
    await frames()
    expect(chart(b).rows[0]).toMatchObject({ label: rows[0].label, value: 71.5 })
    await a.engine.redo()
    await frames()
    expect(chart(b).rows[0]).toMatchObject({ label: 'April', value: 71.5 })
  })

  it('keeps an appended row, an unrelated deletion and formatting from separate editors', async () => {
    const { a, b } = await pair()
    const before = chart(a)
    const extra = { id: 'new', label: 'May', value: 42, color: '#125454' }
    a.engine.style.setChart({ ...before, rows: [...before.rows, extra] })
    b.engine.style.setChart({ ...before, rows: before.rows.slice(1), style: { ...DEFAULT_CHART_STYLE, legend: true } })
    await frames()
    expect(chart(a)).toEqual(chart(b))
    expect(chart(a).rows).toEqual([...before.rows.slice(1), extra])
    expect(chart(a).style?.legend).toBe(true)
  })

  it('keeps a negative value editable when a peer concurrently switches to pie', async () => {
    const { a, b } = await pair()
    const before = chart(a)
    const rows = [{ ...before.rows[0], value: -5 }, ...before.rows.slice(1)]
    a.engine.style.setChart({ ...before, kind: 'pie' })
    b.engine.style.setChart({ ...before, rows })
    await frames()
    for (const peer of [a, b]) {
      expect(chart(peer)).toMatchObject({ kind: 'bar', rows })
      expect(live(peer)[0]).toBeInstanceOf(DoryChart)
    }
    b.engine.style.setChart({ ...chart(b), rows: before.rows })
    await frames()
    expect(chart(a)).toEqual(before)
    expect(objects(a)[0].elementId).toBe('chart-bar')
  })

  it('allows input after both peers remove different final rows', async () => {
    const { a, b } = await pair()
    const before = chart(a)
    a.engine.style.setChart({ ...before, rows: before.rows.slice(0, 2) })
    b.engine.style.setChart({ ...before, rows: before.rows.slice(2) })
    await frames()
    expect(chart(a)).toEqual(chart(b))
    expect(chart(a).rows).toHaveLength(1)
    const row = { ...chart(a).rows[0], label: 'New', value: 9 }
    a.engine.style.setChart({ ...chart(a), rows: [row] })
    await frames()
    expect(chart(b).rows).toEqual([row])
  })

  it('keeps both editors on the same bounded set when they fill the last slot together', async () => {
    const { a, b } = await pair()
    const rows = Array.from({ length: MAX_CHART_ROWS - 1 }, (_, i) => ({ id: String(i), label: String(i), value: i }))
    a.engine.style.setChart({ ...chart(a), rows })
    await frames()
    for (const [peer, id] of [[a, 'A'], [b, 'B']] as const) {
      peer.engine.style.setChart({ ...chart(peer), rows: [...rows, { id, label: id, value: 42 }] })
    }
    await frames()
    expect(chart(a)).toEqual(chart(b))
    expect(chart(a).rows).toHaveLength(MAX_CHART_ROWS)
    expect(chart(a).rows.slice(0, -1)).toEqual(rows)
  })

  it('duplicates charts independently and prevents edits and duplication while locked', async () => {
    const { a, b, id } = await pair()
    const before = chart(a)
    a.engine.style.setChart({ ...before, style: { ...DEFAULT_CHART_STYLE, palette: 'forest' } })
    await a.engine.arrange.duplicate()
    expect(objects(a)[1].id).not.toBe(id)
    expect(chart(a, 1)).toEqual(chart(a))
    a.engine.style.setChart({ ...chart(a, 1), kind: 'line' })
    a.engine.arrange.toggleLock()
    a.engine.style.setChart({ ...before, kind: 'pie' })
    await a.engine.arrange.duplicate()
    await frames()
    expect(objects(b)).toHaveLength(2)
    expect(chart(b).kind).toBe('bar')
    expect(chart(b, 1).kind).toBe('line')
    expect(chart(b, 1).style?.palette).toBe('forest')
    expect(objects(b)[1].locked).toBe(true)
  })
})
